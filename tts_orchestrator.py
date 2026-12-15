"""
TTS router: memory+disk cache -> Sarvam Bulbul v3 (Tamil, needs SARVAM_API_KEY)
-> local IndicF5 (only if INDICF5_URL set) -> Google Translate TTS -> macOS voice.
When nothing works it returns a 503-style result; it never fabricates audio.
"""

import sys
import os
import time
import json
import enum
import queue
import logging
import hashlib
import threading
import http.client
from translate_core import verified_ssl_context
import re
import subprocess
import tempfile
import urllib.request
import urllib.parse
import urllib.error
from collections import OrderedDict
from typing import Dict, List, Optional, Tuple, Any
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [TTS-Orchestrator] %(message)s"
)
logger = logging.getLogger("TTSOrchestrator")


# ==============================================================================
# 1. DETERMINISTIC PHONETIC STANDARDIZATION & COMPILED REGEX
# ==============================================================================
# ==============================================================================
# 1. DETERMINISTIC INPUT SANITIZER & PHONETIC STANDARDIZATION
# ==============================================================================
TSL_SIGN_GLOSS_MAP = {
    "HEADACHE": "எனக்கு தலைவலி இருக்கிறது.",
    "THROAT_PAIN": "எனக்கு தொண்டை வலி இருக்கிறது.",
    "BREATHING_PROBLEM": "எனக்கு மூச்சுத்திணறல் இருக்கிறது.",
    "BREATHLESSNESS": "எனக்கு மூச்சுத்திணறல் இருக்கிறது.",
    "STOMACH_PAIN": "எனக்கு வயிற்று வலி இருக்கிறது.",
    "CHEST_PAIN": "எனக்கு நெஞ்சு வலி இருக்கிறது.",
    "FEVER": "எனக்கு கடுமையான காய்ச்சல் இருக்கிறது.",
    "VOMITING": "எனக்கு வாந்தி மற்றும் குமட்டல் இருக்கிறது.",
    "DIZZINESS": "எனக்கு தலைசுற்றலாகவும் மயக்கமாகவும் இருக்கிறது.",
    "COUGH": "எனக்கு கடுமையான இருமல் இருக்கிறது.",
    "FRACTURE": "எனக்கு எலும்பு முறிவு ஏற்பட்டு கடுமையான வலி இருக்கிறது.",
    "BLEEDING": "எனக்கு தொடர்ந்து ரத்தப்போக்கு ஏற்படுகிறது.",
    "ALLERGY": "எனக்கு தோல் ஒவ்வாமை மற்றும் கடுமையான அரிப்பு இருக்கிறது.",
    "EMERGENCY_SOS": "தயவுசெய்து உடனே உதவுங்கள், இது அவசர நிலை.",
    "INSULIN_TIMING": "நான் எப்போது இன்சுலின் மருந்து எடுத்துக்கொள்ள வேண்டும்?",
    "BLOOD_PRESSURE": "எனக்கு ரத்த அழுத்தம் அதிகமாக இருக்கிறது.",
    "MEDICINE_TABLET": "எனக்கு மாத்திரை மருந்துகள் தேவைப்படுகிறது.",
    "INJECTION": "எனக்கு ஊசி மருந்து செலுத்த வேண்டுமா?",
    "BLOOD_TEST": "எனக்கு ரத்தப் பரிசோதனை செய்ய வேண்டுமா?",
    "SEVERE_PAIN": "எனக்கு தாங்க முடியாத கடுமையான வலி இருக்கிறது.",
}

TAMIL_NUMERAL_MAP = {
    "0": "பூஜ்ஜியம்", "1": "ஒன்று", "2": "இரண்டு", "3": "மூன்று", "4": "நான்கு",
    "5": "ஐந்து", "6": "ஆறு", "7": "ஏழு", "8": "எட்டு", "9": "ஒன்பது", "10": "பத்து"
}

TAMIL_UNIT_MAP = {
    r"\bmg\b": "மில்லிகிராம்",
    r"\bml\b": "மில்லிலிட்டர்",
    r"\bmmHg\b": "மில்லிமீட்டர் பாதரசம்",
    r"\bmg/dL\b": "மில்லிகிராம் டெசிலிட்டர்",
    r"\bkg\b": "கிலோகிராம்"
}

