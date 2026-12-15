// Synthetic data lives only in a temp dir; the trained model is labelled 'synthetic' and must be rejected by the loader.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { features, FEATURE_LENGTH } from '../js/services/signFeatures.js';
import { loadSignModel, createModelClassifier, predictProba } from '../js/services/signModel.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASPECT = 4 / 3;
let seed = 1;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5);

const POSE_AT = { neutral: [0.3, 0.8], chest_pain: [0.5, 0.52], fever: [0.5, 0.22] };
function clip(sign, signer) {
  const [cx, cy] = POSE_AT[sign];
  const frames = Array.from({ length: 30 }, (_, i) => {
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 0.99 }));
    Object.assign(pose[11], { x: 0.4, y: 0.45 }); Object.assign(pose[12], { x: 0.6, y: 0.45 });
    Object.assign(pose[23], { x: 0.43, y: 0.8 }); Object.assign(pose[24], { x: 0.57, y: 0.8 });
    Object.assign(pose[9], { x: 0.48, y: 0.36 }); Object.assign(pose[10], { x: 0.52, y: 0.36 });
    const image = Array.from({ length: 21 }, (_, k) => ({
      x: cx + 0.01 * k * Math.cos(k) + 0.01 * rnd(), y: cy + 0.01 * k * Math.sin(k) + 0.01 * rnd(), z: 0
    }));
    return { t: Math.round(i * 66.6), hands: [{ side: 'Right', image, world: image }], pose };
  });
  return { version: 1, sign, signer, aspect: ASPECT, frames };
}

test('JS inference matches sklearn; loader rejects synthetic model', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'signmodel-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'clips'));
  const clips = [];
  for (const signer of ['S1', 'S2', 'S3']) for (const sign of Object.keys(POSE_AT)) for (let i = 0; i < 6; i++) clips.push(clip(sign, signer));
  writeFileSync(join(dir, 'clips', 'all.json'), JSON.stringify({ clips }));
  const out = join(dir, 'model.json');
  const py = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    [join(ROOT, 'train', 'train.py'), '--data', join(dir, 'clips'), '--out', out, '--synthetic'], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr + py.stdout);

  const model = JSON.parse(readFileSync(out, 'utf8'));
  const probe = JSON.parse(readFileSync(out + '.probe.json', 'utf8'));
  assert.equal(model.report.evaluation, 'synthetic');
  assert.ok(model.labels.includes('neutral'));

  probe.clipIdx.forEach((ci, k) => {
    const x = features(clips[ci].frames, ASPECT);
    assert.equal(x.length, FEATURE_LENGTH);
    const p = predictProba(model, x);
    p.forEach((v, j) => assert.ok(Math.abs(v - probe.proba[k][j]) < 1e-3, `clip ${ci} class ${j}: ${v} vs ${probe.proba[k][j]}`));

    // Same through the streaming classifier with an injected clock.
    let now = 0;
    const cls = createModelClassifier(model, () => now);
    let res;
    for (const f of clips[ci].frames) { now = f.t; res = cls({ hands: f.hands, pose: f.pose, aspect: ASPECT }); }
    const j = probe.proba[k].indexOf(Math.max(...probe.proba[k]));
    assert.equal(res.candidates[0].signId, model.labels[j]);
    assert.ok(Math.abs(res.candidates[0].score - probe.proba[k][j]) < 1e-3);
  });

  const cls = createModelClassifier(model, () => 0);
  assert.equal(cls({ hands: [], pose: null, aspect: ASPECT }).signId, null);

  globalThis.fetch = async () => ({ ok: true, json: async () => model });
  assert.equal(await loadSignModel('x'), null);
  globalThis.fetch = async () => ({ ok: false });
  assert.equal(await loadSignModel('x'), null);
  assert.ok(!existsSync(join(ROOT, 'js', 'data', 'signModel.json')));
});
