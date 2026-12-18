// 3D upper-body signer (Three.js, vendored). Draft signs: not reviewed by a Deaf TSL signer.
// Pose data lives in ../data/signPoses.js; arms use analytic two-bone IK; hands are fully articulated.
import * as THREE from '/vendor/three/three.module.js';
import { getTslSignById } from '../data/tslMedicalVocabulary.js?v=20260911_hd_hands_v4';
import { ANCHORS, SHAPES, SIGNS, REST, DEFAULT_ELBOW } from '../data/signPoses.js';

const { Vector3: V3, Quaternion: Q4, Matrix4: M4 } = THREE;
const D2R = Math.PI / 180;
const HS = 1.25; // hand scale (readability)
const L1 = 0.29, L2 = 0.27; // upper arm, forearm
const SHOULDER = { R: new V3(-0.215, 0.485, 0), L: new V3(0.215, 0.485, 0) };
const WIDE = new Set(['fever', 'eye_ear_pain', 'emergency_sos', 'dizziness', 'morning_afternoon_night']);
const TRANS = 300, REST_TRANS = 600, END_PAUSE = 700;
const smooth = (u) => u * u * (3 - 2 * u);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Registry of recorded clips: playSign prefers these over authored poses.
export const clipRegistry = new Map();
export function setClips(obj) {
  clipRegistry.clear();
  for (const [id, clip] of Object.entries(obj || {})) if (clip) clipRegistry.set(id, clip);
}

// ---------------------------------------------------------------- body collision
const PROF = [[-0.14, 0.165], [0, 0.168], [0.14, 0.172], [0.28, 0.186], [0.38, 0.194], [0.46, 0.2], [0.51, 0.17], [0.55, 0.11], [0.58, 0.055]];
const TD = 0.55; // torso depth / width
function torsoR(y) {
  if (y <= PROF[0][0]) return PROF[0][1];
  for (let i = 1; i < PROF.length; i++) {
    if (y <= PROF[i][0]) { const [y0, r0] = PROF[i - 1], [y1, r1] = PROF[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); }
  }
  return PROF[PROF.length - 1][1];
}
// Push a point just outside torso / head / neck (in place).
function pushOut(p, m) {
  if (p.y < 0.58 && p.y > -0.2) {
    const r = torsoR(p.y), a = r + m, b = r * TD + m;
    const q = (p.x / a) ** 2 + (p.z / b) ** 2;
    if (q < 1) { if (q < 1e-6) p.z = b; else { const k = 1 / Math.sqrt(q); p.x *= k; p.z *= k; } }
  }
  const a = 0.095 + m, b = 0.115 + m, c = 0.1 + m;
  const dx = p.x / a, dy = (p.y - 0.76) / b, dz = (p.z - 0.01) / c, q = dx * dx + dy * dy + dz * dz;
  if (q < 1) {
    if (q < 1e-6) p.z = 0.01 + c;
    else { const k = 1 / Math.sqrt(q); p.x *= k; p.y = 0.76 + (p.y - 0.76) * k; p.z = 0.01 + (p.z - 0.01) * k; }
  }
  if (p.y > 0.53 && p.y < 0.66) {
    const r = 0.05 + m, zz = p.z + 0.005, qq = p.x * p.x + zz * zz;
    if (qq < r * r) { if (qq < 1e-8) p.z = r; else { const k = r / Math.sqrt(qq); p.x *= k; p.z = zz * k - 0.005; } }
  }
}

