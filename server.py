import http.server
import socket
import socketserver
import os
import json
import urllib.parse


def _load_dotenv(dotenv_path: str):
    if not os.path.isfile(dotenv_path):
        return
    try:
        with open(dotenv_path, 'r', encoding='utf-8') as f:
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                key, val = line.split('=', 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except Exception:
        pass


_load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env'))

from tts_orchestrator import TTSFailoverRouter, build_http_response
from translate_core import translate, is_blocked_path
from stt_core import MAX_AUDIO_BYTES, transcribe, stt_key

HOST = os.environ.get('HOST', '127.0.0.1')
PORT = int(os.environ.get('PORT', 3000))
MAX_BODY_BYTES = 64 * 1024
router = TTSFailoverRouter()


class BodyTooLarge(Exception):
    pass


class HighAvailabilityHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.mjs': 'text/javascript',
        '.wasm': 'application/wasm', '.task': 'application/octet-stream',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'SAMEORIGIN')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, api-subscription-key')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        super().end_headers()

    def _json(self, status, body, headers=None):
        data = json.dumps(body).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self):
        try:
            length = int(self.headers.get('Content-Length', 0))
        except ValueError:
            length = -1
        if length < 0:
            raise ValueError('Invalid Content-Length')
        if length > MAX_BODY_BYTES:
            raise BodyTooLarge()
        return json.loads(self.rfile.read(length).decode('utf-8'))

    def _stt(self, query):
        try:
            length = int(self.headers.get('Content-Length', 0))
        except ValueError:
            length = -1
        if not 0 < length <= MAX_AUDIO_BYTES:
            self.close_connection = True  # unread body would corrupt keep-alive framing
            return self._json(413, {"success": False, "error": "too_large"})
        lang = urllib.parse.parse_qs(query).get('lang', [''])[0]
        status, body = transcribe(self.rfile.read(length), self.headers.get('Content-Type'), lang)
        return self._json(status, body)

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def send_head(self):  # single choke point for GET and HEAD static serving
        if is_blocked_path(self.path):
            self.send_error(404, 'Not found')
            return None
        return super().send_head()

    def do_GET(self):
        clean_path = urllib.parse.urlparse(self.path).path.rstrip('/')
        if clean_path in ('/api/health', '/api'):
            return self._json(200, {
                "status": "healthy",
                "service": "Maruthuva TSL Medical AI Bridge",
                "version": "1.0.0",
                "platform": "Local Server",
                "circuit_breaker": router.circuit_breaker.get_status()["state"],
                "cached_items": router.cache.stats()["cached_items"],
                "stt": bool(stt_key()),
            })
        if clean_path == '/api/tts/metrics':
            return self._json(200, {"cache": router.cache.stats(), "circuit_breaker": router.circuit_breaker.get_status()})
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        clean_path = parsed.path.rstrip('/')
        if clean_path == '/api/stt':
            return self._stt(parsed.query)
        if clean_path not in ('/api/tts/synthesize', '/api/translate'):
            return self._json(404, {"error": f"Endpoint not found: {clean_path}"})
        try:
            payload = self._read_json()
            if not isinstance(payload, dict):
                return self._json(400, {"error": "Payload must be a JSON object", "code": "INVALID_JSON"})
            if clean_path == '/api/translate':
                status, body = translate(payload.get('text'), payload.get('src', 'en'), payload.get('tgt', 'ta'))
                return self._json(status, body)
            res = router.route_symptom_to_speech(payload.get('text'), payload.get('speaker', 'kavya'), payload.get('lang'))
            status, body, headers = build_http_response(res)
            return self._json(status, body, headers)
        except BodyTooLarge:
            self.close_connection = True  # unread body would corrupt keep-alive framing
            return self._json(413, {"error": "Request body too large (max 64 KB)"})
        except ValueError as e:  # includes JSONDecodeError / bad UnicodeDecode
            return self._json(400, {"error": f"Invalid request: {e}", "code": "INVALID_JSON"})
        except Exception:
            return self._json(500, {"error": "Internal server error"})


class ThreadingServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    address_family = socket.AF_INET6 if ':' in HOST else socket.AF_INET


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    with ThreadingServer((HOST, PORT), HighAvailabilityHTTPRequestHandler) as httpd:
        print(f"Serving at http://{HOST}:{PORT}")
        httpd.serve_forever()