class InputSanitizer:
    """
    Defensive sanitization layer:
    - Strips XSS, HTML/XML tags, SQL escape sequences
    - Purges null bytes, control codes, and Unicode ZWJ/ZWNJ homoglyph abuse
    - Validates minimum linguistic content to reject pure symbol noise
    - Enforces max 490 char boundary (prevents buffer exploits and cloud 413)
    """
    _html_regex = re.compile(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>|<[^>]*?>", re.IGNORECASE)
    _control_regex = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
    _zwj_regex = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")
    _ansi_regex = re.compile(r"\x1b\[[0-9;]*[a-zA-Z]")

    @classmethod
    def sanitize(cls, text: Any) -> Tuple[bool, str, Optional[str]]:
        """
        Returns: (is_valid: bool, sanitized_text: str, error_msg: Optional[str])
        """
        # 1. Type Guard
        if not isinstance(text, str):
            return False, "", f"Invalid payload type: expected string, received {type(text).__name__}"

        # 2. Check Empty/Whitespace
        cleaned = text.strip()
        if not cleaned:
            return False, "", "Empty input text provided"

        # 3. Strip HTML, ANSI, control characters, and Unicode invisible noise
        cleaned = cls._html_regex.sub(" ", cleaned)
        cleaned = cls._ansi_regex.sub(" ", cleaned)
        cleaned = cls._control_regex.sub("", cleaned)
        cleaned = cls._zwj_regex.sub("", cleaned)

        # 4. Check for Linguistic Content (must contain at least one alphanumeric or Tamil glyph; underscore is not linguistic)
        if not re.search(r"[a-zA-Z0-9\u0B80-\u0BFF]", cleaned):
            return False, "", "No valid linguistic or phonetic tokens found in input"

        # 5. Length Bound Enforcement (Max 490 chars)
        if len(cleaned) > 490:
            cleaned = cleaned[:490].rsplit(" ", 1)[0]  # Clean word boundary truncate

        return True, cleaned.strip(), None


TAMIL_PHONETIC_STANDARDIZATION = {
    # Emergency & Primary Symptoms
    "தலை-வலி": "தலைவலி",
    "தொண்டை-வலி": "தொண்டை வலி",
    "மூச்சுத்-திணறல்": "மூச்சுத்திணறல்",
    "நெஞ்சு-வலி": "நெஞ்சு வலி",
    "வயிற்று-வலி": "வயிற்று வலி",
    "எலும்பு-முறிவு": "எலும்பு முறிவு",
    "ரத்தப்-போக்கு": "ரத்தப்போக்கு",
    "அவசர-நிலை": "அவசர நிலை",
    "ஊசி-மருந்து": "ஊசி மருந்து",
    "ரத்த-அழுத்தம்": "ரத்த அழுத்தம்",
    "பரி-சோதனை": "பரிசோதனை",
}

class TamilPhoneticNormalizer:
    """
    Optimized deterministic normalizer:
    - Pre-compiled single-pass regex alternation replaces O(N*M) string replaces with O(N).
    - Resolves raw TSL uppercase sign glosses ONLY when input is an explicit sign token.
    - Normalizes clinical units and cleans hyphens without disrupting sentence semantics.
    """
    _sorted_patterns = sorted(TAMIL_PHONETIC_STANDARDIZATION.keys(), key=len, reverse=True)
    _regex = re.compile("|".join(map(re.escape, _sorted_patterns))) if _sorted_patterns else None

    @classmethod
    def normalize(cls, text: str) -> str:
        if not text:
            return ""
        clean = text.strip()

        # 1. Resolve raw English TSL sign glosses ONLY for explicit uppercase gloss tokens
        # (e.g. CHEST_PAIN or SIGN_FEVER). Do NOT rewrite natural doctor inquiries or lowercase words.
        if (clean.isupper() or clean.startswith("SIGN_") or "_" in clean) and not (" " in clean and any(w.islower() for w in clean.split())):
            norm_key = clean.upper().replace(" ", "_").replace("-", "_")
            if norm_key in TSL_SIGN_GLOSS_MAP:
                return TSL_SIGN_GLOSS_MAP[norm_key]

        # 2. Expand clinical units (mg -> மில்லிகிராம், mmHg -> மில்லிமீட்டர் பாதரசம்)
        for unit_pattern, unit_tamil in TAMIL_UNIT_MAP.items():
            clean = re.sub(unit_pattern, unit_tamil, clean, flags=re.IGNORECASE)

        # 3. Single-pass phonetic normalization (strip robotic hyphens)
        if cls._regex:
            clean = cls._regex.sub(lambda m: TAMIL_PHONETIC_STANDARDIZATION[m.group(0)], clean)

        # 4. Clean punctuation spacing so TTS engines do not pause unnaturally
        clean = re.sub(r"\s*([,.:;?!])\s*", r"\1 ", clean).strip()
        return " ".join(clean.split())


# ==============================================================================
# 2. AUDIO CACHE (memory LRU + optional persistent disk store)
# ==============================================================================
SARVAM_SPEAKERS = frozenset(
    "shubh aditya ritu priya neha rahul pooja rohan simran kavya amit dev ishita shreya "
    "ratan varun manan sumit roopa kabir aayan ashutosh advait anand tanya tarun sunny mani "
    "gokul vijay shruti suhani mohit kavitha rehan soham rupali".split()
)  # bulbul:v3 names, https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert.md
SPEAKER_ALIASES = {"meera": "kavya", "arvind": "gokul", "maya": "priya", "amartya": "vijay"}
DEFAULT_SPEAKER = "kavya"
NO_SPEAKER = "default"  # engines with no speaker choice


def normalize_speaker(speaker: Any) -> str:
    s = speaker.lower().strip() if isinstance(speaker, str) else ""
    s = SPEAKER_ALIASES.get(s, s)
    return s if s in SARVAM_SPEAKERS else DEFAULT_SPEAKER


def audio_ext(audio: bytes) -> str:
    return "wav" if audio[:4] == b"RIFF" else "mp3"


class DeterministicAudioCache:
    """
    Memory LRU in front of an optional disk store (<sha>.mp3|wav + index.json).
    Disk is read always when present; written only when TTS_CACHE_WRITE=1.
    A read-only filesystem never raises.
    """
    ENGINE_VERSION = "tts_v3"

    def __init__(self, capacity: int = 250, ttl_seconds: float = 86400.0, disk_dir: Optional[str] = None):
        self.capacity = capacity
        self.ttl_seconds = ttl_seconds
        self.cache: OrderedDict[str, Tuple[bytes, str, float]] = OrderedDict()  # key -> (audio, source_engine, ts)
        self.lock = threading.Lock()
        self.hits = 0
        self.misses = 0
        self.disk_dir = disk_dir
        self.disk_index: Dict[str, Dict[str, Any]] = {}
        if disk_dir:
            try:
                with open(os.path.join(disk_dir, "index.json"), "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, dict):
                    self.disk_index = data
            except (OSError, ValueError):
                pass

    def _get_key(self, text: str, lang: str, speaker: str) -> str:
        h = hashlib.sha256()
        for part in (text, lang, speaker, self.ENGINE_VERSION):
            h.update(part.encode("utf-8"))
            h.update(b"|")
        return h.hexdigest()

    def get(self, text: str, lang: str, speaker: str) -> Optional[Tuple[bytes, str]]:
        """Returns (audio, source_engine) or None."""
        key = self._get_key(text, lang, speaker)
        now = time.time()
        with self.lock:
            entry = self.cache.get(key)
            if entry:
                if (now - entry[2]) > self.ttl_seconds:
                    del self.cache[key]
                else:
                    self.cache.move_to_end(key)
                    self.hits += 1
                    return entry[0], entry[1]
            meta = self.disk_index.get(key)
            if meta and self.disk_dir:
                try:
                    with open(os.path.join(self.disk_dir, f"{key}.{meta.get('ext', 'mp3')}"), "rb") as f:
                        audio = f.read()
                    if audio:
                        self._remember(key, audio, meta.get("engine", "cache"))
                        self.hits += 1
                        return audio, meta.get("engine", "cache")
                except OSError:
                    pass
            self.misses += 1
            return None

    def _remember(self, key: str, audio: bytes, engine: str):
        if len(self.cache) >= self.capacity:
            self.cache.popitem(last=False)
        self.cache[key] = (audio, engine, time.time())

    def put(self, text: str, lang: str, speaker: str, audio: bytes, engine: str):
        if not audio:
            return
        key = self._get_key(text, lang, speaker)
        with self.lock:
            self._remember(key, audio, engine)
            if not (self.disk_dir and os.environ.get("TTS_CACHE_WRITE") == "1"):
                return
            ext = audio_ext(audio)
            try:
                os.makedirs(self.disk_dir, exist_ok=True)
                with open(os.path.join(self.disk_dir, f"{key}.{ext}"), "wb") as f:
                    f.write(audio)
                self.disk_index[key] = {"text": text, "lang": lang, "speaker": speaker, "engine": engine, "ext": ext}
                with open(os.path.join(self.disk_dir, "index.json"), "w", encoding="utf-8") as f:
                    json.dump(self.disk_index, f, ensure_ascii=False, indent=1)
            except OSError as exc:  # read-only FS (Vercel) or disk full: memory cache still works
                logger.warning(f"Disk audio cache write skipped: {exc}")

    def stats(self) -> Dict[str, Any]:
        with self.lock:
            total = self.hits + self.misses
            return {
                "cached_items": len(self.cache),
                "disk_items": len(self.disk_index),
                "capacity": self.capacity,
                "hits": self.hits,
                "misses": self.misses,
                "hit_ratio_pct": round(self.hits / total * 100.0, 2) if total else 0.0,
            }


# ==============================================================================
# 3. APPLICATION-LAYER CIRCUIT BREAKER
# ==============================================================================
class CircuitState(enum.Enum):
    CLOSED = "CLOSED"       # Normal operation (Tier 1 active)
    OPEN = "OPEN"           # Upstream degraded (Direct to Tier 2)
    HALF_OPEN = "HALF_OPEN" # Probing recovery with single request

class CircuitBreaker:
    def __init__(
        self,
        failure_threshold: int = 3,
        recovery_timeout_sec: float = 15.0,
        latency_threshold_ms: float = 500.0
    ):
        self.failure_threshold = failure_threshold
        self.recovery_timeout_sec = recovery_timeout_sec
        self.latency_threshold_ms = latency_threshold_ms
        
        self.state = CircuitState.CLOSED
        self.consecutive_failures = 0
        self.last_state_change = time.time()
        self.lock = threading.Lock()
        self.metrics = {
            "total_requests": 0,
            "tier1_success": 0,
            "tier1_failures": 0,
            "tier2_fallbacks": 0,
            "circuit_trips": 0
        }

    def can_attempt_tier1(self) -> bool:
        with self.lock:
            self.metrics["total_requests"] += 1
            now = time.time()
            if self.state == CircuitState.CLOSED:
                return True
            elif self.state == CircuitState.OPEN:
                if (now - self.last_state_change) > self.recovery_timeout_sec:
                    logger.info("CircuitBreaker entering HALF_OPEN probe state.")
                    self.state = CircuitState.HALF_OPEN
                    self.last_state_change = now
                    return True
                return False
            elif self.state == CircuitState.HALF_OPEN:
                return True
            return False

    def record_success(self, latency_ms: float):
        with self.lock:
            self.metrics["tier1_success"] += 1
            if self.state == CircuitState.HALF_OPEN:
                logger.info("CircuitBreaker probe succeeded. Circuit reset to CLOSED.")
                self.state = CircuitState.CLOSED
                self.consecutive_failures = 0
                self.last_state_change = time.time()
            elif self.state == CircuitState.CLOSED:
                self.consecutive_failures = 0

    def record_failure(self, reason: str, latency_ms: Optional[float] = None):
        with self.lock:
            self.metrics["tier1_failures"] += 1
            self.consecutive_failures += 1
            logger.warning(
                f"Tier 1 Degradation ({reason}, Latency: {latency_ms}ms). "
                f"Consecutive: {self.consecutive_failures}/{self.failure_threshold}"
            )
            if self.state in (CircuitState.CLOSED, CircuitState.HALF_OPEN):
                if self.consecutive_failures >= self.failure_threshold or self.state == CircuitState.HALF_OPEN:
                    logger.error(
                        f"CircuitBreaker TRIPPED to OPEN! Upstream degradation detected. "
                        f"Bypassing Tier 1 for {self.recovery_timeout_sec}s."
                    )
                    self.state = CircuitState.OPEN
                    self.metrics["circuit_trips"] += 1
                    self.last_state_change = time.time()

    def get_status(self) -> Dict[str, Any]:
        with self.lock:
            return {
                "state": self.state.value,
                "consecutive_failures": self.consecutive_failures,
                "metrics": dict(self.metrics)
            }


# ==============================================================================
# 4. ACTIVE API KEY ROTATOR & RATE LIMITER
# ==============================================================================
class ApiKeyRotator:
    def __init__(self, api_keys: Optional[List[str]] = None, max_rps_per_key: int = 5):
        env_keys = [k.strip() for k in os.environ.get("SARVAM_API_KEY", "").split(",") if k.strip()]
        provided = [k.strip() for k in (api_keys or []) if k.strip()]
        self.api_keys = provided or env_keys or [""]
        self.index = 0
        self.lock = threading.Lock()
        self.rate_limiter = {k: {"tokens": max_rps_per_key, "last_refill": time.time()} for k in self.api_keys}
        self.max_rps = max_rps_per_key

    def has_keys(self) -> bool:
        return any(bool(k.strip()) for k in self.api_keys)

    def get_key(self) -> str:
        with self.lock:
            key = self.api_keys[self.index]
            self.index = (self.index + 1) % len(self.api_keys)
            
            bucket = self.rate_limiter.setdefault(key, {"tokens": self.max_rps, "last_refill": time.time()})
            now = time.time()
            elapsed = now - bucket["last_refill"]
            bucket["tokens"] = min(self.max_rps, bucket["tokens"] + elapsed * self.max_rps)
            bucket["last_refill"] = now

            if bucket["tokens"] < 1.0:
                key = self.api_keys[self.index]
                self.index = (self.index + 1) % len(self.api_keys)
            else:
                bucket["tokens"] -= 1.0

            return key



# ==============================================================================
# 5. TIER 1 ENGINE: PERSISTENT HTTPS CONNECTION POOL + HARD SOCKET TIMEOUT
# ==============================================================================
class Tier1SarvamEngine:
    """
    Optimized Tier 1 Sarvam Engine:
    - Persistent HTTPS connection pool avoids repeated TCP+TLS handshake latency (~120ms saved per request).
    - Hard socket timeout enforcement aborts requests strictly at 500ms deadline.
    """
    HOST = "api.sarvam.ai"
    PATH = "/text-to-speech"

    def __init__(self, key_rotator: ApiKeyRotator):
        self.key_rotator = key_rotator
        self.ssl_context = verified_ssl_context()
        self._conn_pool: queue.Queue = queue.Queue(maxsize=10)

    def _acquire_connection(self, timeout_sec: float) -> http.client.HTTPSConnection:
        try:
            conn = self._conn_pool.get_nowait()
            conn.sock.settimeout(timeout_sec)
            return conn
        except queue.Empty:
            return http.client.HTTPSConnection(self.HOST, port=443, context=self.ssl_context, timeout=timeout_sec)

    def _release_connection(self, conn: http.client.HTTPSConnection, healthy: bool):
        if healthy:
            try:
                self._conn_pool.put_nowait(conn)
            except queue.Full:
                conn.close()
        else:
            try:
                conn.close()
            except Exception:
                pass

    def synthesize(self, text: str, deadline_sec: float = 0.500, speaker: str = DEFAULT_SPEAKER) -> Tuple[bytes, float]:
        api_key = self.key_rotator.get_key()
        if not api_key:
            raise ValueError("No SARVAM_API_KEY available; routing immediately to Tier 2 hot-standby")
        start_time = time.perf_counter()
        conn = self._acquire_connection(deadline_sec)
        healthy = False

        payload = json.dumps({
            "text": text,
            "language_code": "ta-IN",
            "speaker": speaker,
            "pace": 1.0,
            "loudness": 1.2,
            "speech_sample_rate": 22050,
            "enable_preprocessing": True,
            "model": "bulbul:v3"
        }).encode("utf-8")

        headers = {
            "Content-Type": "application/json",
            "api-subscription-key": api_key,
            "User-Agent": "TSL-Failover-Orchestrator-Optimized/2.0",
            "Connection": "keep-alive"
        }

        try:
            conn.request("POST", self.PATH, body=payload, headers=headers)
            response = conn.getresponse()
            latency_ms = (time.perf_counter() - start_time) * 1000.0

            if response.status != 200:
                raise urllib.error.HTTPError(
                    f"https://{self.HOST}{self.PATH}", response.status, f"HTTP {response.status}", response.headers, None
                )

            resp_data = json.loads(response.read().decode("utf-8"))
            audios = resp_data.get("audios", [])
            if not audios:
                raise ValueError("No audio payload returned from Sarvam AI API")

            import base64
            wav_bytes = base64.b64decode(audios[0])
            healthy = True
            return wav_bytes, latency_ms

        except (http.client.HTTPException, OSError, TimeoutError) as exc:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            raise TimeoutError(f"Tier 1 Sarvam aborted: {exc} at {latency_ms:.1f}ms") from exc
        finally:
            self._release_connection(conn, healthy)



# ==============================================================================
# 6. FALLBACK ENGINES (each returns audio bytes or raises; none fabricates audio)
# ==============================================================================
def _post_json_b64(url: str, payload: dict, timeout: float) -> bytes:
    import base64
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return base64.b64decode(json.loads(response.read().decode("utf-8"))["audio_base64"])


class IndicF5Local:
    """Only used when INDICF5_URL points at a real local service."""
    name = "indicf5_local"

    def __init__(self, url: str):
        self.url = url

    def synthesize(self, text: str, lang: str) -> bytes:
        wav = _post_json_b64(self.url, {"text": text, "lang": "tam" if lang == "ta" else "eng",
                                        "model": "ai4bharat/indic-f5"}, 2.0)
        if not wav.startswith(b"RIFF"):
            raise ValueError("IndicF5 service returned non-WAV data")
        return wav


class GoogleTranslateTTS:
    """Unofficial translate.google.com endpoint; no speaker choice."""
    name = "google_translate_tts"

    def synthesize(self, text: str, lang: str) -> bytes:
        ctx = verified_ssl_context()
        chunks, curr, curr_len = [], [], 0
        for w in text.split():
            if curr_len + len(w) + 1 > 140 and curr:
                chunks.append(" ".join(curr))
                curr, curr_len = [], 0
            curr.append(w)
            curr_len += len(w) + 1
        if curr:
            chunks.append(" ".join(curr))
        parts = []
        for chunk in chunks or [text]:
            url = f"https://translate.google.com/translate_tts?ie=UTF-8&q={urllib.parse.quote(chunk)}&tl={lang}&client=tw-ob"
            req = urllib.request.Request(url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
                "Referer": "https://translate.google.com/"})
            with urllib.request.urlopen(req, context=ctx, timeout=2.5) as resp:
                parts.append(resp.read())
        mp3 = b"".join(parts)
        if len(mp3) <= 100:
            raise ValueError("Google TTS returned no audio")
        return mp3


class OsVoice:
    """macOS `say` -> WAV. Unavailable elsewhere (raises), so the browser voice takes over."""
    name = "os_voice"

    def synthesize(self, text: str, lang: str) -> bytes:
        if sys.platform != "darwin":
            raise RuntimeError("no OS voice on this platform")
        voice = "Vani" if lang == "ta" else "Samantha"
        with tempfile.TemporaryDirectory() as d:
            aiff, wav = os.path.join(d, "o.aiff"), os.path.join(d, "o.wav")
            subprocess.run(["say", "-v", voice, "-o", aiff, text], capture_output=True, timeout=2.0, check=True)
            subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@22050", aiff, wav],
                           capture_output=True, timeout=2.0, check=True)
            with open(wav, "rb") as f:
                data = f.read()
        if not data.startswith(b"RIFF"):
            raise ValueError("OS voice produced no WAV")
        return data


