from http.server import BaseHTTPRequestHandler
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from translate_core import translate


class handler(BaseHTTPRequestHandler):
    def _send(self, status, body):
        data = json.dumps(body).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, api-subscription-key')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get('Content-Length', 0))
            if not 0 <= length <= 64 * 1024:
                return self._send(413, {"error": "Request body too large (max 64 KB)"})
            payload = json.loads(self.rfile.read(length).decode('utf-8'))
            if not isinstance(payload, dict):
                return self._send(400, {"error": "Payload must be a JSON object"})
            status, body = translate(payload.get('text'), payload.get('src', 'en'), payload.get('tgt', 'ta'))
            self._send(status, body)
        except ValueError as e:
            self._send(400, {"error": f"Invalid request: {e}"})
        except Exception:
            self._send(500, {"error": "Internal server error"})
