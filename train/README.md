# Sign model training

1. Record clips: serve the repo root (e.g. `python -m http.server`) and open `/dev/record.html`. Use a signer code (S1, S2...), never a real name. Save `clips_<signer>.json` into `data/clips/`. Get >=3 signers if you want an honest score.
2. `python train/train.py` (needs Node on PATH, scikit-learn, numpy). Writes `js/data/signModel.json`.
3. Score is leave-one-signer-out when >=2 signers; with one signer it is labelled `same_signer` (same-person, optimistic).
4. Apps load it with `loadSignModel()` then `engine.setClassifier(createModelClassifier(model))`.

Landmarks only are stored, never video. Test: `node --test tests/model.test.mjs` (uses synthetic data in a temp dir only).
