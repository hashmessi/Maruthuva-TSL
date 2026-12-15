"""Shared by server.py and api/*.py: translate logic, verified TLS context, static-path guard."""
import html
import json
import ssl
import urllib.parse
import urllib.request

CLINICAL_MAP = {
    "do you have fever?": "உங்களுக்கு காய்ச்சல் இருக்கிறதா?",
    "do you have fever": "உங்களுக்கு காய்ச்சல் இருக்கிறதா?",
    "do you have headache?": "உங்களுக்கு தலைவலி இருக்கிறதா?",
    "do you have headache": "உங்களுக்கு தலைவலி இருக்கிறதா?",
    "do you have chest pain?": "உங்களுக்கு நெஞ்சு வலி இருக்கிறதா?",
    "do you have chest pain": "உங்களுக்கு நெஞ்சு வலி இருக்கிறதா?",
    "where is the pain?": "வலி எங்கே இருக்கிறது?",
    "where is the pain": "வலி எங்கே இருக்கிறது?",
    "take this tablet after food": "இந்த மாத்திரையை உணவு உண்ட பிறகு சாப்பிடவும்.",
    "take this tablet before food": "இந்த மாத்திரையை உணவுக்கு முன் வெறும் வயிற்றில் சாப்பிடவும்.",
    "take deep breath": "ஆழமாக மூச்சு விடுங்கள்.",
    "open your mouth and show your tongue": "வாயைத் திறந்து நாக்கைக் காட்டுங்கள்.",
    "how are you feeling today?": "இன்று நீங்கள் எப்படி உணர்கிறீர்கள்?",
    "how are you feeling today": "இன்று நீங்கள் எப்படி உணர்கிறீர்கள்?",
    "drink lots of water and sleep well": "நன்றாக வெந்நீர் குடித்து ஓய்வெடுங்கள்.",
    "please tell me where you have pain": "உங்களுக்கு எங்கே வலிக்கிறது என்று சொல்லுங்கள்.",
}


def verified_ssl_context() -> ssl.SSLContext:
    """Default verified context; certifi bundle when installed. Never unverified."""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def translate(text, src="en", tgt="ta"):
    """Returns (http_status, body). Failure -> success False, empty text, never invented."""
    text = (text or "").strip() if isinstance(text, str) else ""
    if not text:
        return 200, {"success": True, "translatedText": ""}
    hit = CLINICAL_MAP.get(text.lower())
    if hit:
        return 200, {"success": True, "translatedText": hit, "model": "clinical_map"}
    translated = ""
    try:
        url = (f"https://api.mymemory.translated.net/get?q={urllib.parse.quote(text)}"
               f"&langpair={urllib.parse.quote(str(src))}|{urllib.parse.quote(str(tgt))}")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, context=verified_ssl_context(), timeout=2.5) as resp:
            cand = json.loads(resp.read().decode("utf-8")).get("responseData", {}).get("translatedText", "")
            if cand and not cand.startswith("MYMEMORY WARNING"):
                translated = html.unescape(cand).strip()
    except Exception:
        translated = ""
    return 200, {"success": bool(translated), "translatedText": translated, "model": "mymemory"}


def is_blocked_path(raw_path: str) -> bool:
    """True for dotfiles/dirs (.env, .git), *.py and __pycache__, incl. encoded and backslash variants."""
    path = urllib.parse.urlparse(raw_path).path
    for _ in range(3):  # defeat double-encoding
        path = urllib.parse.unquote(path)
    for seg in path.replace('\\', '/').split('/'):
        seg = seg.rstrip('. ').lower()  # Windows ignores trailing dots/spaces
        if seg.startswith('.') or ':' in seg or seg == '__pycache__' or seg.endswith('.py'):
            return True
    return False
