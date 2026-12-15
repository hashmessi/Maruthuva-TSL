// Pure feature extractor shared by training (via train/extract.mjs) and in-browser inference.
// clip frames -> fixed-length vector. x is scaled by aspect so distances are isotropic.
export const STEPS = 16;
const PER_HAND = 17; // present, palm(2), 5 tips(10), 4 body distances
export const FEATURE_LENGTH = 2 * STEPS * PER_HAND + 6;
const SIDES = ['Left', 'Right'];
const PALM_IDS = [0, 5, 9, 13, 17];
const TIPS = [4, 8, 12, 16, 20];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function body(pose, aspect) {
  if (!Array.isArray(pose) || pose.length < 33) return null;
  const P = (i) => ({ x: pose[i].x * aspect, y: pose[i].y, v: pose[i].visibility ?? 1 });
  const [nose, ls, rs, lh, rh, m1, m2] = [0, 11, 12, 23, 24, 9, 10].map(P);
  if (nose.v < 0.5 || ls.v < 0.5 || rs.v < 0.5) return null;
  const sw = dist(ls, rs);
  if (sw < 0.05) return null;
  const mid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hips = lh.v >= 0.5 && rh.v >= 0.5;
  const abdomen = hips
    ? { x: mid.x + 0.7 * ((lh.x + rh.x) / 2 - mid.x), y: mid.y + 0.7 * ((lh.y + rh.y) / 2 - mid.y) }
    : { x: mid.x, y: mid.y + 0.9 * sw };
  return {
    sw, mid, nose, abdomen,
    mouth: { x: (m1.x + m2.x) / 2, y: (m1.y + m2.y) / 2 },
    chest: { x: mid.x, y: mid.y + 0.4 * sw }
  };
}

export const bodyVisible = (pose, aspect) => body(pose, aspect) !== null;

function handVec(hand, b, aspect) {
  const out = new Array(PER_HAND).fill(0);
  if (!hand || !b) return out;
  const l = hand.image.map((p) => ({ x: p.x * aspect, y: p.y }));
  const palm = {
    x: PALM_IDS.reduce((s, i) => s + l[i].x, 0) / PALM_IDS.length,
    y: PALM_IDS.reduce((s, i) => s + l[i].y, 0) / PALM_IDS.length
  };
  const size = Math.max(dist(l[0], l[9]), 1e-6);
  out[0] = 1;
  out[1] = (palm.x - b.mid.x) / b.sw;
  out[2] = (palm.y - b.mid.y) / b.sw;
  TIPS.forEach((t, i) => {
    out[3 + 2 * i] = (l[t].x - l[0].x) / size;
    out[4 + 2 * i] = (l[t].y - l[0].y) / size;
  });
  [b.nose, b.mouth, b.chest, b.abdomen].forEach((p, i) => { out[13 + i] = dist(palm, p) / b.sw; });
  return out;
}

export function features(frames, aspect) {
  const out = [];
  const fs = [...(frames ?? [])].sort((a, b) => a.t - b.t);
  if (!fs.length) return new Array(FEATURE_LENGTH).fill(0);
  const t0 = fs[0].t, span = fs[fs.length - 1].t - t0;
  const steps = [[], []]; // per hand slot, per step vector
  for (let k = 0; k < STEPS; k++) {
    const target = t0 + (span * k) / (STEPS - 1);
    let f = fs[0];
    for (const c of fs) if (Math.abs(c.t - target) < Math.abs(f.t - target)) f = c;
    const b = body(f.pose, aspect);
    SIDES.forEach((side, s) => steps[s].push(handVec((f.hands ?? []).find((h) => h.side === side), b, aspect)));
  }
  const vel = [];
  for (const hv of steps) {
    out.push(...hv.flat());
    let n = 0, vx = 0, vy = 0, vt = 0;
    for (let k = 1; k < STEPS; k++) {
      const a = hv[k - 1], c = hv[k];
      if (!a[0] || !c[0]) continue;
      n++;
      vx += Math.abs(c[1] - a[1]);
      vy += Math.abs(c[2] - a[2]);
      for (let i = 3; i < 13; i++) vt += Math.abs(c[i] - a[i]) / 10;
    }
    vel.push(n ? vx / n : 0, n ? vy / n : 0, n ? vt / n : 0);
  }
  return [...out, ...vel];
}