// ---------------------------------------------------------------- hand rig
const FD = [ // index..pinky: x offset, knuckle y, phalanx lengths, radius
  { x: 0.0425, y: 0.097, L: [0.04, 0.023, 0.019], r: 0.0138 },
  { x: 0.0142, y: 0.1, L: [0.044, 0.026, 0.02], r: 0.0142 },
  { x: -0.0142, y: 0.097, L: [0.041, 0.024, 0.019], r: 0.0134 },
  { x: -0.0425, y: 0.092, L: [0.032, 0.018, 0.017], r: 0.0124 },
];
const TH_L = [0.03, 0.034, 0.028];
const MAXF = [90 * D2R, 105 * D2R, 80 * D2R], MAXT = [50 * D2R, 55 * D2R, 75 * D2R];
const SPREAD_DIR = [0, 1, 1, -1, -1];
const geoCache = new Map();
function taper(len, rb, rt) {
  const key = `${len}|${rb}|${rt}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.CylinderGeometry(rt, rb, len, 14, 1).translate(0, len / 2, 0));
  return geoCache.get(key);
}
const SPH = new THREE.SphereGeometry(1, 20, 14);

function makeHand(s, M) {
  const root = new THREE.Group();
  root.scale.setScalar(HS);
  const mesh = (g, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m;
  };
  mesh(SPH, M.skin, root, 0, 0.052, 0, 0.058, 0.056, 0.024);              // palm
  mesh(SPH, M.palm, root, 0, 0.046, 0.015, 0.04, 0.038, 0.01);            // palm pad (darker)
  mesh(SPH, M.skin, root, s * 0.034, 0.04, 0.006, 0.03, 0.044, 0.02);     // thenar base
  mesh(SPH, M.skin, root, 0, 0.0, 0, 0.034, 0.03, 0.026);                 // wrist blend
  const mk = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const rig = { root, s, fingers: [], tips: [] };
  rig.mk = { wrist: mk(root, 0, 0, 0), palm: mk(root, 0, 0.05, 0.026), back: mk(root, 0, 0.05, -0.024), knuckle: mk(root, 0, 0.098, 0) };
  FD.forEach((f, i) => {
    const sp = new THREE.Group(); sp.position.set(s * f.x, f.y, 0); root.add(sp);
    const joints = []; let parent = sp, rb = f.r;
    for (let j = 0; j < 3; j++) {
      const jg = new THREE.Group(); parent.add(jg); joints.push(jg);
      const rt = rb * 0.9;
      mesh(SPH, M.skin, jg, 0, 0, 0, rb, rb, rb);
      mesh(taper(f.L[j], rb, rt), M.skin, jg);
      if (j === 2) {
        mesh(SPH, M.skin, jg, 0, f.L[j], 0, rt, rt, rt);
        mesh(SPH, M.nail, jg, 0, f.L[j] * 0.6, -rt * 0.8, rt * 0.62, f.L[j] * 0.36, rt * 0.2);
        rig.tips.push(mk(jg, 0, f.L[j], rt * 0.7));
      }
      const next = new THREE.Group(); next.position.y = f.L[j]; jg.add(next); parent = next; rb = rt;
    }
    rig.fingers.push({ sp, joints });
  });
  // thumb: abduction group + 3 joints flexing about an oblique axis (toward palm, across it)
  const tb = new THREE.Group(); tb.position.set(s * 0.046, 0.034, 0.008); root.add(tb);
  const abd = new THREE.Group(); tb.add(abd);
  const axis = new V3(1, 0, 0.7 * s).normalize();
  const tj = []; let tp = abd, rb = 0.0172;
  for (let j = 0; j < 3; j++) {
    const jg = new THREE.Group(); tp.add(jg); tj.push(jg);
    const rt = rb * 0.9;
    mesh(SPH, M.skin, jg, 0, 0, 0, rb, rb, rb);
    mesh(taper(TH_L[j], rb, rt), M.skin, jg);
    if (j === 2) {
      mesh(SPH, M.skin, jg, 0, TH_L[j], 0, rt, rt, rt);
      mesh(SPH, M.nail, jg, 0, TH_L[j] * 0.6, -rt * 0.8, rt * 0.62, TH_L[j] * 0.34, rt * 0.2);
      rig.mk.thumb = mk(jg, 0, TH_L[j], rt * 0.7);
    }
    const next = new THREE.Group(); next.position.y = TH_L[j]; jg.add(next); tp = next; rb = rt;
  }
  rig.thumb = { abd, joints: tj, axis };
  rig.mk.index = rig.tips[0]; rig.mk.middle = rig.tips[1];
  return rig;
}
const _q = new Q4();
function poseHand(rig, a) {
  const s = rig.s;
  for (let f = 0; f < 4; f++) {
    const F = rig.fingers[f];
    F.sp.rotation.z = -s * SPREAD_DIR[f + 1] * a[16 + f] * D2R;
    for (let j = 0; j < 3; j++) F.joints[j].rotation.x = a[(f + 1) * 3 + j] * MAXF[j];
  }
  rig.thumb.abd.rotation.z = -s * a[15] * D2R;
  for (let j = 0; j < 3; j++) rig.thumb.joints[j].quaternion.copy(_q.setFromAxisAngle(rig.thumb.axis, a[j] * MAXT[j]));
}
function refPos(rig, name, out) {
  rig.root.updateMatrixWorld(true);
  if (name === 'tips') {
    out.set(0, 0, 0); const t = new V3();
    for (const m of rig.tips) out.add(m.getWorldPosition(t));
    return out.multiplyScalar(1 / rig.tips.length);
  }
  return (rig.mk[name] || rig.mk.palm).getWorldPosition(out);
}
function shapeToArr(sh) { // 15 curls then 5 spreads
  const a = new Float32Array(20);
  for (let f = 0; f < 5; f++) {
    const c = sh.curl[f];
    for (let j = 0; j < 3; j++) a[f * 3 + j] = Array.isArray(c) ? c[j] : c;
    a[15 + f] = sh.spread[f];
  }
  return a;
}

// ---------------------------------------------------------------- state helpers
function blend(a, b, w, out) {
  out = out || { wrist: new V3(), quat: new Q4(), shape: new Float32Array(20), elbow: new V3(), ref: a.ref };
  out.wrist.lerpVectors(a.wrist, b.wrist, w);
  out.quat.copy(a.quat).slerp(b.quat, w);
  out.elbow.lerpVectors(a.elbow, b.elbow, w);
  for (let i = 0; i < 20; i++) out.shape[i] = a.shape[i] + (b.shape[i] - a.shape[i]) * w;
  out.ref = w < 0.5 ? a.ref : b.ref;
  return out;
}
const cloneState = (s) => blend(s, s, 0);
const DIRS = { up: [0, 1, 0], down: [0, -1, 0], fwd: [0, 0, 1], back: [0, 0, -1], lt: [1, 0, 0], rt: [-1, 0, 0] };
function dirVec(spec, s, n, out) {
  if (Array.isArray(spec)) return out.set(spec[0], spec[1], spec[2]).normalize();
  if (spec === 'body') return out.copy(n).negate();
  if (spec === 'out') return out.copy(n);
  if (spec === 'in') return out.set(s, 0, 0);
  if (spec === 'outw') return out.set(-s, 0, 0);
  const d = DIRS[spec] || DIRS.fwd; return out.set(d[0], d[1], d[2]);
}
const PLANES = { xy: [[1, 0, 0], [0, 1, 0]], xz: [[1, 0, 0], [0, 0, 1]], yz: [[0, 1, 0], [0, 0, 1]] };

function ik(S, W, hint, out) { // returns elbow in out.elbow, clamped wrist in out.wrist
  const d0 = W.clone().sub(S); let d = d0.length();
  const max = L1 + L2 - 1e-3, min = Math.abs(L1 - L2) + 1e-2;
  d = clamp(d, min, max);
  const dir = d0.lengthSq() > 1e-9 ? d0.normalize() : new V3(0, -1, 0);
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
  const perp = hint.clone().addScaledVector(dir, -hint.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0).addScaledVector(dir, dir.y);
  perp.normalize();
  out.wrist.copy(S).addScaledVector(dir, d);
  out.elbow.copy(S).addScaledVector(dir, a).addScaledVector(perp, h);
}

// ---------------------------------------------------------------- renderer
export class TslAvatarRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.currentSign = null;
    this.speed = 1;
    this.reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ok = false;
    this.mode = 'live'; // live | frozen
    this.t = 0; this.tl = null; this.items = []; this.idx = 0; this.done = true; this.restAt = 0;
    this.snap = null; this.cur = {}; this.ctx = {}; this.animTime = 0;
    this.view = { cur: 0, target: 0 };
    this._last = null; this.token = 0;
    if (!canvas) return;
    try {
      this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch (e) { console.warn('Signer: WebGL unavailable', e); return; }
    this.ok = true;
    this._build();
    this.restTl = this._signTimeline([{ t: 0 }]);
    this.tl = this.restTl;
    this._compute(this.tl, 0);
    this.resize();
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => this.resize()).observe(canvas);
    this._prev = 0;
    requestAnimationFrame((n) => this._loop(n));
  }

  // ---- scene
  _build() {
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color('#14181d');
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x2b2f36, 1.1));
    const key = new THREE.DirectionalLight(0xfff1e2, 2.3); key.position.set(-0.8, 1.4, 1.6); scene.add(key);
    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.7); fill.position.set(1.4, 0.4, 1.2); scene.add(fill);
    const rim2 = new THREE.DirectionalLight(0xfff4ea, 0.9); rim2.position.set(1, 0.9, 1); scene.add(rim2);
    const rim = new THREE.DirectionalLight(0x9ee3e0, 1.6); rim.position.set(0.2, 1, -1.6); scene.add(rim);
    const std = (c, r = 0.62) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
    const M = (this.M = { skin: std('#dba983'), palm: std('#cc9774'), nail: std('#e9c1b0', 0.35), top: std('#0d9488', 0.85), hair: std('#2b1c15', 0.8) });
    const fig = new THREE.Group(); scene.add(fig);
    // torso (lathe, squashed in depth)
    const torso = new THREE.Mesh(new THREE.LatheGeometry(PROF.map(([y, r]) => new THREE.Vector2(r, y)), 48), M.top);
    torso.scale.z = TD; fig.add(torso);
    const cap = new THREE.Mesh(SPH, M.top); cap.scale.set(0.17, 0.02, 0.17 * TD); cap.position.y = -0.14; fig.add(cap);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.14, 24), M.skin); neck.position.set(0, 0.6, -0.005); fig.add(neck);
    // head
    const head = new THREE.Group(); head.position.set(0, 0.76, 0.01); fig.add(head);
    const hm = new THREE.Mesh(SPH, M.skin); hm.scale.set(0.095, 0.115, 0.1); head.add(hm);
    const part = (g, mat, p, sc, rot) => { const m = new THREE.Mesh(g, mat); m.position.set(...p); m.scale.set(...sc); if (rot) m.rotation.set(...rot); head.add(m); return m; };
    const dark = std('#241812', 0.5), white = std('#f4f1ec', 0.3), lip = std('#8f3b3a', 0.5);
    for (const sx of [-1, 1]) {
      part(SPH, white, [sx * 0.036, 0.015, 0.088], [0.0135, 0.01, 0.007]);
      part(SPH, dark, [sx * 0.036, 0.015, 0.094], [0.0063, 0.0063, 0.004]);
      part(new THREE.CapsuleGeometry(1, 2, 4, 8), M.hair, [sx * 0.037, 0.043, 0.089], [0.0034, 0.0075, 0.003], [0, 0, Math.PI / 2 - sx * 0.12]);
      part(SPH, M.skin, [sx * 0.096, -0.002, -0.02], [0.012, 0.026, 0.018]);
    }
    part(SPH, M.skin, [0, -0.017, 0.098], [0.011, 0.016, 0.014]);
    const mouth = part(new THREE.TorusGeometry(0.02, 0.0025, 8, 20, Math.PI), lip, [0, -0.043, 0.088], [1, 0.6, 0.6], [0, 0, Math.PI]);
    mouth.rotation.set(0.12, 0, Math.PI);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, 1.2), M.hair);
    hair.scale.set(0.1, 0.122, 0.106); hair.rotation.x = -0.45; head.add(hair);
    // arms + hands
    this.rigs = {}; this.probe = {}; this.arms = {};
    for (const s of ['R', 'L']) {
      const sg = s === 'R' ? 1 : -1;
      this.rigs[s] = makeHand(sg, M); scene.add(this.rigs[s].root);
      this.probe[s] = makeHand(sg, M);
      const limb = (rb, rt, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, 1, 20).translate(0, 0.5, 0), mat); scene.add(m); return m; };
      const ball = (r, mat) => { const m = new THREE.Mesh(SPH, mat); m.scale.setScalar(r); scene.add(m); return m; };
      const sh = ball(0.048, M.top); sh.position.set(SHOULDER[s].x * 0.94, SHOULDER[s].y, 0);
      this.arms[s] = { upper: limb(0.044, 0.04, M.top), mid: limb(0.036, 0.034, M.skin), fore: limb(0.034, 0.026, M.skin), elbow: ball(0.034, M.skin), wristB: ball(0.026, M.skin) };
    }
    // contact rings + trails
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 20, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,190,90,0)'); gr.addColorStop(0.55, 'rgba(255,190,90,0.0)'); gr.addColorStop(0.72, 'rgba(255,190,90,0.85)'); gr.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.rings = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      m.visible = false; scene.add(m); return m;
    });
    this.trail = {};
    for (const s of ['R', 'L']) {
      const N = 70, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 4), 4));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
      line.frustumCulled = false; scene.add(line);
      this.trail[s] = { pts: [], line, N };
    }
  }

  resize() {
    if (!this.ok) return;
    const c = this.canvas, p = c.parentElement;
    const w = c.clientWidth || (p && p.clientWidth) || 480, h = c.clientHeight || (p && p.clientHeight) || 380;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._cam(true);
    this.gl.render(this.scene, this.camera);
  }

  _cam(snap) {
    const v = this.view;
    v.cur = snap || this.reduced ? v.target : v.cur + (v.target - v.cur) * 0.14;
    const th = Math.tan((this.camera.fov * D2R) / 2);
    const zt = this.zt || 1;
    this.zoom = snap || this.reduced || !this.zoom ? zt : this.zoom + (zt - this.zoom) * 0.1;
    const dist = Math.max(0.47 / th, 0.5 / (th * this.camera.aspect)) * this.zoom;
    let c = new V3(0, 0.42 + (this.zoom - 1) * 0.5, 0.05), dd = dist;
    if (this.focus) { c = this.focus.c; dd = this.focus.d; }
    this.camera.position.set(c.x + Math.sin(v.cur) * dd, c.y, c.z + Math.cos(v.cur) * dd);
    this.camera.lookAt(c);
  }

  setView(name) { this.view.target = name === 'side' ? -50 * D2R : 0; if (this.mode === 'frozen') this._cam(true); }
  // dev: close-up on a point (null = normal framing)
  focusOn(x, y, z, d) { this.focus = x === undefined ? null : { c: new V3(x, y, z), d }; this._cam(true); this.gl.render(this.scene, this.camera); }
  setSpeed(x) { this.speed = clamp(+x || 1, 0.25, 2); }

  // ---- compile poses -> timelines
  _compile(hk, s) {
    if (hk === 'rest') hk = REST[s];
    const sh = typeof hk.shape === 'string' ? SHAPES[hk.shape] || SHAPES.flat : hk.shape;
    const shape = shapeToArr(sh), rig = this.probe[s];
    poseHand(rig, shape);
    rig.root.position.set(0, 0, 0); rig.root.quaternion.identity();
    const ref = hk.ref || 'palm';
    return {
      hk, s, shape, ref, refLocal: refPos(rig, ref, new V3()),
      off: new V3(...(hk.off || [0, 0, 0])), elbow: new V3(...(hk.elbow || DEFAULT_ELBOW[s])).normalize(),
    };
  }

  _anchor(spec, ctx) {
    const st = ANCHORS[spec];
    if (st) return { p: new V3(...st.p), n: new V3(...(st.n || [0, 0, 1])).normalize() };
    const [name, fs] = spec.split(':'), f = fs === undefined ? 0.5 : +fs, L = ctx.L || this.restL;
    if (name === 'forearmL' || name === 'upperArmL') {
      const a = name === 'forearmL' ? L.elbow : SHOULDER.L, b = name === 'forearmL' ? L.wrist : L.elbow;
      const d = b.clone().sub(a).normalize(), p = a.clone().lerp(b, f);
      const ref = name === 'forearmL' ? new V3(0, 1, 0) : new V3(1, 0, 0);
      let n = ref.clone().addScaledVector(d, -ref.dot(d));
      if (n.lengthSq() < 0.1) n = new V3(0, 0, 1).addScaledVector(d, -d.z);
      n.normalize();
      return { p: p.addScaledVector(n, name === 'forearmL' ? 0.028 : 0.043), n };
    }
    if (name === 'palmL') return { p: L.palmP.clone(), n: L.palmN.clone() };
    return { p: L.tip.clone(), n: new V3(0, 1, 0) };
  }

  _resolve(c, ctx) {
    const s = c.s === 'R' ? 1 : -1, a = this._anchor(c.hk.at, ctx);
    const Z = dirVec(c.hk.palm, s, a.n, new V3()).normalize();
    const F = dirVec(c.hk.fing, s, a.n, new V3());
    const Y = F.addScaledVector(Z, -F.dot(Z));
    if (Y.lengthSq() < 1e-6) Y.set(Z.y || 0.001, -Z.x, 0).addScaledVector(Z, 0);
    Y.normalize();
    const X = new V3().crossVectors(Y, Z);
    const quat = new Q4().setFromRotationMatrix(new M4().makeBasis(X, Y, Z));
    const target = a.p.add(c.off);
    return { wrist: target.sub(c.refLocal.clone().applyQuaternion(quat)), quat, shape: c.shape, elbow: c.elbow, ref: c.ref };
  }

  _signTimeline(keys) {
    const tracks = { R: [], L: [] };
    for (const s of ['R', 'L']) {
      let cur = this._compile('rest', s);
      for (const kf of keys) {
        const explicit = kf[s] !== undefined && kf[s] !== null;
        if (explicit) cur = this._compile(kf[s], s);
        tracks[s].push({ t: kf.t, c: cur, ease: kf.ease, circle: explicit ? cur.hk.circle : null });
      }
    }
    const dur = keys[keys.length - 1].t;
    const cons = keys.map((kf) => (kf.contact ? [].concat(kf.contact) : []));
    const seg = (tr, t) => {
      t = clamp(t, 0, dur); let i = 0;
      while (i < tr.length - 2 && t >= tr[i + 1].t) i++;
      const A = tr[i], B = tr[Math.min(i + 1, tr.length - 1)];
      const u = B.t > A.t ? clamp((t - A.t) / (B.t - A.t), 0, 1) : 1;
      return { i, A, B, u, w: A.ease === 'lin' ? u : smooth(u) };
    };
    return {
      dur,
      hand: (s, t, ctx) => {
        const { A, B, u, w } = seg(tracks[s], t);
        const sa = this._resolve(A.c, ctx), sb = A.c === B.c ? sa : this._resolve(B.c, ctx);
        const out = blend(sa, sb, w);
        if (A.circle) {
          const [ax, ay] = PLANES[A.circle.plane || 'xy'], th = 2 * Math.PI * A.circle.turns * u, r = A.circle.r;
          out.wrist.addScaledVector(new V3(...ax), r * (Math.cos(th) - 1)).addScaledVector(new V3(...ay), r * Math.sin(th));
        }
        return out;
      },
      contacts: (t) => {
        const { i, w } = seg(tracks.R, t), a = cons[i], b = cons[Math.min(i + 1, cons.length - 1)], r = [];
        for (const n of new Set([...a, ...b])) r.push({ name: n, a: (a.includes(n) ? 1 - w : 0) + (b.includes(n) ? w : 0) });
        return r;
      },
    };
  }

  // Retarget a recorded clip (MediaPipe pose + hand landmarks) onto the rig.
  _clipTimeline(clip) {
    const asp = clip.aspect || 1, fr = clip.frames || [], t0 = fr.length ? fr[0].t : 0;
    const prev = { R: null, L: null }, frames = [];
    const sm = (a, b, k) => (a && b ? blend(a, b, k) : b);
    for (const f of fr) {
      const P = f.pose;
      if (!P || P.length < 17) continue;
      const X = (p) => p.x * asp;
      const sw = Math.hypot(X(P[11]) - X(P[12]), P[11].y - P[12].y) || 0.2, k = 0.4 / Math.max(sw, 0.02);
      const mx = (X(P[11]) + X(P[12])) / 2, my = (P[11].y + P[12].y) / 2, mz = ((P[11].z || 0) + (P[12].z || 0)) / 2;
      const world = (p) => new V3((X(p) - mx) * k, 0.485 - (p.y - my) * k, clamp(-((p.z || 0) - mz) * asp * k, -0.05, 0.5));
      const entry = { t: f.t - t0, R: null, L: null };
      const used = new Set();
      for (const hd of f.hands || []) {
        if (!hd.image || !hd.world || hd.image.length < 21) continue;
        const dR = Math.hypot(X(hd.image[0]) - X(P[16]), hd.image[0].y - P[16].y), dL = Math.hypot(X(hd.image[0]) - X(P[15]), hd.image[0].y - P[15].y);
        const s = dR <= dL ? 'R' : 'L';
        if (used.has(s)) continue;
        used.add(s);
        const wi = s === 'R' ? 16 : 15, ei = s === 'R' ? 14 : 13, sg = s === 'R' ? 1 : -1;
        const w = hd.world.map((p) => new V3(p.x, -p.y, -p.z));
        const sub = (a, b) => w[a].clone().sub(w[b]);
        const Y = sub(9, 0).normalize();
        let Xa = (s === 'R' ? sub(5, 17) : sub(17, 5)); Xa.addScaledVector(Y, -Xa.dot(Y)).normalize();
        const Z = new V3().crossVectors(Xa, Y).normalize();
        const quat = new Q4().setFromRotationMatrix(new M4().makeBasis(Xa, Y, Z));
        const ang = (u, v) => Math.acos(clamp(u.clone().normalize().dot(v.clone().normalize()), -1, 1));
        const shape = new Float32Array(20), bases = [1, 5, 9, 13, 17];
        bases.forEach((b, fi) => {
          const b0 = sub(b, 0), b1 = sub(b + 1, b), b2 = sub(b + 2, b + 1), b3 = sub(b + 3, b + 2);
          const mx2 = fi === 0 ? MAXT : MAXF;
          [ang(b0, b1), ang(b1, b2), ang(b2, b3)].forEach((a, j) => { shape[fi * 3 + j] = clamp(a / mx2[j], 0, 1); });
          if (fi === 0) shape[15] = clamp(ang(b1, Y) / D2R, 0, 70);
          else {
            const T = Xa.clone().multiplyScalar(s === 'R' ? 1 : -1), lat = Math.atan2(b1.dot(T), b1.dot(Y)) / D2R;
            shape[15 + fi] = clamp(lat * (fi <= 2 ? 1 : -1), -25, 35);
          }
        });
        const sh = SHOULDER[s];
        const elbow = world(P[ei]).sub(sh); if (elbow.lengthSq() < 1e-4) elbow.copy(DEFAULT_ELBOW[s]);
        let st = { wrist: world(P[wi]), quat, shape, elbow: elbow.normalize(), ref: 'wrist' };
        if (sg && prev[s]) st = (() => { const o = sm(prev[s], st, 0.6); return o; })();
        prev[s] = cloneState(st); entry[s] = st;
      }
      frames.push(entry);
    }
    const dur = frames.length ? frames[frames.length - 1].t + 400 : 0;
    const restS = (s, ctx) => this._resolve(this._compile('rest', s), ctx);
    return {
      dur,
      hand: (s, t, ctx) => {
        let i = 0;
        while (i < frames.length - 2 && t >= frames[i + 1].t) i++;
        const A = frames[i], B = frames[Math.min(i + 1, frames.length - 1)];
        if (!A || !A[s] || !B[s]) return restS(s, ctx);
        return blend(A[s], B[s], B.t > A.t ? clamp((t - A.t) / (B.t - A.t), 0, 1) : 1);
      },
      contacts: () => [],
    };
  }

  // ---- per-frame solve
  _solve(s, st, ctx) {
    const rig = this.rigs[s], arm = this.arms[s], sh = SHOULDER[s];
    poseHand(rig, st.shape);
    rig.root.quaternion.copy(st.quat);
    const w = st.wrist.clone();
    w.set(clamp(w.x, -0.55, 0.55), Math.min(w.y, 1.0), Math.min(w.z, 0.62));
    rig.root.position.copy(w);
    // keep hand, fingertips and wrist outside head/torso/neck
    const probes = [['wrist', 0.024], ['palm', 0.004], ['back', 0.004], ['knuckle', 0.006], ['tips', 0.004], ['thumb', 0.004], ['index', 0.004], ['middle', 0.004]];
    const p = new V3(), q = new V3(), push = new V3(); let best = 0;
    for (const [n, m] of probes) {
      refPos(rig, n, p); q.copy(p); pushOut(q, m);
      const d = q.distanceToSquared(p);
      if (d > best) { best = d; push.copy(q).sub(p); }
    }
    if (best > 0) { w.add(push); rig.root.position.copy(w); }
    const out = { wrist: new V3(), elbow: new V3() };
    ik(sh, w, st.elbow, out);
    rig.root.position.copy(out.wrist);
    rig.root.updateMatrixWorld(true);
    // limb meshes
    const place = (m, a, b) => { const d = b.clone().sub(a), len = d.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.divideScalar(len || 1)); m.scale.set(1, len, 1); };
    const cut = sh.clone().lerp(out.elbow, 0.86); place(arm.upper, sh, cut); place(arm.mid, cut, out.elbow); place(arm.fore, out.elbow, out.wrist);
    arm.elbow.position.copy(out.elbow); arm.wristB.position.copy(out.wrist);
    const palmP = refPos(rig, 'palm', new V3());
    ctx[s] = { elbow: out.elbow, wrist: out.wrist, palmP, palmN: new V3(0, 0, 1).applyQuaternion(st.quat), tip: refPos(rig, 'index', new V3()) };
    ctx[s + 'ref'] = refPos(rig, st.ref === 'wrist' ? 'palm' : st.ref, new V3());
  }

  _compute(tl, t) {
    const ctx = {};
    if (!this.restL) { this.restL = { elbow: new V3(0.26, 0.22, -0.02), wrist: new V3(0.24, -0.03, 0.03), palmP: new V3(0.24, -0.08, 0.03), palmN: new V3(-1, 0, 0), tip: new V3(0.24, -0.25, 0.03) }; }
    for (const s of ['L', 'R']) {
      let st = tl.hand(s, Math.max(t, 0), ctx);
      if (t < 0 && this.snap) st = blend(this.snap[s], st, smooth(clamp((t + this.trans) / this.trans, 0, 1)));
      this.cur[s] = st;
      this._solve(s, st, ctx);
    }
    this.ctx = ctx;
    // contact rings
    const cs = t < 0 ? [] : tl.contacts(t);
    this.rings.forEach((r, i) => {
      const c = cs[i];
      if (!c || c.a < 0.02) { r.visible = false; return; }
      const a = this._anchor(c.name, ctx);
      r.visible = true;
      r.position.copy(a.p).addScaledVector(a.n, 0.006);
      r.quaternion.setFromUnitVectors(new V3(0, 0, 1), a.n);
      r.material.opacity = 0.9 * c.a;
      r.scale.setScalar(this.reduced ? 1 : 1 + 0.07 * Math.sin(this.animTime * 7));
    });
    // fading trail of the moving hand
    for (const s of ['R', 'L']) {
      const T = this.trail[s];
      if (this.reduced) { T.line.visible = false; continue; }
      const pos = ctx[s + 'ref'];
      const last = T.pts[T.pts.length - 1];
      if (last && last.p.distanceTo(pos) > 0.15) T.pts.length = 0;
      T.pts.push({ p: pos.clone(), t: this.animTime });
      while (T.pts.length > T.N || (T.pts.length && this.animTime - T.pts[0].t > 0.7)) T.pts.shift();
      const P = T.line.geometry.attributes.position, C = T.line.geometry.attributes.color;
      T.pts.forEach((q, i) => {
        P.setXYZ(i, q.p.x, q.p.y, q.p.z);
        const a = clamp(1 - (this.animTime - q.t) / 0.7, 0, 1);
        C.setXYZW(i, 1, 0.75, 0.35, a * a * 0.85);
      });
      T.line.geometry.setDrawRange(0, T.pts.length);
      P.needsUpdate = C.needsUpdate = true;
      T.line.visible = T.pts.length > 1;
    }
  }

  // ---- playback
  _items(ids) {
    return ids.map((id) => (typeof id === 'string' ? getTslSignById(id) : id)).filter(Boolean);
  }
  _tlFor(item) {
    if (item.clip) return this._clipTimeline(item.clip);
    const clip = clipRegistry.get(item.sign.id);
    if (clip) return this._clipTimeline(clip);
    return this._signTimeline(SIGNS[item.sign.id]);
  }
  _begin(tl, trans) {
    this.mode = 'live';
    this.snap = { R: cloneState(this.cur.R), L: cloneState(this.cur.L) };
    this.tl = tl; this.trans = trans; this.t = -trans;
    if (tl === this.restTl) this.zt = 1;
  }
  _startItem() {
    const it = this.items[this.idx];
    this.currentSign = it.sign || null;
    this.zt = WIDE.has(this.currentSign && this.currentSign.id) ? 1.3 : 1;
    this.done = false;
    this._begin(this._tlFor(it), TRANS);
    if (this.onStep) this.onStep(it.sign, this.idx, this.items.length);
  }
  _play(items, onStep, onDone) {
    if (!this.ok || !items.length) return;
    this._last = { items, onStep, onDone };
    this.items = items; this.idx = 0; this.onStep = onStep; this.onDone = onDone;
    this._startItem();
  }
  playSign(id, onDone) {
    const sign = typeof id === 'string' ? getTslSignById(id) : id;
    if (!sign) return;
    if (!SIGNS[sign.id] && !clipRegistry.has(sign.id)) { if (onDone) onDone(); return; }
    this._play([{ sign }], null, onDone);
  }
  playSequence(ids, onStep, onDone) {
    const items = this._items(ids).filter((sign) => SIGNS[sign.id] || clipRegistry.has(sign.id)).map((sign) => ({ sign }));
    if (!items.length) { if (onDone) onDone(); return; }
    this._play(items, onStep, onDone);
  }
  playClip(clip, onDone) {
    this._play([{ sign: getTslSignById(clip.sign) || { id: clip.sign }, clip }], null, onDone);
  }
  replay() { if (this._last) this._play(this._last.items, this._last.onStep, this._last.onDone); }
  setClips(obj) { setClips(obj); }
  stop() {
    if (!this.ok) return;
    this.items = []; this.done = true; this.currentSign = null; this.onStep = this.onDone = null;
    this._begin(this.restTl, REST_TRANS);
  }

  // Freeze on a moment of a sign (ms into the sign) for screenshots / inspection.
  seek(id, ms = 0) {
    const sign = typeof id === 'string' ? getTslSignById(id) || { id } : id;
    const tl = typeof id === 'object' && id.keys ? this._signTimeline(id.keys) : this._tlFor({ sign });
    this.mode = 'frozen'; this.tl = tl; this.items = []; this.done = true; this.snap = null;
    for (const s of ['R', 'L']) this.trail[s].pts.length = 0;
    this.currentSign = sign; this.zt = WIDE.has(sign.id) ? 1.3 : 1;
    for (let t = Math.max(0, ms - 600); ; t += 30) {
      this.animTime = Math.min(t, ms) / 1000;
      this._compute(tl, Math.min(t, ms));
      if (t >= ms) break;
    }
    this.t = ms;
    this._cam(true);
    this.gl.render(this.scene, this.camera);
  }
  // Dev helper: show one hand shape in front of the body.
  showShape(name, palm = 'fwd', fing = 'up') {
    this.seek({ keys: [{ t: 0, R: { at: 'highR', shape: name, palm, fing, off: [0.08, -0.55, 0.1] } }] }, 0);
  }

  _loop(now) {
    requestAnimationFrame((n) => this._loop(n));
    if (document.hidden) { this._prev = 0; return; }
    const dt = this._prev ? Math.min(now - this._prev, 50) : 16;
    this._prev = now;
    if (this.mode === 'live') {
      this.animTime += dt / 1000;
      this.t += dt * this.speed;
      const tl = this.tl;
      if (this.items.length && !this.done && this.t >= tl.dur) {
        this.idx++;
        if (this.idx < this.items.length) this._startItem();
        else {
          this.done = true; this.restAt = this.t + END_PAUSE * this.speed; this.currentSign = null;
          const cb = this.onDone; this.onDone = null; this.items = [];
          if (cb) cb();
        }
      } else if (this.done && tl !== this.restTl && this.t >= this.restAt) this._begin(this.restTl, REST_TRANS);
      this._compute(this.tl, this.t);
    }
    this._cam(false);
    this.gl.render(this.scene, this.camera);
  }
}
