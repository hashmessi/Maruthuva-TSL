// Camera + MediaPipe (vendored, no CDN) + overlay. Recognition lives in signRules.js, timing in signTrigger.js.
import { getTslSignById } from '../data/tslMedicalVocabulary.js';
import { classify as rulesClassify, markers, palmCentre } from './signRules.js';
import { createSignTrigger } from './signTrigger.js';

const VENDOR = '/vendor/mediapipe/';
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

export class TslVisionEngine {
  constructor(videoElement, canvasElement) {
    this.video = videoElement;
    this.canvas = canvasElement;
    this.ctx = canvasElement ? canvasElement.getContext('2d') : null;
    this.callbacks = { onSignDetected: null, onFrameStats: null, onError: null, onLandmarks: null };
    this.classifier = rulesClassify;
    this.customClassifier = false;
    this.trigger = createSignTrigger();
    this.stream = null;
    this.running = false;
    this.rafId = null;
    this.initPromise = null;
    this._resetFrameState();
  }

  _resetFrameState() {
    this.lastVideoTime = -1;
    this.frame = 0;
    this.lastTs = 0;
    this.pose = null;
    this.poseWorld = null;
    this.trigger = createSignTrigger();
  }

  // Replace the rules with fn({hands, pose, aspect}) -> {signId|null, candidates}. Events then report engine 'model'.
  setClassifier(fn) {
    this.classifier = fn || rulesClassify;
    this.customClassifier = !!fn;
    this.trigger = createSignTrigger();
  }

  initialize() {
    this.initPromise ??= this._load().catch((err) => {
      this.initPromise = null;
      this._report(err);
      throw err;
    });
    return this.initPromise;
  }

  async _load() {
    // Dynamic import keeps Node tests (which only import the pure modules) independent of the bundle.
    const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import(`${VENDOR}vision_bundle.js`);
    const fileset = await FilesetResolver.forVisionTasks(`${VENDOR}wasm`);
    const create = async (Landmarker, model, extra) => {
      const opts = (delegate) => ({ baseOptions: { modelAssetPath: VENDOR + model, delegate }, runningMode: 'VIDEO', ...extra });
      try {
        return await Landmarker.createFromOptions(fileset, opts('GPU'));
      } catch (gpuErr) {
        console.warn(`[TslVisionEngine] GPU delegate failed for ${model}, using CPU:`, gpuErr);
        return Landmarker.createFromOptions(fileset, opts('CPU'));
      }
    };
    this.handLandmarker = await create(HandLandmarker, 'hand_landmarker.task', { numHands: 2 });
    this.poseLandmarker = await create(PoseLandmarker, 'pose_landmarker_lite.task', { numPoses: 1 });
  }

  async startCamera() {
    if (this.running) return;
    await this.initialize();
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false
        });
      } catch (e) {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      this.stream = stream;
      this.video.srcObject = stream;
      this.video.muted = true;
      this.video.playsInline = true;
      await this.video.play();
    } catch (err) {
      this.stopCamera();
      this._report(err);
      throw err;
    }
    this.running = true;
    document.getElementById('cameraGuideOverlay')?.classList.add('guide-hidden');
    this.rafId = requestAnimationFrame(this._tick);
  }

  stopCamera() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    document.getElementById('cameraGuideOverlay')?.classList.remove('guide-hidden');
    this._resetFrameState();
  }

  _tick = () => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._tick);
    const v = this.video;
    if (v.readyState < 2 || v.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = v.currentTime;
    try {
      this._process(v);
    } catch (err) {
      this.stopCamera();
      this._report(err);
    }
  };

  // MediaPipe timestamps must strictly increase across calls on one landmarker.
  _ts() {
    this.lastTs = Math.max(performance.now(), this.lastTs + 1);
    return this.lastTs;
  }

  _process(v) {
    const w = v.videoWidth, h = v.videoHeight;
    if (!w || !h) return;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const aspect = w / h;

    const hr = this.handLandmarker.detectForVideo(v, this._ts());
    if (++this.frame % 2 === 1) {
      const pr = this.poseLandmarker.detectForVideo(v, this._ts());
      this.pose = pr.landmarks[0] ?? null;
      this.poseWorld = pr.worldLandmarks[0] ?? null;
    }

    const hands = hr.landmarks.map((image, i) => ({
      // On raw (unmirrored) video this label is the person's true side; checked against pose wrists 15/16.
      side: hr.handedness[i]?.[0]?.categoryName ?? 'Right',
      image,
      world: hr.worldLandmarks[i]
    }));
    const t = performance.now();
    this.callbacks.onLandmarks?.({ t, hands, pose: this.pose, poseWorld: this.poseWorld });

    const res = hands.length ? this.classifier({ hands, pose: this.pose, aspect }) : { signId: null, candidates: [] };
    const r = this.trigger.update(res.signId, t);
    const bodyTracked = markers(this.pose, aspect).length > 0;

    if (r.fired) {
      const sign = getTslSignById(r.signId);
      if (sign) {
        this.callbacks.onSignDetected?.({
          sign, simulated: false, engine: this.customClassifier ? 'model' : 'rules', candidates: res.candidates
        });
      }
    }
    this.callbacks.onFrameStats?.({
      state: !hands.length && r.state === 'neutral' ? 'no_hand' : r.state,
      signId: r.state === 'neutral' ? null : r.signId,
      holdProgress: r.state === 'holding' ? r.progress : r.state === 'waiting_release' ? 1 : 0,
      numHands: hands.length,
      bodyTracked
    });
    this._draw(hands, bodyTracked ? markers(this.pose, aspect) : [], r.state === 'holding' ? r.progress : 0);
  }

  // No text on the canvas: it is mirrored by CSS.
  _draw(hands, targets, progress) {
    const { ctx, canvas: { width: w, height: h } } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.strokeStyle = 'rgba(99,102,241,0.85)';
    ctx.fillStyle = '#38bdf8';
    ctx.lineWidth = 2;
    for (const { image: lm } of hands) {
      ctx.beginPath();
      for (const [a, b] of BONES) { ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); }
      ctx.stroke();
      for (const p of lm) { ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 3, 0, 2 * Math.PI); ctx.fill(); }
    }
    ctx.strokeStyle = 'rgba(251,191,36,0.8)';
    ctx.lineWidth = 1.5;
    for (const p of targets) { ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 5, 0, 2 * Math.PI); ctx.stroke(); }
    if (progress > 0 && hands.length) {
      const cs = hands.map((x) => palmCentre(x.image));
      const cx = (cs.reduce((s, c) => s + c.x, 0) / cs.length) * w;
      const cy = (cs.reduce((s, c) => s + c.y, 0) / cs.length) * h;
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 30, -Math.PI / 2, -Math.PI / 2 + progress * 2 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  _report(err) {
    console.error('[TslVisionEngine]', err);
    this.callbacks.onError?.(err);
  }

  simulateSignDetection(signId) {
    const sign = getTslSignById(signId);
    if (!sign) return;
    this.callbacks.onSignDetected?.({ sign, simulated: true, engine: 'simulated', candidates: [] });
  }

  onSignDetected(cb) { this.callbacks.onSignDetected = cb; }
  onFrameStats(cb) { this.callbacks.onFrameStats = cb; }
  onError(cb) { this.callbacks.onError = cb; }
  onLandmarks(cb) { this.callbacks.onLandmarks = cb; }
}
