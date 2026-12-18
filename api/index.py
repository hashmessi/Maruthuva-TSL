"""
Vercel Serverless Function Handler for Maruthuva TSL (மருத்துவ TSL)
===================================================================
Provides high-availability endpoints for:
  - GET  /api/health
  - GET  /api/tts/metrics
  - POST /api/tts/synthesize
  - POST /api/translate
  - OPTIONS (CORS preflight)
"""

import sys
import os
import time
import json
import urllib.parse
from http.server import BaseHTTPRequestHandler

# Ensure project root is in sys.path to import tts_orchestrator
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from stt_core import stt_key

try:
    from tts_orchestrator import TTSFailoverRouter, build_http_response
    router = TTSFailoverRouter()
except Exception as e:
    router = None
    router_error = str(e)

from translate_core import translate, is_blocked_path

class handler(BaseHTTPRequestHandler):
    def _send_cors_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, api-subscription-key')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('X-Content-Type-Options', 'nosniff')

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        clean_path = urllib.parse.urlparse(self.path).path.rstrip('/')

        # 1. Health Check Endpoint
        if clean_path in ('/api/health', '/api'):
            cb_state = router.circuit_breaker.get_status().get('state', 'UNKNOWN') if router else 'OFFLINE'
            cached_count = router.cache.stats().get('cached_items', 0) if router else 0
            payload = {
                "status": "healthy" if router else "degraded",
                "service": "Maruthuva TSL (மருத்துவ TSL) Medical AI Bridge",
                "version": "1.0.0",
                "platform": "Vercel Serverless Edge",
                "circuit_breaker": cb_state,
                "cached_items": cached_count,
                "stt": bool(stt_key()),
                "timestamp": time.time()
            }
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps(payload, indent=2).encode('utf-8'))
            return

        # 2. Metrics and Circuit Breaker Telemetry Endpoint
        if clean_path == '/api/tts/metrics':
            if not router:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(json.dumps({"error": router_error}).encode('utf-8'))
                return

            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self._send_cors_headers()
            self.end_headers()
            data = {
                "cache": router.cache.stats(),
                "circuit_breaker": router.circuit_breaker.get_status(),
                "timestamp": time.time()
            }
            self.wfile.write(json.dumps(data, indent=2).encode('utf-8'))
            return

        # 3. Static Files & Root Delivery (index.html, css/*, js/*)
        if is_blocked_path(self.path):
            clean_path = '/__blocked__'
        target_rel = 'index.html' if clean_path in ('', '/', '/index.html') else clean_path.lstrip('/')
        search_dirs = [
            PROJECT_ROOT,
            os.getcwd(),
            os.path.dirname(os.path.abspath(__file__)),
            os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
        ]
        for base_dir in search_dirs:
            candidate = os.path.normpath(os.path.join(base_dir, target_rel))
            if os.path.isfile(candidate):
                mime = 'application/octet-stream'
                lower = candidate.lower()
                if lower.endswith('.html'):
                    mime = 'text/html; charset=utf-8'
                elif lower.endswith('.css'):
                    mime = 'text/css; charset=utf-8'
                elif lower.endswith('.js') or lower.endswith('.mjs'):
                    mime = 'application/javascript; charset=utf-8'
                elif lower.endswith('.json'):
                    mime = 'application/json; charset=utf-8'
                elif lower.endswith('.svg'):
                    mime = 'image/svg+xml'
                elif lower.endswith('.png'):
                    mime = 'image/png'
                elif lower.endswith('.jpg') or lower.endswith('.jpeg'):
                    mime = 'image/jpeg'
                elif lower.endswith('.ico'):
                    mime = 'image/x-icon'
                elif lower.endswith('.wav'):
                    mime = 'audio/wav'

                try:
                    with open(candidate, 'rb') as f:
                        data = f.read()
                    self.send_response(200)
                    self.send_header('Content-Type', mime)
                    self.send_header('Content-Length', str(len(data)))
                    self._send_cors_headers()
                    self.end_headers()
                    self.wfile.write(data)
                    return
                except Exception:
                    pass

        # Fallback 404 for unknown routes
        self.send_response(404)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(json.dumps({"error": f"Endpoint not found: {clean_path}"}).encode('utf-8'))

    def do_POST(self):
        clean_path = urllib.parse.urlparse(self.path).path.rstrip('/')

        # 1. TTS Synthesis Endpoint (/api/tts/synthesize)
        if clean_path == '/api/tts/synthesize':
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length)

            if not router:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(json.dumps({"error": "Router not initialized: " + router_error}).encode('utf-8'))
                return

            try:
                payload = json.loads(body.decode('utf-8'))
                if not isinstance(payload, dict):
                    self.send_response(400)
                    self.send_header('Content-Type', 'application/json; charset=utf-8')
                    self._send_cors_headers()
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": "Payload must be a JSON object", "code": "INVALID_JSON"}).encode('utf-8'))
                    return

                res = router.route_symptom_to_speech(payload.get('text'), payload.get('speaker', 'kavya'), payload.get('lang'))
                status, body_out, extra = build_http_response(res)
                self.send_response(status)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                for k, v in extra.items():
                    self.send_header(k, v)
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(json.dumps(body_out).encode('utf-8'))
                return

            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self._send_cors_headers()
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))
                return

        # 2. Neural Translation Endpoint (/api/translate)
        if clean_path == '/api/translate':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                if not 0 <= content_length <= 64 * 1024:
                    raise ValueError('Request body too large (max 64 KB)')
                payload = json.loads(self.rfile.read(content_length).decode('utf-8'))
                if not isinstance(payload, dict):
                    raise ValueError('Payload must be a JSON object')
                status, body_out = translate(payload.get('text'), payload.get('src', 'en'), payload.get('tgt', 'ta'))
            except ValueError as e:
                status, body_out = 400, {"error": f"Invalid request: {e}"}
            except Exception:
                status, body_out = 500, {"error": "Internal server error"}
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(json.dumps(body_out).encode('utf-8'))
            return

        # Unknown POST route
        self.send_response(404)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(json.dumps({"error": f"Endpoint not found: {clean_path}"}).encode('utf-8'))
