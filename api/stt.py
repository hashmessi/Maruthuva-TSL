from http.server import BaseHTTPRequestHandler
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import urllib.parse
from stt_core import MAX_AUDIO_BYTES, transcribe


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
            if not 0 < length <= MAX_AUDIO_BYTES:
                return self._send(413, {"success": False, "error": "too_large"})
            lang = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get('lang', [''])[0]
            status, body = transcribe(self.rfile.read(length), self.headers.get('Content-Type'), lang)
            self._send(status, body)
        except Exception:
            self._send(500, {"success": False, "error": "internal"})
