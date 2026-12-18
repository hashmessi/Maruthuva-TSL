// Sign pose data for the 3D signer. Data only: the renderer owns all geometry and IK.
// Body axes: +x = signer's LEFT (viewer's right), +y up, +z forward (toward the viewer). Units ~ metres.
// Hand 'R' = signer's right hand (viewer's left). Sign DRAFTS: not reviewed by a Deaf TSL signer.

// Surface anchors: p = point on the body, n = outward surface normal.
export const ANCHORS = {
  forehead: { p: [0, 0.835, 0.088], n: [0, 0.55, 0.83] },
  eyes: { p: [0, 0.775, 0.101], n: [0, 0, 1] },
  eyeR: { p: [-0.036, 0.775, 0.1], n: [0, 0, 1] },
  eyeL: { p: [0.036, 0.775, 0.1], n: [0, 0, 1] },
  templeR: { p: [-0.094, 0.79, 0.02], n: [-0.98, 0, 0.2] },
  templeL: { p: [0.094, 0.79, 0.02], n: [0.98, 0, 0.2] },
  earR: { p: [-0.097, 0.76, -0.01], n: [-1, 0, 0] },
  earL: { p: [0.097, 0.76, -0.01], n: [1, 0, 0] },
  cheekR: { p: [-0.07, 0.715, 0.065], n: [-0.6, 0, 0.8] },
  mouth: { p: [0, 0.7, 0.097], n: [0, -0.3, 0.95] },
  chin: { p: [0, 0.655, 0.082], n: [0, -0.5, 0.85] },
  throat: { p: [0, 0.585, 0.049], n: [0, 0.1, 1] },
  chest: { p: [0, 0.4, 0.105], n: [0, 0, 1] },
  leftChest: { p: [0.085, 0.38, 0.094], n: [0.27, 0, 0.96] }, // heart side
  rightChest: { p: [-0.085, 0.38, 0.094], n: [-0.27, 0, 0.96] },
  abdomen: { p: [0, 0.12, 0.092], n: [0, 0, 1] },
  // free space in front of the body (no surface)
  space: { p: [0, 0.38, 0.3], n: [0, 0, 1] },
  spaceR: { p: [-0.2, 0.34, 0.3], n: [0, 0, 1] },
  spaceL: { p: [0.2, 0.34, 0.3], n: [0, 0, 1] },
  high: { p: [0, 0.91, 0.05], n: [0, 0, 1] },
  highR: { p: [-0.2, 0.95, 0.1], n: [0, 0, 1] },
  highL: { p: [0.2, 0.95, 0.1], n: [0, 0, 1] },
  lowR: { p: [-0.2, 0.12, 0.22], n: [0, 0, 1] },
  lowL: { p: [0.2, 0.12, 0.22], n: [0, 0, 1] },
  restR: { p: [-0.25, -0.03, 0.03], n: [0, 0, 1] },
  restL: { p: [0.25, -0.03, 0.03], n: [0, 0, 1] },
  // dynamic anchors resolved from the left arm each frame: 'forearmL:0.5', 'upperArmL:0.5', 'palmL', 'fingerL'
};

