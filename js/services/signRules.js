// Pure geometric rules for 8 signs. Everything is measured relative to the body and scaled by
// shoulder width (sw). x is multiplied by the video aspect ratio so distances are isotropic.
// `score` is a 0..1 geometric fit (1 = centred on the target). It is NOT a probability.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const FINGERS = [[8, 6], [12, 10], [16, 14], [20, 18]]; // [tip, pip]
const PALM_IDS = [0, 5, 9, 13, 17];

export function palmCentre(lm) {
  return {
    x: PALM_IDS.reduce((s, i) => s + lm[i].x, 0) / PALM_IDS.length,
    y: PALM_IDS.reduce((s, i) => s + lm[i].y, 0) / PALM_IDS.length
  };
}

// Body targets in aspect-scaled coordinates, or null when the pose is not usable (never guess).
function body(pose, aspect) {
  if (!Array.isArray(pose) || pose.length < 33) return null;
  const P = (i) => ({ x: pose[i].x * aspect, y: pose[i].y, v: pose[i].visibility ?? 1 });
  const [nose, ls, rs, lh, rh] = [0, 11, 12, 23, 24].map(P);
  if (nose.v < 0.5 || ls.v < 0.5 || rs.v < 0.5) return null;
  const sw = dist(ls, rs);
  if (sw < 0.05) return null;
  const mid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hips = lh.v >= 0.5 && rh.v >= 0.5;
  const abdomen = hips
    ? { x: mid.x + 0.7 * ((lh.x + rh.x) / 2 - mid.x), y: mid.y + 0.7 * ((lh.y + rh.y) / 2 - mid.y) }
    : { x: mid.x, y: mid.y + 0.9 * sw };
  const [m1, m2] = [9, 10].map(P);
  const temples = [7, 8].map(P).filter((e) => e.v >= 0.3).map((e) => ({ x: e.x, y: e.y - 0.1 * sw }));
  return {
    sw, nose, temples, abdomen,
    chest: { x: mid.x, y: mid.y + 0.4 * sw },
    forehead: { x: nose.x, y: nose.y - 0.3 * sw },
    mouth: { x: (m1.x + m2.x) / 2, y: (m1.y + m2.y) / 2 }
  };
}

// Small target markers for the overlay, in image-normalised coordinates. Empty when body untracked.
export function markers(pose, aspect = 4 / 3) {
  const b = body(pose, aspect);
  if (!b) return [];
  return [b.chest, b.abdomen, b.forehead, b.mouth, ...b.temples].map((p) => ({ x: p.x / aspect, y: p.y }));
}

function handFeatures(image, aspect) {
  const l = image.map((p) => ({ x: p.x * aspect, y: p.y }));
  const wrist = l[0];
  // Rotation invariant: a finger is open when its tip is clearly farther from the wrist than its PIP.
  const open = FINGERS.map(([t, p]) => dist(l[t], wrist) > 1.3 * dist(l[p], wrist));
  const n = open.filter(Boolean).length;
  const kind = n === 4 ? 'open' : n === 0 ? 'fist' : n === 1 && open[0] ? 'point' : 'other';
  return { l, wrist, kind, palm: palmCentre(l) };
}

const fit = (d, r) => Math.max(0, 1 - d / r);

export function classify({ hands, pose, aspect = 4 / 3 } = {}) {
  const b = body(pose, aspect);
  if (!b || !hands?.length) return { signId: null, candidates: [] };
  const hs = hands.map((h) => handFeatures(h.image, aspect));
  const best = {};
  const add = (id, s) => { if (s > 0 && s > (best[id] ?? 0)) best[id] = s; };
  const { sw } = b;

  for (const h of hs) {
    if (h.kind === 'fist') add('chest_pain', fit(dist(h.palm, b.chest), 0.35 * sw));
    if (h.kind === 'open') {
      add('fever', fit(dist(h.palm, b.forehead), 0.3 * sw));
      add('vomiting', fit(dist(h.palm, b.mouth), 0.3 * sw));
    }
    if (h.kind !== 'point') {
      for (const t of b.temples) add('headache', fit(dist(h.palm, t), 0.4 * sw));
    }
    add('stomach_pain', fit(dist(h.palm, b.abdomen), 0.3 * sw));
    if (h.kind === 'point') {
      const tip = h.l[8];
      const up = tip.y < b.nose.y && tip.y < h.l[5].y - 0.15 * sw;
      if (up) add('dizziness', fit(dist(tip, { x: b.nose.x, y: b.nose.y - 0.1 * sw }), 0.8 * sw));
    }
  }

  if (hs.length >= 2) {
    const onChest = hs.filter((h) => h.kind === 'open' && dist(h.palm, b.chest) <= 0.5 * sw);
    if (onChest.length >= 2) {
      add('breathlessness', onChest.slice(0, 2).reduce((s, h) => s + fit(dist(h.palm, b.chest), 0.5 * sw), 0) / 2);
    }
    const rise = hs.map((h) => (b.nose.y - h.wrist.y) / sw);
    if (rise.filter((r) => r >= 0.2).length >= 2) {
      add('emergency_sos', Math.min(1, [...rise].sort((a, c) => c - a)[1]));
    }
  }

  const candidates = Object.entries(best)
    .map(([signId, score]) => ({ signId, score }))
    .sort((a, c) => c.score - a.score);
  return { signId: candidates[0]?.signId ?? null, candidates };
}
