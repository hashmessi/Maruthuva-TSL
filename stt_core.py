"""Speech to text via Sarvam Saaras REST (POST /speech-to-text, multipart, <=30 s). Shared by server.py and api/stt.py.
Docs: https://docs.sarvam.ai/api/speech-to-text/transcribe.md"""
import json
import os
import urllib.request
import uuid

from translate_core import verified_ssl_context

MAX_AUDIO_BYTES = 2 * 1024 * 1024
LANGS = ("ta-IN", "en-IN")
EXT = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/wav": "wav", "audio/x-wav": "wav",
       "audio/mpeg": "mp3", "audio/aac": "aac", "audio/flac": "flac"}
URL = "https://api.sarvam.ai/speech-to-text"


def stt_key() -> str:
    return next((k.strip() for k in os.environ.get("SARVAM_API_KEY", "").split(",") if k.strip()), "")


def clean_content_type(raw) -> str:
    return (raw or "").split(";")[0].strip().lower()


def transcribe(audio: bytes, content_type, lang):
    """Returns (http_status, body). Upstream details are never returned."""
    key = stt_key()
    if not key:
        return 503, {"success": False, "error": "no_key"}
    ctype = clean_content_type(content_type)
    if lang not in LANGS or ctype not in EXT or not audio:
        return 400, {"success": False, "error": "bad_request"}
    if len(audio) > MAX_AUDIO_BYTES:
        return 413, {"success": False, "error": "too_large"}
    boundary = uuid.uuid4().hex
    model = os.environ.get("SARVAM_STT_MODEL") or "saaras:v4"
    parts = b"".join(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{n}"\r\n\r\n{v}\r\n'.encode()
        for n, v in (("model", model), ("mode", "transcribe"), ("language_code", lang)))
    parts += (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio.{EXT[ctype]}"\r\n'
              f'Content-Type: {ctype}\r\n\r\n').encode() + audio + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(URL, data=parts, headers={
        "api-subscription-key": key, "Content-Type": f"multipart/form-data; boundary={boundary}"})
    try:
        with urllib.request.urlopen(req, context=verified_ssl_context(), timeout=10) as resp:
            transcript = json.loads(resp.read().decode("utf-8")).get("transcript", "")
        if not isinstance(transcript, str):
            raise ValueError("bad transcript")
    except Exception:
        return 502, {"success": False, "error": "stt_failed"}
    return 200, {"success": True, "transcript": transcript.strip()}
