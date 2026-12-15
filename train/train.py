"""Train the sign classifier from data/clips/*.json. Features come from js/services/signFeatures.js
(via train/extract.mjs) so training and in-browser inference share one implementation."""
import argparse, copy, datetime, glob, json, os, subprocess, sys, tempfile
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import f1_score, precision_recall_fscore_support, confusion_matrix
from sklearn.model_selection import LeaveOneGroupOut, StratifiedKFold

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N_AUG = 3
POSE_PAIRS = [(1, 4), (2, 5), (3, 6), (7, 8), (9, 10), (11, 12), (13, 14), (15, 16), (17, 18),
              (19, 20), (21, 22), (23, 24), (25, 26), (27, 28), (29, 30), (31, 32)]
THRESHOLDS = np.round(np.arange(0.30, 0.951, 0.05), 2)


def load_clips(folder):
    clips = []
    for path in sorted(glob.glob(os.path.join(folder, "*.json"))):
        d = json.load(open(path, encoding="utf-8"))
        for c in (d["clips"] if isinstance(d, dict) and "clips" in d else [d]):
            if c.get("version") == 1 and c.get("sign") and c.get("signer") and c.get("frames"):
                clips.append(c)
    return clips


def mirror(c):
    c = copy.deepcopy(c)
    for f in c["frames"]:
        for h in f["hands"]:
            h["side"] = "Left" if h["side"] == "Right" else "Right"
            for p in h["image"]: p["x"] = 1 - p["x"]
            for p in h["world"]: p["x"] = -p["x"]
        if f.get("pose"):
            for p in f["pose"]: p["x"] = 1 - p["x"]
            for a, b in POSE_PAIRS: f["pose"][a], f["pose"][b] = f["pose"][b], f["pose"][a]
    return c


def jitter(c, rng):
    c = copy.deepcopy(c)
    s, dx, dy, speed = rng.uniform(0.92, 1.08), rng.uniform(-.03, .03), rng.uniform(-.03, .03), rng.uniform(0.9, 1.1)
    tf = lambda p: p.update(x=0.5 + s * (p["x"] - 0.5) + dx, y=0.5 + s * (p["y"] - 0.5) + dy)
    keep = [f for f in c["frames"] if rng.random() > 0.1] or c["frames"]
    for f in keep:
        f["t"] *= speed
        for h in f["hands"]:
            for p in h["image"]: tf(p)
        for p in f.get("pose") or []: tf(p)
    c["frames"] = keep
    return c


def extract(clips):
    with tempfile.TemporaryDirectory() as td:
        i, o = os.path.join(td, "in.json"), os.path.join(td, "out.json")
        json.dump({"clips": clips}, open(i, "w"))
        subprocess.run(["node", os.path.join(ROOT, "train", "extract.mjs"), i, o], check=True)
        return np.array(json.load(open(o))["X"], dtype=float)


def make_models():
    return {
        "logreg": lambda: LogisticRegression(C=1.0, max_iter=3000),
        "mlp": lambda: MLPClassifier(hidden_layer_sizes=(64,), alpha=1e-3, max_iter=600, random_state=0),
    }


def fit(factory, X, y):
    mean, std = X.mean(0), X.std(0)
    std[std < 1e-6] = 1.0
    return factory().fit((X - mean) / std, y), mean, std


def sig5(a):
    return json.loads(json.dumps(np.asarray(a, dtype=float).tolist()), parse_float=lambda s: float(f"{float(s):.5g}"))


