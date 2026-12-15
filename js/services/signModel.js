// In-browser inference for the model written by train/train.py. Features come from signFeatures.js.
import { features, bodyVisible } from './signFeatures.js';

const WINDOW_MS = 2000;
const MIN_SPAN_MS = 1500;

// null when missing or synthetic: a synthetic model must never drive the app.
export async function loadSignModel(url = '/js/data/signModel.json') {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const m = await r.json();
    return m?.report?.evaluation === 'synthetic' ? null : m;
  } catch {
    return null;
  }
}

export function predictProba(model, x) {
  let a = x.map((v, i) => (v - model.mean[i]) / model.std[i]);
  for (const { W, b, activation } of model.layers) {
    const z = b.map((bj, j) => bj + a.reduce((s, v, i) => s + v * W[i][j], 0));
    if (activation === 'relu') a = z.map((v) => Math.max(0, v));
    else if (activation === 'softmax') {
      const m = Math.max(...z);
      const e = z.map((v) => Math.exp(v - m));
      const s = e.reduce((p, q) => p + q, 0);
      a = e.map((v) => v / s);
    } else a = z;
  }
  return a;
}

export function createModelClassifier(model, now = () => performance.now()) {
  let win = [];
  return ({ hands, pose, aspect }) => {
    const t = now();
    win.push({ t, hands: hands.map((h) => ({ side: h.side, image: h.image })), pose });
    win = win.filter((f) => f.t >= t - WINDOW_MS);
    const none = { signId: null, candidates: [] };
    if (!bodyVisible(pose, aspect) || t - win[0].t < MIN_SPAN_MS) return none;
    const p = predictProba(model, features(win, aspect));
    const candidates = model.labels.map((signId, i) => ({ signId, score: p[i] }))
      .sort((a, b) => b.score - a.score).slice(0, 3);
    const top = candidates[0];
    const ok = top.signId !== 'neutral' && top.score >= model.threshold;
    return { signId: ok ? top.signId : null, candidates };
  };
}