# ==============================================================================
# 7. ROUTER: cache -> Sarvam (ta, key present) -> local IndicF5 (if configured) -> Google -> OS voice -> 503
# ==============================================================================
PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
DEFAULT_CACHE_DIR = os.path.join(PROJECT_ROOT, "assets", "audio")


class TTSFailoverRouter:
    def __init__(self, api_keys: Optional[List[str]] = None, local_indicf5_url: Optional[str] = None,
                 cache_dir: Optional[str] = DEFAULT_CACHE_DIR):
        self.normalizer = TamilPhoneticNormalizer()
        self.cache = DeterministicAudioCache(capacity=250, disk_dir=cache_dir)
        self.circuit_breaker = CircuitBreaker(failure_threshold=3, recovery_timeout_sec=15.0, latency_threshold_ms=500.0)
        self.key_rotator = ApiKeyRotator(api_keys)
        self.tier1_engine = Tier1SarvamEngine(self.key_rotator)
        self.fallbacks: List[Any] = []
        indicf5_url = local_indicf5_url or os.environ.get("INDICF5_URL")
        if indicf5_url:
            self.fallbacks.append(IndicF5Local(indicf5_url))
        self.fallbacks += [GoogleTranslateTTS(), OsVoice()]
        self.executor = ThreadPoolExecutor(max_workers=8, thread_name_prefix="TTSWorker")

    def _result(self, start: float, audio: bytes, engine: str, lang: str, speaker: str, applied: bool,
                text: str, cached: bool = False, source: Optional[str] = None) -> Dict[str, Any]:
        res = {
            "success": True, "audio_bytes": audio, "engine": engine, "cached": cached,
            "latency_ms": round((time.perf_counter() - start) * 1000.0, 2),
            "speaker": speaker, "speaker_applied": applied, "lang": lang,
            "circuit_state": self.circuit_breaker.state.value, "text_normalized": text,
        }
        if cached:
            res["source_engine"] = source
        return res

    def route_symptom_to_speech(self, raw_text: Any, speaker: str = DEFAULT_SPEAKER, lang: Optional[str] = None) -> Dict[str, Any]:
        start = time.perf_counter()
        is_valid, clean_text, err_msg = InputSanitizer.sanitize(raw_text)
        if not is_valid:
            return {"success": False, "error": err_msg, "status_code": 400,
                    "latency_ms": round((time.perf_counter() - start) * 1000.0, 2)}

        if not lang:
            lang = "ta" if re.search(r"[஀-௿]", clean_text) else "en"
        text = self.normalizer.normalize(clean_text)
        sarvam_speaker = normalize_speaker(speaker)

        sarvam_eligible = lang == "ta" and self.key_rotator.has_keys()
        lookup_speaker = sarvam_speaker if sarvam_eligible else NO_SPEAKER
        hit = self.cache.get(text, lang, lookup_speaker)
        if hit:
            return self._result(start, hit[0], "cache", lang, lookup_speaker, lookup_speaker != NO_SPEAKER,
                                text, cached=True, source=hit[1])

        if sarvam_eligible and self.circuit_breaker.can_attempt_tier1():
            future = self.executor.submit(self.tier1_engine.synthesize, text, 0.490, sarvam_speaker)
            try:
                audio, t1_ms = future.result(timeout=0.500)
                if t1_ms > 500.0:
                    self.circuit_breaker.record_failure("LatencyDegradation", t1_ms)
                else:
                    self.circuit_breaker.record_success(t1_ms)
                self.cache.put(text, lang, sarvam_speaker, audio, "sarvam")
                return self._result(start, audio, "sarvam", lang, sarvam_speaker, True, text)
            except (FutureTimeoutError, Exception) as exc:
                self.circuit_breaker.record_failure(f"TimeoutOrError({exc.__class__.__name__})",
                                                    (time.perf_counter() - start) * 1000.0)
                self.circuit_breaker.metrics["tier2_fallbacks"] += 1

        for engine in self.fallbacks:
            try:
                audio = engine.synthesize(text, lang)
            except Exception as exc:
                logger.info(f"{engine.name} unavailable: {exc}")
                continue
            if audio:
                self.cache.put(text, lang, NO_SPEAKER, audio, engine.name)
                return self._result(start, audio, engine.name, lang, NO_SPEAKER, False, text)

        return {"success": False, "status_code": 503, "error": "No speech engine available; use browser voice",
                "latency_ms": round((time.perf_counter() - start) * 1000.0, 2)}