// Hand shapes: curl per finger [thumb, index, middle, ring, pinky], each a number or [mcp, pip, dip] (0..1);
// spread per finger in degrees: [thumb abduction, index, middle, ring, pinky] (positive = away from the middle finger).
const FIST_F = [0.95, 1, 0.85];
export const SHAPES = {
  flat: { curl: [0, 0.03, 0.03, 0.03, 0.03], spread: [30, 1, 0, 1, 3] },
  spread: { curl: [0, 0.02, 0.02, 0.02, 0.02], spread: [45, 10, -2, 9, 20] },
  relaxed: { curl: [[0.15, 0.2, 0.1], [0.2, 0.3, 0.25], [0.25, 0.35, 0.25], [0.3, 0.4, 0.3], [0.35, 0.45, 0.3]], spread: [25, 4, 0, 3, 8] },
  fist: { curl: [[0.6, 0.7, 0.5], FIST_F, FIST_F, FIST_F, FIST_F], spread: [5, 0, 0, 0, 0] },
  point: { curl: [[0.6, 0.7, 0.5], 0, FIST_F, FIST_F, FIST_F], spread: [5, 0, 0, 0, 0] },
  v: { curl: [[0.6, 0.7, 0.5], 0, 0, FIST_F, FIST_F], spread: [5, 9, -9, 0, 0] },
  three: { curl: [[0.6, 0.7, 0.5], 0, 0, 0, FIST_F], spread: [5, 8, 0, 8, 0] },
  claw: { curl: [[0.3, 0.3, 0.3], [0.3, 0.65, 0.5], [0.3, 0.65, 0.5], [0.3, 0.65, 0.5], [0.3, 0.65, 0.5]], spread: [30, 8, 0, 8, 14] },
  clawTight: { curl: [[0.5, 0.5, 0.4], [0.5, 0.85, 0.7], [0.5, 0.85, 0.7], [0.5, 0.85, 0.7], [0.5, 0.85, 0.7]], spread: [20, 4, 0, 4, 8] },
  cup: { curl: [[0.2, 0.25, 0.1], [0.25, 0.4, 0.3], [0.25, 0.4, 0.3], [0.25, 0.4, 0.3], [0.25, 0.4, 0.3]], spread: [35, 2, 0, 2, 5] },
  pinch: { curl: [[0.45, 0.45, 0.4], [0.35, 0.5, 0.35], [0.45, 0.6, 0.4], [0.5, 0.65, 0.4], [0.55, 0.7, 0.4]], spread: [20, 0, 0, 2, 5] },
  inject: { curl: [0, 0.1, 0.1, FIST_F, FIST_F], spread: [50, 0, 0, 0, 0] },
  injectPress: { curl: [[0.5, 0.6, 0.5], 0.1, 0.1, FIST_F, FIST_F], spread: [10, 0, 0, 0, 0] },
  drip: { curl: [[0.2, 0.2, 0.2], [0.1, 0.45, 0.3], [0.1, 0.5, 0.3], [0.1, 0.45, 0.3], [0.1, 0.4, 0.3]], spread: [30, 10, 0, 8, 14] },
};

// Relaxed rest: hands loosely in front at belly height.
export const REST = {
  R: { at: 'restR', ref: 'wrist', shape: 'relaxed', palm: 'in', fing: 'down', elbow: [-0.2, -1, -0.6] },
  L: { at: 'restL', ref: 'wrist', shape: 'relaxed', palm: 'in', fing: 'down', elbow: [0.2, -1, -0.6] },
};
export const DEFAULT_ELBOW = { R: [-0.4, -1, -0.3], L: [0.4, -1, -0.3] };

// hand pose: at = anchor, ref = hand point placed on the anchor ('palm' 'back' 'index' 'thumb' 'tips' 'wrist'),
// palm/fing = direction the palm faces / fingers point ('up' 'down' 'fwd' 'back' 'lt' 'rt' 'in' 'outw' 'body' 'out' or [x,y,z]),
// off = body-space offset, circle = {r, turns, plane} motion over the next segment.
const h = (at, shape, palm, fing, o) => ({ at, shape, palm, fing, ...o });
const k = (t, R, L, contact, ease) => ({ t, R, L, contact, ease });
const S = (...a) => a.flat();
// repeat n cycles: fn(t, phase) with phase 1 = out, 0 = in
const rep = (t0, per, n, fn) => Array.from({ length: n * 2 }, (_, i) => fn(t0 + (i * per) / 2, i % 2 === 0 ? 1 : 0));

const fistChest = (z, at = 'leftChest') => h(at, 'fist', 'body', 'lt', { ref: 'tips', off: [0, 0, z] });
const backFore = (z) => h('forehead', 'flat', 'out', 'lt', { ref: 'back', off: [0, 0.055, z] });
const temple = (side, d, shape = 'claw') => {
  const n = side === 'R' ? -1 : 1;
  return h(side === 'R' ? 'templeR' : 'templeL', shape, 'body', [0, 1, 0.4], { ref: 'tips', off: [n * d, 0, d * 0.2] });
};
const chestPalm = (side, dy, z = 0) =>
  h(side === 'R' ? 'rightChest' : 'leftChest', 'spread', 'body', [side === 'R' ? 0.3 : -0.3, 1, 0], { off: [0, dy, z] });
