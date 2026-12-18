"""Generate disk-cached TTS audio (assets/audio/) for every sentence the scripted demo speaks. Starts no server.
Run from anywhere: python tools/prebuild_audio.py. Needs network once; existing entries are skipped."""
import json
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ["TTS_CACHE_WRITE"] = "1"

import server  # loads .env and builds the router; does not bind a port
from tts_orchestrator import NO_SPEAKER

SPEAKER = "kavya"  # the client's default


def phrases():
    out = subprocess.run(["node", os.path.join(ROOT, "tools", "list_phrases.mjs")], capture_output=True, check=True, cwd=ROOT)
    return json.loads(out.stdout.decode("utf-8"))


def main():
    router, done, fails = server.router, 0, 0
    items = phrases()
    for i, p in enumerate(items, 1):
        res = router.route_symptom_to_speech(p["text"], SPEAKER, p["lang"])
        if not res["success"]:
            fails += 1
            print(f"[{i}/{len(items)}] FAIL {p['lang']} {p['text'][:30]!r}")
            if fails >= 3:
                print("3 consecutive failures, stopping")
                return 1
            continue
        fails = 0
        if res["cached"]:
            print(f"[{i}/{len(items)}] skip (cached)")
            continue
        if res["speaker"] != NO_SPEAKER:  # also store the keyless entry so the demo works offline without a key
            router.cache.put(res["text_normalized"], p["lang"], NO_SPEAKER, res["audio_bytes"], res["engine"])
        done += 1
        print(f"[{i}/{len(items)}] {res['engine']} {p['lang']}")
        time.sleep(0.5)
    print(f"generated {done}, total phrases {len(items)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
