import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../js/services/signRules.js';
import { createSignTrigger } from '../js/services/signTrigger.js';

const A = 4 / 3;
// Upright person; shoulder width 0.32 in aspect-scaled units.
const SW = 0.32;
function makePose(vis = 1) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  const set = (i, xs, y, v = vis) => { p[i] = { x: xs / A, y, z: 0, visibility: v }; };
  set(0, 0.667, 0.14);
  set(7, 0.667 - 0.08, 0.1); set(8, 0.667 + 0.08, 0.1);
  set(9, 0.667 - 0.02, 0.19); set(10, 0.667 + 0.02, 0.19);
  set(11, 0.667 - SW / 2, 0.4); set(12, 0.667 + SW / 2, 0.4);
  set(23, 0.667 - 0.08, 0.8); set(24, 0.667 + 0.08, 0.8);
  return p;
}
const pose = makePose();
const T = { // targets in scaled coords
  chest: { x: 0.667, y: 0.4 + 0.4 * SW }, forehead: { x: 0.667, y: 0.14 - 0.3 * SW },
  mouth: { x: 0.667, y: 0.19 }, abdomen: { x: 0.667, y: 0.4 + 0.7 * 0.4 },
  temple: { x: 0.667 - 0.08, y: 0.1 - 0.1 * SW }
};

// Synthetic upright hand, hand length L = 0.45 shoulder widths, palm centre at (cx, cy) scaled coords.
function hand(cx, cy, kind = 'open') {
  const L = 0.45 * SW;
  const wx = cx, wy = cy + 0.36 * L;
  const pts = Array(21);
  const put = (i, dx, dy) => { pts[i] = { x: (wx + dx * L) / A, y: wy + dy * L, z: 0 }; };
  put(0, 0, 0);
  [[1, -0.15, -0.1], [2, -0.3, -0.25], [3, -0.4, -0.35], [4, -0.45, -0.45]].forEach(([i, x, y]) => put(i, x, y));
  const xs = [-0.2, -0.07, 0.07, 0.2];
  xs.forEach((x, f) => {
    const base = 5 + 4 * f;
    const isOpen = kind === 'open' || (kind === 'point' && f === 0);
    put(base, x, -0.45);
    if (isOpen) { put(base + 1, x, -0.65); put(base + 2, x, -0.8); put(base + 3, x, -0.95); }
    else { put(base + 1, x, -0.55); put(base + 2, x, -0.45); put(base + 3, x, -0.3); }
  });
  return { side: 'Left', image: pts };
}
const cls = (hands, p = pose) => classify({ hands, pose: p, aspect: A });

test('trigger: single frame never fires', () => {
  const tr = createSignTrigger();
  assert.equal(tr.update('fever', 0).fired, false);
  assert.equal(tr.update(null, 33).fired, false);
});

test('trigger: 6s hold at 30fps fires exactly once; release then re-hold fires again', () => {
  const tr = createSignTrigger();
  let fires = 0, t = 0;
  for (let i = 0; i < 180; i++, t += 1000 / 30) fires += tr.update('fever', t).fired ? 1 : 0;
  assert.equal(fires, 1);
  for (let i = 0; i < 20; i++, t += 1000 / 30) tr.update(null, t); // 660ms neutral
  for (let i = 0; i < 60; i++, t += 1000 / 30) fires += tr.update('fever', t).fired ? 1 : 0;
  assert.equal(fires, 2);
});

test('trigger: switching straight to another sign needs a release', () => {
  const tr = createSignTrigger();
  let fires = 0, t = 0;
  for (let i = 0; i < 60; i++, t += 33) fires += tr.update('fever', t).fired ? 1 : 0;
  for (let i = 0; i < 60; i++, t += 33) fires += tr.update('headache', t).fired ? 1 : 0;
  assert.equal(fires, 1);
});

test('rules: no pose -> null', () => {
  assert.equal(cls([hand(T.chest.x, T.chest.y, 'fist')], null).signId, null);
  assert.equal(cls([hand(T.chest.x, T.chest.y, 'fist')], makePose(0)).signId, null);
});

test('rules: one positive pose per sign', () => {
  const c = (id, hands) => assert.equal(cls(hands).signId, id, id);
  c('chest_pain', [hand(T.chest.x, T.chest.y, 'fist')]);
  c('breathlessness', [hand(T.chest.x - 0.08, T.chest.y, 'open'), hand(T.chest.x + 0.08, T.chest.y, 'open')]);
  c('fever', [hand(T.forehead.x, T.forehead.y, 'open')]);
  c('headache', [hand(T.temple.x, T.temple.y, 'fist')]);
  c('stomach_pain', [hand(T.abdomen.x, T.abdomen.y, 'fist')]);
  c('vomiting', [hand(T.mouth.x, T.mouth.y, 'open')]);
  c('dizziness', [hand(0.667 + 0.15, 0.14, 'point')]);
  c('emergency_sos', [hand(0.667 - 0.25, 0.0, 'open'), hand(0.667 + 0.25, 0.0, 'open')]);
});

test('rules: resting at side or in empty space -> null', () => {
  assert.equal(cls([hand(0.667 + 0.25, 0.8, 'open')]).signId, null);
  assert.equal(cls([hand(0.667 + 0.3, 0.8, 'fist')]).signId, null);
  assert.equal(cls([hand(1.1, 0.5, 'open')]).signId, null);
  assert.equal(cls([hand(0.2, 0.3, 'fist')]).signId, null);
});

test('rules: one-hand sweep gives a sign on <25% of 20x20 positions', () => {
  for (const kinds of [['fist'], ['open'], ['fist', 'open']]) {
    let hit = 0, n = 0;
    for (const kind of kinds) {
      for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++, n++) {
        if (cls([hand(((i + 0.5) / 20) * A, (j + 0.5) / 20, kind)]).signId) hit++;
      }
    }
    assert.ok(hit / n < 0.25, `${kinds}: ${hit}/${n}`);
  }
});