const cupP = (side, o) => h('mouth', 'cup', 'up', 'fwd', { off: [side === 'R' ? -0.07 : 0.07, -0.07, 0.1], ...o });
const mouthPinch = (z) => h('mouth', 'pinch', 'lt', [0, 0.9, 0.4], { ref: 'thumb', off: [-0.03, -0.005, z] });
const Larm = h('spaceL', 'flat', 'down', 'fwd', { off: [-0.06, 0.06, 0.04] });
const ihand = (z, shape = 'inject') => h('upperArmL:0.5', shape, 'down', [0.5, -0.2, -0.8], { ref: 'index', off: [-0.03, 0, 0.045 + z] });
const idx = (at, fing, o) => h(at, 'point', 'lt', fing, { ref: 'index', ...o });
const foodHand = (z, o) => h('mouth', 'pinch', 'lt', [0, 0.9, 0.4], { ref: 'tips', off: [0, -0.01, z], ...o });
const wristBack = (y) => h('lowR', 'flat', 'up', 'fwd', { off: [0, y, 0] });

export const SIGNS = {
  chest_pain: S(
    k(0, fistChest(0.14)),
    k(550, fistChest(0), null, 'leftChest'),
    rep(800, 500, 3, (t, p) => k(t, fistChest(p ? 0.035 : 0), null, 'leftChest')),
    k(2800, fistChest(0), null, 'leftChest')),

  breathlessness: S(
    k(0, chestPalm('R', -0.03, 0.14), chestPalm('L', -0.03, 0.14)),
    k(500, chestPalm('R', -0.04), chestPalm('L', -0.04), ['rightChest', 'leftChest']),
    rep(750, 440, 4, (t, p) => k(t, chestPalm('R', p ? 0.05 : -0.04), chestPalm('L', p ? 0.05 : -0.04), ['rightChest', 'leftChest'])),
    k(2900, chestPalm('R', -0.04), chestPalm('L', -0.04), ['rightChest', 'leftChest'])),

  fever: S(
    k(0, backFore(0.14)),
    k(500, backFore(0), null, 'forehead'),
    k(800, backFore(0.05), null, 'forehead'),
    k(1100, backFore(0), null, 'forehead'),
    k(1600, backFore(0), null, 'forehead'),
    k(2050, h('forehead', 'spread', 'down', 'fwd', { off: [-0.02, -0.12, 0.3] })),
    k(2450, h('forehead', 'spread', 'down', 'fwd', { off: [-0.02, -0.24, 0.38] })),
    k(2900, h('forehead', 'spread', 'down', 'fwd', { off: [-0.02, -0.24, 0.38] }))),

  headache: S(
    k(0, temple('R', 0.14), temple('L', 0.14)),
    k(500, temple('R', 0), temple('L', 0), ['templeR', 'templeL']),
    rep(800, 450, 3, (t, p) => k(t, temple('R', p ? 0.03 : 0), temple('L', p ? 0.03 : 0), ['templeR', 'templeL'])),
    k(2800, temple('R', 0), temple('L', 0), ['templeR', 'templeL'])),

  stomach_pain: S(
    k(0, h('abdomen', 'flat', 'body', 'lt', { off: [0, 0, 0.14] })),
    k(500, h('abdomen', 'flat', 'body', 'lt', { circle: { r: 0.05, turns: 2, plane: 'xy' } }), null, 'abdomen', 'lin'),
    k(1750, h('abdomen', 'flat', 'body', 'lt'), null, 'abdomen'),
    k(2050, h('abdomen', 'claw', 'body', 'lt'), null, 'abdomen'),
    k(2350, h('abdomen', 'clawTight', 'body', 'lt', { off: [0, 0, 0.01] }), null, 'abdomen'),
    k(2900, h('abdomen', 'clawTight', 'body', 'lt', { off: [0, 0, 0.01] }), null, 'abdomen')),

  vomiting: S(
    k(0, cupP('R'), cupP('L'), ['mouth']),
    k(550, cupP('R', { off: [-0.1, -0.13, 0.32] }), cupP('L', { off: [0.1, -0.13, 0.32] })),
    k(900, cupP('R'), cupP('L'), ['mouth']),
    k(1450, cupP('R', { off: [-0.1, -0.13, 0.32] }), cupP('L', { off: [0.1, -0.13, 0.32] })),
    k(2300, cupP('R', { off: [-0.1, -0.13, 0.32] }), cupP('L', { off: [0.1, -0.13, 0.32] }))),

  throat_pain: S(
    k(0, h('throat', 'cup', 'body', 'lt', { off: [0, 0, 0.14] })),
    k(500, h('throat', 'cup', 'body', 'lt'), null, 'throat'),
    rep(800, 450, 3, (t, p) => k(t, h('throat', p ? 'cup' : 'clawTight', 'body', 'lt'), null, 'throat')),
    k(2700, h('throat', 'clawTight', 'body', 'lt'), null, 'throat')),

  dizziness: S(
    k(0, idx('high', [0.6, 0.8, 0], { palm: 'fwd', off: [0, 0, 0] })),
    k(500, idx('high', [0.6, 0.8, 0], { palm: 'fwd', circle: { r: 0.07, turns: 3, plane: 'xz' } }), null, null, 'lin'),
    k(2300, idx('high', [0.6, 0.8, 0], { palm: 'fwd' })),
    k(2800, idx('high', [0.6, 0.8, 0], { palm: 'fwd' }))),

  medicine_tablet: S(
    k(0, h('space', 'pinch', 'body', 'up', { ref: 'thumb', off: [-0.04, -0.04, 0.02] })),
    k(550, mouthPinch(0.0), null, 'mouth'),
    k(900, mouthPinch(0.0), null, 'mouth'),
    k(1250, mouthPinch(0.1)),
    k(1700, h('chin', 'cup', 'lt', [0, 1, 0.5], { off: [-0.0, -0.02, 0.12] })),
    k(2100, h('chin', 'cup', 'lt', [0, 0.6, 0.8], { off: [0, 0.02, 0.1] }), null, 'mouth'),
    k(2800, h('chin', 'cup', 'lt', [0, 0.6, 0.8], { off: [0, 0.02, 0.1] }), null, 'mouth')),

  injection: S(
    k(0, ihand(0.12)),
    k(550, ihand(0), null, 'upperArmL:0.5'),
    rep(900, 550, 2, (t, p) => k(t, ihand(0, p ? 'inject' : 'injectPress'), null, 'upperArmL:0.5')),
    k(2900, ihand(0, 'injectPress'), null, 'upperArmL:0.5')),

  where_is_pain: S(
    k(0, idx('chest', [0, 0.7, -0.7], { palm: 'lt', off: [0, 0, 0.1] })),
    k(550, idx('chest', [0, 0.7, -0.7], { palm: 'lt' }), null, 'chest'),
    k(1050, idx('chest', [0, 0.7, -0.7], { palm: 'lt' }), null, 'chest'),
    k(1450, h('spaceR', 'spread', 'up', [0, 0.35, 1], { off: [-0.1, -0.02, 0] }), h('spaceL', 'spread', 'up', [0, 0.35, 1], { off: [0.1, -0.02, 0] })),
    k(1850, h('spaceR', 'spread', 'up', [0, 0.35, 1], { off: [-0.1, 0.05, 0.02] }), h('spaceL', 'spread', 'up', [0, 0.35, 1], { off: [0.1, 0.05, 0.02] })),
    k(2200, h('spaceR', 'spread', 'up', [0, 0.35, 1], { off: [-0.1, -0.02, 0] }), h('spaceL', 'spread', 'up', [0, 0.35, 1], { off: [0.1, -0.02, 0] })),
    k(2900, h('spaceR', 'spread', 'up', [0, 0.35, 1], { off: [-0.1, -0.02, 0] }), h('spaceL', 'spread', 'up', [0, 0.35, 1], { off: [0.1, -0.02, 0] }))),

  emergency_sos: S(
    k(0, h('highR', 'spread', 'fwd', 'up'), h('highL', 'spread', 'fwd', 'up')),
    rep(350, 360, 3, (t, p) => k(t, h('highR', 'spread', 'fwd', 'up', { off: [p ? 0.07 : -0.07, 0, 0] }), h('highL', 'spread', 'fwd', 'up', { off: [p ? 0.07 : -0.07, 0, 0] }), null, 'lin')),
    k(1850, h('chest', 'spread', 'body', [0.4, 1, 0], { off: [0.07, 0.04, 0.06] }), h('chest', 'spread', 'body', [-0.4, 1, 0], { off: [-0.07, 0.04, 0.1] })),
    k(2250, h('chest', 'spread', 'body', [0.4, 1, 0], { off: [0.07, 0.04, 0.0] }), h('chest', 'spread', 'body', [-0.4, 1, 0], { off: [-0.07, 0.04, 0.045] }), 'chest'),
    k(2900, h('chest', 'spread', 'body', [0.4, 1, 0], { off: [0.07, 0.04, 0.0] }), h('chest', 'spread', 'body', [-0.4, 1, 0], { off: [-0.07, 0.04, 0.045] }), 'chest')),

  rest_and_water: S(
    k(0, h('cheekR', 'flat', 'lt', 'up', { off: [-0.07, -0.04, 0.1] }), h('cheekR', 'flat', 'rt', 'up', { off: [-0.07, -0.04, 0.1] })),
    k(600, h('cheekR', 'flat', 'lt', 'up', { off: [-0.05, -0.05, 0.03] }), h('cheekR', 'flat', 'rt', 'up', { off: [-0.05, -0.05, 0.03] }), 'cheekR'),
    k(1400, h('cheekR', 'flat', 'lt', 'up', { off: [-0.05, -0.05, 0.03] }), h('cheekR', 'flat', 'rt', 'up', { off: [-0.05, -0.05, 0.03] }), 'cheekR'),
    k(1800, h('mouth', 'cup', 'lt', 'up', { off: [-0.04, -0.03, 0.1] }), 'rest'),
    k(2200, h('mouth', 'cup', 'lt', [0, 0.6, -0.5], { off: [-0.03, -0.03, 0.07] }), 'rest', 'mouth'),
    k(2800, h('mouth', 'cup', 'lt', [0, 0.6, -0.5], { off: [-0.03, -0.03, 0.07] }), 'rest', 'mouth')),

  breathe_deeply: S(
    k(0, h('lowR', 'flat', 'up', 'fwd'), h('lowL', 'flat', 'up', 'fwd')),
    k(700, h('spaceR', 'flat', 'up', 'fwd', { off: [-0.05, 0.1, 0] }), h('spaceL', 'flat', 'up', 'fwd', { off: [0.05, 0.1, 0] })),
    k(1100, h('spaceR', 'flat', 'up', 'fwd', { off: [-0.05, 0.1, 0] }), h('spaceL', 'flat', 'up', 'fwd', { off: [0.05, 0.1, 0] })),
    k(1800, h('lowR', 'flat', 'up', 'fwd'), h('lowL', 'flat', 'up', 'fwd')),
    k(2200, h('lowR', 'flat', 'up', 'fwd'), h('lowL', 'flat', 'up', 'fwd')),
    k(2800, h('lowR', 'flat', 'up', 'fwd'), h('lowL', 'flat', 'up', 'fwd'))),

  open_mouth_tongue: S(
    k(0, idx('mouth', [0, 0.6, -0.8], { off: [0, 0, 0.12] })),
    k(550, idx('mouth', [0, 0.6, -0.8]), null, 'mouth'),
    k(900, idx('mouth', [0, 0.6, -0.8], { circle: { r: 0.045, turns: 1, plane: 'xy' } }), null, 'mouth', 'lin'),
    k(1700, idx('mouth', [0, 0.6, -0.8]), null, 'mouth'),
    k(2100, idx('mouth', [0, 0.6, -0.8], { off: [0, 0, 0.1] })),
    k(2400, idx('mouth', [0, 0.6, -0.8]), null, 'mouth'),
    k(2800, idx('mouth', [0, 0.6, -0.8]), null, 'mouth')),

  cough: S(
    k(0, h('mouth', 'fist', 'body', 'up', { ref: 'tips', off: [0, 0, 0.14] })),
    k(450, h('mouth', 'fist', 'body', 'up', { ref: 'tips', off: [0, 0, 0.02] }), null, 'mouth'),
    rep(700, 400, 3, (t, p) => k(t, h('mouth', 'fist', 'body', 'up', { ref: 'tips', off: [0, 0, p ? 0.07 : 0.0] }), null, 'mouth')),
    k(2500, h('mouth', 'fist', 'body', 'up', { ref: 'tips', off: [0, 0, 0.0] }), null, 'mouth')),

  blood_test: S(
    k(0, h('space', 'pinch', 'body', 'up', { ref: 'thumb', off: [0.0, 0.1, 0.1] }), h('spaceL', 'flat', 'up', 'fwd', { off: [-0.08, 0.07, 0.05] })),
    k(600, h('forearmL:0.3', 'pinch', 'down', 'fwd', { ref: 'thumb', off: [0, 0, 0] }), null, 'forearmL:0.3'),
    k(1100, h('forearmL:0.3', 'pinch', 'down', 'fwd', { ref: 'thumb', off: [0, 0, 0] }), null, 'forearmL:0.3'),
    k(1900, h('forearmL:0.3', 'pinch', 'down', 'fwd', { ref: 'thumb', off: [0, 0.07, 0.05] }), null, 'forearmL:0.3'),
    k(2700, h('forearmL:0.3', 'pinch', 'down', 'fwd', { ref: 'thumb', off: [0, 0.07, 0.05] }), null, 'forearmL:0.3')),

  after_food: S(
    k(0, foodHand(0.14)),
    k(450, foodHand(0), null, 'mouth'),
    k(750, foodHand(0.06), null, 'mouth'),
    k(1050, foodHand(0), null, 'mouth'),
    k(1400, foodHand(0.1)),
    k(2000, h('space', 'flat', 'fwd', 'up', { off: [-0.1, 0.0, 0.2] })),
    k(2800, h('space', 'flat', 'fwd', 'up', { off: [-0.1, 0.0, 0.2] }))),

  before_food: S(
    k(0, h('mouth', 'flat', 'out', 'lt', { ref: 'back', off: [0, 0, 0.12] })),
    k(700, h('mouth', 'flat', 'body', 'up', { off: [-0.25, -0.12, -0.05] })),
    k(1250, h('mouth', 'flat', 'body', 'up', { off: [-0.25, -0.12, -0.05] })),
    k(1700, foodHand(0.14)),
    k(2050, foodHand(0), null, 'mouth'),
    k(2350, foodHand(0.06), null, 'mouth'),
    k(2700, foodHand(0), null, 'mouth'),
    k(3000, foodHand(0), null, 'mouth')),

  morning_afternoon_night: S(
    k(0, h('lowR', 'flat', 'up', 'fwd', { off: [-0.05, 0.0, 0] })),
    k(900, h('spaceR', 'flat', 'up', 'fwd', { off: [-0.03, 0.25, 0.0] })),
    k(1700, h('high', 'flat', 'down', 'fwd', { off: [0, 0.0, 0.1] })),
    k(2000, h('high', 'flat', 'down', 'fwd', { off: [0, 0.0, 0.1] })),
    k(2500, h('eyes', 'flat', 'body', 'lt', { off: [0, 0, 0.03] }), null, 'eyes'),
    k(3000, h('eyes', 'flat', 'body', 'lt', { off: [0, 0, 0.0] }), null, 'eyes')),

  how_many_days: S(
    k(0, h('space', 'point', 'fwd', 'up', { off: [-0.12, 0.1, 0.0] })),
    k(550, h('space', 'point', 'fwd', 'up', { off: [-0.12, 0.1, 0.0] })),
    k(1000, h('space', 'v', 'fwd', 'up', { off: [-0.12, 0.1, 0.0] })),
    k(1450, h('space', 'three', 'fwd', 'up', { off: [-0.12, 0.1, 0.0] })),
    k(1900, h('space', 'spread', 'up', 'fwd', { off: [-0.12, 0.0, 0.0] }), h('spaceL', 'spread', 'up', 'fwd', { off: [-0.03, 0.0, 0.0] })),
    k(2300, h('space', 'spread', 'up', 'fwd', { off: [-0.12, 0.04, 0.03] }), h('spaceL', 'spread', 'up', 'fwd', { off: [-0.03, 0.04, 0.03] })),
    k(2900, h('space', 'spread', 'up', 'fwd', { off: [-0.12, 0.04, 0.03] }), h('spaceL', 'spread', 'up', 'fwd', { off: [-0.03, 0.04, 0.03] }))),

  eye_ear_pain: S(
    k(0, idx('eyeR', [0.55, 0.8, -0.25], { palm: 'fwd', off: [-0.03, -0.02, 0.12] })),
    k(500, idx('eyeR', [0.55, 0.8, -0.25], { palm: 'fwd', off: [-0.025, -0.02, 0] }), null, 'eyeR'),
    k(750, idx('eyeR', [0.55, 0.8, -0.25], { palm: 'fwd', off: [-0.05, -0.04, 0.03] }), null, 'eyeR'),
    k(1000, idx('eyeR', [0.55, 0.8, -0.25], { palm: 'fwd', off: [-0.025, -0.02, 0] }), null, 'eyeR'),
    k(1450, idx('earR', [0.9, 0.3, 0], { palm: 'fwd', off: [-0.14, 0, 0] })),
    k(1850, idx('earR', [0.9, 0.3, 0], { palm: 'fwd' }), null, 'earR'),
    k(2100, idx('earR', [0.9, 0.3, 0], { palm: 'fwd', off: [-0.03, 0, 0] }), null, 'earR'),
    k(2350, idx('earR', [0.9, 0.3, 0], { palm: 'fwd' }), null, 'earR'),
    k(2900, idx('earR', [0.9, 0.3, 0], { palm: 'fwd' }), null, 'earR')),

  allergy: S(
    k(0, h('forearmL:0.5', 'claw', 'down', 'lt', { ref: 'tips', off: [0, 0.1, 0.0] }), h('spaceL', 'flat', 'down', 'fwd', { off: [-0.12, 0.02, 0.02] })),
    k(500, h('forearmL:0.5', 'claw', 'down', 'lt', { ref: 'tips' }), null, 'forearmL:0.5'),
    rep(750, 300, 4, (t, p) => k(t, h('forearmL:0.5', 'claw', 'down', 'lt', { ref: 'tips', off: [0, 0, p ? 0.07 : -0.03] }), null, 'forearmL:0.5', 'lin')),
    k(2800, h('forearmL:0.5', 'claw', 'down', 'lt', { ref: 'tips', off: [0, 0, 0] }), null, 'forearmL:0.5')),

  fracture: S(
    k(0, h('space', 'fist', 'down', 'fwd', { off: [-0.05, 0, 0] }), h('space', 'fist', 'down', 'fwd', { off: [0.05, 0, 0] })),
    k(550, h('space', 'fist', 'down', 'fwd', { off: [-0.03, 0, 0] }), h('space', 'fist', 'down', 'fwd', { off: [0.03, 0, 0] })),
    k(1000, h('space', 'fist', 'down', 'fwd', { off: [-0.03, 0, 0] }), h('space', 'fist', 'down', 'fwd', { off: [0.03, 0, 0] })),
    k(1250, h('space', 'fist', 'up', 'fwd', { off: [-0.17, -0.07, 0.0] }), h('space', 'fist', 'up', 'fwd', { off: [0.17, 0.0, 0.0] })),
    k(1650, h('space', 'fist', 'down', 'fwd', { off: [-0.03, 0, 0] }), h('space', 'fist', 'down', 'fwd', { off: [0.03, 0, 0] })),
    k(1900, h('space', 'fist', 'up', 'fwd', { off: [-0.19, -0.07, 0.0] }), h('space', 'fist', 'up', 'fwd', { off: [0.19, 0.0, 0.0] })),
    k(2800, h('space', 'fist', 'up', 'fwd', { off: [-0.19, -0.07, 0.0] }), h('space', 'fist', 'up', 'fwd', { off: [0.19, 0.0, 0.0] }))),

  bleeding: S(
    k(0, h('forearmL:0.25', 'drip', 'down', 'down', { ref: 'tips', off: [0, 0.03, 0.04] }), h('spaceL', 'flat', 'up', 'fwd', { off: [-0.12, 0.0, 0.0] })),
    k(450, h('forearmL:0.25', 'drip', 'down', 'down', { ref: 'tips' }), null, 'forearmL:0.25'),
    rep(700, 520, 3, (t, p) => k(t, h('forearmL:0.25', 'drip', 'down', 'down', { ref: 'tips', off: [0, p ? -0.05 : 0.03, p ? 0.03 : 0] }), null, 'forearmL:0.25')),
    k(2700, h('forearmL:0.25', 'drip', 'down', 'down', { ref: 'tips', off: [0, -0.05, 0.03] }), null, 'forearmL:0.25')),

  show_prescription: S(
    k(0, idx('palmL', [0.6, 0.2, 0.8], { palm: 'down', off: [0, 0.12, 0] }), h('spaceL', 'flat', 'up', 'fwd', { off: [-0.1, -0.02, -0.05] })),
    k(500, idx('palmL', [0.6, 0.2, 0.8], { palm: 'down' }), null, 'palmL'),
    k(850, idx('palmL', [0.6, 0.2, 0.8], { palm: 'down', off: [-0.04, 0, 0.0] }), null, 'palmL', 'lin'),
    k(1150, idx('palmL', [0.6, 0.2, 0.8], { palm: 'down', off: [0.0, 0, 0.04] }), null, 'palmL', 'lin'),
    k(1450, idx('palmL', [0.6, 0.2, 0.8], { palm: 'down', off: [-0.04, 0, 0.07] }), null, 'palmL', 'lin'),
    k(1750, idx('palmL', [0.6, 0.2, 0.8], { palm: 'down', off: [0.0, 0, 0.1] }), null, 'palmL', 'lin'),
    k(2200, h('space', 'flat', 'up', 'fwd', { off: [-0.12, 0, 0.12] }), h('space', 'flat', 'up', 'fwd', { off: [0.1, 0, 0.12] })),
    k(2900, h('space', 'flat', 'up', 'fwd', { off: [-0.12, 0, 0.12] }), h('space', 'flat', 'up', 'fwd', { off: [0.1, 0, 0.12] }))),

  severe_pain: S(
    k(0, fistChest(0.14, 'rightChest'), fistChest(0.14)),
    k(550, fistChest(0, 'rightChest'), fistChest(0), ['rightChest', 'leftChest']),
    rep(750, 120, 8, (t, p) => k(t, fistChest(p ? 0.012 : 0, 'rightChest'), fistChest(p ? 0.012 : 0), ['rightChest', 'leftChest'], 'lin')),
    k(2800, fistChest(0, 'rightChest'), fistChest(0), ['rightChest', 'leftChest'])),
};

// Used for ids without authored poses (diabetes, blood_pressure).
export const GENERIC = S(
  k(0, h('highR', 'spread', 'fwd', 'up', { off: [0, -0.3, 0.1] })),
  k(600, h('highR', 'spread', 'fwd', 'up', { off: [-0.05, -0.1, 0.1] })),
  k(1000, h('highR', 'spread', 'fwd', 'up', { off: [0.07, -0.1, 0.1] })),
  k(1400, h('highR', 'spread', 'fwd', 'up', { off: [-0.05, -0.1, 0.1] })),
  k(2200, h('highR', 'spread', 'fwd', 'up', { off: [-0.05, -0.1, 0.1] })));
