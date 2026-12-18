import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import tts_orchestrator as tts
from translate_core import is_blocked_path, translate
import stt_core

TA = "எனக்கு தலைவலி இருக்கிறது."


def make_router(**kw):
    return tts.TTSFailoverRouter(api_keys=kw.pop("api_keys", None), cache_dir=kw.pop("cache_dir", None), **kw)


class Fake:
    def __init__(self, name, audio=None):
        self.name, self.audio, self.calls = name, audio, 0

    def synthesize(self, text, lang):
        self.calls += 1
        if self.audio is None:
            raise RuntimeError("down")
        return self.audio


class TtsTests(unittest.TestCase):
    def setUp(self):
        self.env = mock.patch.dict(os.environ, {"SARVAM_API_KEY": "", "INDICF5_URL": ""})
        self.env.start()

    def tearDown(self):
        self.env.stop()

    def test_all_engines_fail_returns_503_no_audio(self):
        r = make_router()
        r.fallbacks = [Fake("google_translate_tts"), Fake("os_voice")]
        res = r.route_symptom_to_speech(TA, "kavya", "ta")
        self.assertFalse(res["success"])
        self.assertEqual(res["status_code"], 503)
        self.assertNotIn("audio_bytes", res)
        status, body, _ = tts.build_http_response(res)
        self.assertEqual(status, 503)
        self.assertFalse(body["success"])

    def test_no_beep_generator_left(self):
        self.assertFalse(hasattr(tts, "Tier2IndicF5HotStandby"))
        self.assertNotIn("_generate_fallback_audio_wav", open(tts.__file__, encoding="utf-8").read())

    def test_cache_hit_marks_cached_and_source_engine(self):
        r = make_router()
        g = Fake("google_translate_tts", b"ID3" + b"x" * 200)
        r.fallbacks = [g]
        first = r.route_symptom_to_speech(TA, "kavya", "ta")
        self.assertTrue(first["success"])
        self.assertEqual(first["engine"], "google_translate_tts")
        self.assertFalse(first["cached"])
        self.assertFalse(first["speaker_applied"])
        second = r.route_symptom_to_speech(TA, "vijay", "ta")  # speaker irrelevant for google: same cache entry
        self.assertTrue(second["cached"])
        self.assertEqual(second["engine"], "cache")
        self.assertEqual(second["source_engine"], "google_translate_tts")
        self.assertEqual(g.calls, 1)

    def test_sarvam_speaker_applied_and_cache_keyed_by_it(self):
        r = make_router(api_keys=["k"])
        with mock.patch.object(r.tier1_engine, "synthesize", return_value=(b"RIFF" + b"0" * 100, 10.0)) as m:
            a = r.route_symptom_to_speech(TA, "vijay", "ta")
            b = r.route_symptom_to_speech(TA, "kavya", "ta")
            c = r.route_symptom_to_speech(TA, "vijay", "ta")
        self.assertEqual(a["engine"], "sarvam")
        self.assertTrue(a["speaker_applied"])
        self.assertEqual(m.call_args_list[0].args[2], "vijay")
        self.assertEqual(m.call_count, 2)
        self.assertFalse(b["cached"])
        self.assertTrue(c["cached"])
        self.assertEqual(c["source_engine"], "sarvam")

    def test_speaker_normalisation(self):
        self.assertEqual(tts.normalize_speaker("Meera"), "kavya")
        self.assertEqual(tts.normalize_speaker(" VIJAY "), "vijay")
        self.assertEqual(tts.normalize_speaker("nobody"), "kavya")
        self.assertEqual(tts.normalize_speaker(None), "kavya")

    def test_indicf5_only_when_configured(self):
        self.assertFalse(any(e.name == "indicf5_local" for e in make_router().fallbacks))
        self.assertTrue(any(e.name == "indicf5_local" for e in make_router(local_indicf5_url="http://x").fallbacks))

    def test_disk_cache_roundtrip_and_readonly(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"TTS_CACHE_WRITE": "1"}):
            c = tts.DeterministicAudioCache(disk_dir=d)
            c.put("t", "ta", "default", b"ID3" + b"1" * 50, "google_translate_tts")
            c2 = tts.DeterministicAudioCache(disk_dir=d)
            self.assertEqual(c2.get("t", "ta", "default")[1], "google_translate_tts")
            with mock.patch("builtins.open", side_effect=OSError("read-only")):
                c.put("u", "ta", "default", b"ID3" + b"2" * 50, "x")  # must not raise

    def test_translate_failure_is_honest(self):
        with mock.patch("urllib.request.urlopen", side_effect=OSError("offline")):
            _, body = translate("some unmapped sentence", "en", "ta")
        self.assertEqual(body, {"success": False, "translatedText": "", "model": "mymemory"})
        _, hit = translate("Do you have fever?")
        self.assertEqual(hit["model"], "clinical_map")


class SttTests(unittest.TestCase):
    def test_no_key_503(self):
        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": ""}):
            self.assertEqual(stt_core.transcribe(b"x", "audio/webm", "ta-IN"), (503, {"success": False, "error": "no_key"}))

    def test_transcript_and_codec_params_stripped(self):
        class Resp:
            def __enter__(self): return self
            def __exit__(self, *a): pass
            def read(self): return '{"transcript": " வணக்கம் "}'.encode("utf-8")
        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "k"}), \
                mock.patch("urllib.request.urlopen", return_value=Resp()) as m:
            status, body = stt_core.transcribe(b"audio", "audio/webm;codecs=opus", "ta-IN")
        self.assertEqual((status, body), (200, {"success": True, "transcript": "வணக்கம்"}))
        req = m.call_args.args[0]
        self.assertEqual(req.get_header("Api-subscription-key"), "k")
        self.assertIn(b'name="model"\r\n\r\nsaaras:v4', req.data)

    def test_upstream_failure_502_no_leak(self):
        with mock.patch.dict(os.environ, {"SARVAM_API_KEY": "k"}), \
                mock.patch("urllib.request.urlopen", side_effect=OSError("secret upstream detail")):
            status, body = stt_core.transcribe(b"audio", "audio/webm", "en-IN")
        self.assertEqual((status, body), (502, {"success": False, "error": "stt_failed"}))

    def test_over_2mb_413_via_server(self):
        import http.client, threading
        import server
        with server.ThreadingServer(("127.0.0.1", 0), server.HighAvailabilityHTTPRequestHandler) as httpd:
            threading.Thread(target=httpd.serve_forever, daemon=True).start()
            c = http.client.HTTPConnection("127.0.0.1", httpd.server_address[1])
            # Declare the size only: the server refuses before reading, so sending 2 MB races the connection close.
            c.request("POST", "/api/stt?lang=ta-IN", headers={"Content-Type": "audio/webm", "Content-Length": str(2 * 1024 * 1024 + 1)})
            r = c.getresponse()
            self.assertEqual(r.status, 413)
            httpd.shutdown()


class PathGuardTests(unittest.TestCase):
    def test_blocked(self):
        for p in ["/.env", "/%2eenv", "/%252eenv", "/.git/config", "/server.py", "/api/../.env",
                  "/\\.env", "/js/..%5c.env", "/__pycache__/x.pyc", "/tts_orchestrator.py?x=1", "/server.py."]:
            self.assertTrue(is_blocked_path(p), p)

    def test_allowed(self):
        for p in ["/index.html", "/vendor/mediapipe/wasm/vision_wasm_internal.wasm", "/js/app.js", "/"]:
            self.assertFalse(is_blocked_path(p), p)


if __name__ == "__main__":
    unittest.main()