def layers_of(m, kind):
    if kind == "logreg":
        Ws, bs = [m.coef_.T], [m.intercept_]
    else:
        Ws, bs = m.coefs_, m.intercepts_
    out = []
    for i, (W, b) in enumerate(zip(Ws, bs)):
        last = i == len(Ws) - 1
        if last and W.shape[1] == 1:  # binary: softmax([0, z]) == [1-sigmoid(z), sigmoid(z)]
            W, b = np.hstack([np.zeros_like(W), W]), np.concatenate([[0.0], b])
        out.append({"W": sig5(W), "b": sig5(b), "activation": "softmax" if last else "relu"})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=os.path.join(ROOT, "data", "clips"))
    ap.add_argument("--out", default=os.path.join(ROOT, "js", "data", "signModel.json"))
    ap.add_argument("--synthetic", action="store_true", help="label evaluation 'synthetic' and write <out>.probe.json (tests only)")
    a = ap.parse_args()

    clips = load_clips(a.data)
    labels = sorted({c["sign"] for c in clips})
    if len(labels) < 2 or "neutral" not in labels:
        sys.exit(f"Refusing to train: need >=2 classes including 'neutral', found {labels}")
    y = np.array([labels.index(c["sign"]) for c in clips])
    groups = np.array([c["signer"] for c in clips])
    signers = sorted(set(groups))
    counts = np.bincount(y, minlength=len(labels))
    if counts.min() < 2:
        sys.exit(f"Refusing to train: every class needs >=2 clips, counts={dict(zip(labels, counts.tolist()))}")

    rng = np.random.default_rng(0)
    aug, src = [], []  # augmented copies of training clips only; src = index of source clip
    for i, c in enumerate(clips):
        for k in range(N_AUG):
            aug.append(mirror(jitter(c, rng)) if k == N_AUG - 1 else jitter(c, rng)); src.append(i)
    src = np.array(src)
    Xall = extract(clips + aug)
    X, Xa = Xall[:len(clips)], Xall[len(clips):]

    if len(signers) >= 2:
        evaluation = "leave_one_signer_out"
        splits = list(LeaveOneGroupOut().split(X, y, groups))
    else:
        evaluation = "same_signer"
        print("WARNING: only one signer. The score below is SAME-PERSON and says nothing about new users.")
        splits = list(StratifiedKFold(min(5, counts.min()), shuffle=True, random_state=0).split(X, y))

    best = None
    for name, factory in make_models().items():
        oof = np.zeros((len(clips), len(labels)))
        for tr, te in splits:
            m = np.isin(src, tr)
            mdl, mean, std = fit(factory, np.vstack([X[tr], Xa[m]]), np.concatenate([y[tr], y[src[m]]]))
            oof[np.ix_(te, mdl.classes_)] = mdl.predict_proba((X[te] - mean) / std)
        f1 = f1_score(y, oof.argmax(1), average="macro", labels=range(len(labels)), zero_division=0)
        print(f"{name}: grouped-CV macroF1 {f1:.3f}")
        if best is None or f1 > best[0]: best = (f1, name, oof)
    f1, kind, oof = best
    print(f"chosen: {kind} ({evaluation})")

    neu = labels.index("neutral")
    pred, conf = oof.argmax(1), oof.max(1)
    def neutral_fp(t):
        n = y == neu
        return float(((pred[n] != neu) & (conf[n] >= t)).mean())
    ok = [t for t in THRESHOLDS if neutral_fp(t) <= 0.02]
    threshold = float(ok[0] if ok else THRESHOLDS[-1])
    if not ok: print(f"WARNING: neutral false positives cannot reach <=2%; using {threshold}")

    p, r, _, s = precision_recall_fscore_support(y, pred, labels=range(len(labels)), zero_division=0)
    report = {
        "evaluation": "synthetic" if a.synthetic else evaluation,
        "signers": len(signers), "clips": len(clips), "macroF1": float(f"{f1:.5g}"),
        "perClass": {l: {"precision": float(f"{p[i]:.5g}"), "recall": float(f"{r[i]:.5g}"), "support": int(s[i])} for i, l in enumerate(labels)},
        "confusion": confusion_matrix(y, pred, labels=range(len(labels))).tolist(),
        "neutralFalsePositiveRate": float(f"{neutral_fp(threshold):.5g}"),
        "trainedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
    }
    print(json.dumps({k: report[k] for k in ("evaluation", "signers", "clips", "macroF1", "neutralFalsePositiveRate")}))

    mdl, mean, std = fit(make_models()[kind], np.vstack([X, Xa]), np.concatenate([y, y[src]]))
    model = {"labels": labels, "mean": sig5(mean), "std": sig5(std), "layers": layers_of(mdl, kind),
             "threshold": threshold, "report": report}
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    json.dump(model, open(a.out, "w"))
    if a.synthetic:
        idx = list(range(0, len(clips), max(1, len(clips) // 5)))[:5]
        probs = mdl.predict_proba((X[idx] - mean) / std)
        json.dump({"clipIdx": idx, "X": X[idx].tolist(), "proba": probs.tolist()}, open(a.out + ".probe.json", "w"))
    print("wrote", a.out)


if __name__ == "__main__":
    main()
