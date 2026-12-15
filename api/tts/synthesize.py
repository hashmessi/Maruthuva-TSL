from http.server import BaseHTTPRequestHandler
import sys
import os
import json

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

try:
    from tts_orchestrator import TTSFailoverRouter, build_http_response
    router = TTSFailoverRouter()
except Exception as e:
    router = None
    router_error = str(e)

class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, api-subscription-key')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.end_headers()

    def do_POST(self):
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length)

        if not router:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({"error": "Router not initialized: " + router_error}).encode('utf-8'))
            return

        try:
            payload = json.loads(body.decode('utf-8'))
            if not isinstance(payload, dict):
                self.send_response(400)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({"error": "Payload must be a JSON object", "code": "INVALID_JSON"}).encode('utf-8'))
                return

            res = router.route_symptom_to_speech(payload.get('text'), payload.get('speaker', 'kavya'), payload.get('lang'))
            status, body_out, extra = build_http_response(res)
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            for k, v in extra.items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(json.dumps(body_out).encode('utf-8'))
            return

        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))
            return
