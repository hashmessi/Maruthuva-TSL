# Maruthuva TSL

A browser-based bridge for a consultation between a Deaf Tamil Sign Language (TSL) user and a doctor. It is a prototype for a demo, not a certified medical product.

## How the conversation works

- Patient to doctor: the camera tracks the patient's hands in the browser. When a symptom sign is recognised the app asks "Did you mean ...?". Only after the patient answers Yes is a first-person sentence added to the conversation log and spoken in Tamil and English. (`/?dev=1` adds buttons that simulate signs; they are labelled Simulated.) A patient can also point to a body region, pick a pain level, or press SOS.
- Doctor to patient: the doctor types, speaks (microphone button), or taps a preset question. The text is shown with the TSL avatar signing the words it has signs for, and spoken aloud.
- A simple rule-based triage colour (red, amber, green) is shown from the signs received. It gives no diagnosis.
- Prescriptions are checked against a short built-in list of known drug interactions. It is a short list and not a medical device; a clear result does not mean a prescription is safe.

## Run locally

Windows: double-click `start-demo.bat`. Or:

    python server.py          # http://localhost:3000
    node tools/list_phrases.mjs   # optional: lists the demo sentences

Copy `.env.example` to `.env` and set `SARVAM_API_KEY` for Sarvam voice and speech to text. Without a key the app falls back to Google Translate voice, then browser voice, and browser speech recognition.

Offline demo audio: `python tools/prebuild_audio.py` (needs network once) saves every scripted demo sentence to `assets/audio/` (git-ignored). The server then plays them from disk with no network.

## Record data and train

- Record: serve the repo and open `/dev/record.html`. Use signer codes, not names. Only landmarks are stored, never video. Save files into `data/clips/`.
- Train: `python train/train.py` (needs Node, scikit-learn, numpy). Details in `train/README.md`.

## Status

| Part | State |
| --- | --- |
| Sign recognition | Geometric rules for 8 signs; no trained model yet. No accuracy figure has been measured. |
| TSL avatar signs | Not yet reviewed by a fluent TSL signer. Treat as drafts. |
| Tamil and English voice | Works online; demo sentences work offline after prebuild. |
| Doctor voice input | Sarvam speech to text when a key is set, otherwise browser recognition. |
| Translation | Small built-in clinical phrase map, then MyMemory. Failures are shown, never invented. |

## Privacy

Camera frames stay in the browser. Text that is typed or recognised is sent to the server, which may forward it to Google Translate voice, MyMemory, and Sarvam (when a key is configured). Recorded doctor audio is sent to Sarvam for transcription when a key is configured. Browser speech recognition may use the browser vendor's own service.

## Tests

    python -m unittest tests.test_tts
    node --test tests/

## Deploy on Vercel

Static files and `api/*.py` deploy as they are (`vercel.json` only sets headers). Set `SARVAM_API_KEY` in the project environment. The filesystem is read-only there and `assets/audio/` is not committed, so offline audio is a local feature.