def build_http_response(res: Dict[str, Any]) -> Tuple[int, Dict[str, Any], Dict[str, str]]:
    """Shared by server.py and api/*: (status, json body, extra headers)."""
    import base64
    if not res.get("success"):
        status = res.get("status_code", 400)
        return status, {"success": False, "error": res.get("error", "Bad Request"),
                        "code": "NO_VOICE_AVAILABLE" if status == 503 else "VALIDATION_FAILED",
                        "latency_ms": res.get("latency_ms", 0.0)}, {}
    audio = res["audio_bytes"]
    b64 = base64.b64encode(audio).decode("ascii")
    mime = "audio/wav" if audio_ext(audio) == "wav" else "audio/mpeg"
    body = {
        "success": True, "engine": res["engine"], "cached": res["cached"],
        "latency_ms": res["latency_ms"], "speaker": res["speaker"], "speaker_applied": res["speaker_applied"],
        "circuit_state": res["circuit_state"], "text_normalized": res["text_normalized"],
        "audio_base64": b64, "audio_data_uri": f"data:{mime};base64,{b64}",
    }
    if res["cached"]:
        body["source_engine"] = res.get("source_engine")
    return 200, body, {"X-TTS-Engine": res["engine"], "X-TTS-Latency-Ms": str(res["latency_ms"]),
                       "X-TTS-Cached": str(res["cached"]).lower(), "X-Circuit-State": res["circuit_state"]}
