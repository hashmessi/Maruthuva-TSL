// Dataset recorder: landmarks only, never video. Clips persist in IndexedDB until downloaded.
import { TslVisionEngine } from '../js/services/tslVisionEngine.js';
import { bodyVisible } from '../js/services/signFeatures.js';

const SIGNS = {
  chest_pain: 'நெஞ்சு வலி', breathlessness: 'மூச்சுத் திணறல்', fever: 'காய்ச்சல்', headache: 'தலைவலி',
  stomach_pain: 'வயிற்று வலி', vomiting: 'வாந்தி', dizziness: 'தலைச்சுற்றல்', emergency_sos: 'அவசர உதவி', neutral: 'ஓய்வு / நடுநிலை'
};
const PROMPTS = [
  ['rest hands', 'கைகளை ஓய்வாக வையுங்கள்'], ['scratch head', 'தலையைச் சொறியுங்கள்'], ['adjust hair', 'முடியைச் சரிசெய்யுங்கள்'],
  ['touch face', 'முகத்தைத் தொடுங்கள்'], ['fold arms', 'கைகளை மடியுங்கள்'], ['reach forward', 'முன்னே நீட்டுங்கள்'],
  ['drink', 'தண்ணீர் குடிப்பது போல் செய்யுங்கள்']
];
const CAPTURE_MS = 2000, PAUSE_MS = 1500, MIN_BODY = 0.8, MIN_HANDS = 0.6, MIN_FRAMES = 20;
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r4 = (v) => Math.round(v * 1e4) / 1e4;

// --- IndexedDB (key = autoincrement id, value = clip) ---
const db = await new Promise((res, rej) => {
  const q = indexedDB.open('tsl-clips', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('clips', { autoIncrement: true });
  q.onsuccess = () => res(q.result);
  q.onerror = () => rej(q.error);
});
const tx = (mode, fn) => new Promise((res, rej) => {
  const t = db.transaction('clips', mode);
  const out = fn(t.objectStore('clips'));
  t.oncomplete = () => res(out.result);
  t.onerror = () => rej(t.error);
});
let rows = await new Promise((res) => {
  const out = [];
  db.transaction('clips').objectStore('clips').openCursor().onsuccess = (e) => {
    const c = e.target.result;
    if (c) { out.push({ key: c.key, clip: c.value }); c.continue(); } else res(out);
  };
});

// --- UI ---
for (const [id, ta] of Object.entries(SIGNS)) $('sign').add(new Option(`${id.replace('_', ' ')} / ${ta}`, id));
const signer = () => $('signer').value.trim();
function render() {
  const mine = rows.filter((r) => r.clip.signer === signer());
  $('grid').innerHTML = '<tr><th>Sign / சைகை</th><th>Clips</th></tr>' + Object.keys(SIGNS).map((id) =>
    `<tr class="${$('sign').value === id ? 'sel' : ''}"><td>${id} / ${SIGNS[id]}</td><td class="n">${mine.filter((r) => r.clip.sign === id).length}</td></tr>`).join('');
}
const say = (m) => { $('msg').textContent = m; };
const big = (m, small) => { $('overlay').textContent = m; $('overlay').classList.toggle('small', !!small); };
$('sign').onchange = $('signer').oninput = render;
render();
window.onbeforeunload = (e) => { if (rows.length) { e.preventDefault(); e.returnValue = ''; } };

// --- engine ---
const video = $('video'), engine = new TslVisionEngine(video, $('canvas'));
let capture = null; // {t0, frames}
engine.onLandmarks((ev) => {
  if (!capture) return;
  const aspect = video.videoWidth / video.videoHeight;
  capture.aspect = aspect;
  capture.frames.push({
    vis: bodyVisible(ev.pose, aspect),
    t: Math.round(ev.t - capture.t0),
    hands: ev.hands.map((h) => ({
      side: h.side,
      image: h.image.map((p) => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z) })),
      world: h.world.map((p) => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z) }))
    })),
    pose: ev.pose ? ev.pose.map((p) => ({ x: r4(p.x), y: r4(p.y), visibility: r4(p.visibility ?? 1) })) : null
  });
});
engine.onError((e) => say('Camera/model error: ' + (e?.message ?? e)));

$('cam').onclick = async () => {
  try { await engine.startCamera(); $('rec').disabled = false; say('Camera ready. Stand so head, shoulders and hips are visible.'); } catch { /* reported via onError */ }
};

let running = false;
async function recordLoop() {
  const sign = $('sign').value, n = Number($('count').value) || 15;
  if (!/^[A-Za-z0-9_-]{1,8}$/.test(signer())) { say('Enter a signer code like S1 (letters/digits only).'); return; }
  running = true; $('rec').disabled = true; $('stop').disabled = false;
  let done = 0, pi = 0;
  while (running && done < n) {
    const prompt = sign === 'neutral' ? PROMPTS[pi++ % PROMPTS.length] : null;
    $('prompt').textContent = prompt ? `Do: ${prompt[0]} / ${prompt[1]}` : '';
    for (const c of [3, 2, 1]) { if (!running) break; big(String(c)); await sleep(1000); }
    if (!running) break;
    big('REC', true);
    capture = { t0: performance.now(), frames: [], aspect: 4 / 3 };
    await sleep(CAPTURE_MS);
    const cap = capture; capture = null;
    big('');
    const fs = cap.frames;
    const body = fs.filter((f) => f.vis).length / (fs.length || 1);
    const hands = fs.filter((f) => f.hands.length).length / (fs.length || 1);
    let why = null;
    if (fs.length < MIN_FRAMES) why = `only ${fs.length} frames captured (slow device?)`;
    else if (body < MIN_BODY) why = `body visible in only ${Math.round(body * 100)}% of frames (need 80%)`;
    else if (sign !== 'neutral' && hands < MIN_HANDS) why = `hands visible in only ${Math.round(hands * 100)}% of frames (need 60%)`;
    if (why) say('Rejected: ' + why + '. Try again.');
    else {
      const clip = { version: 1, sign, signer: signer(), aspect: r4(cap.aspect),
        frames: fs.map(({ vis, ...f }) => f) };
      const key = await tx('readwrite', (s) => s.add(clip));
      rows.push({ key, clip }); done++;
      say(`Saved ${done}/${n}.`); render();
    }
    if (running) await sleep(PAUSE_MS);
  }
  running = false; capture = null; big(''); $('prompt').textContent = '';
  $('rec').disabled = false; $('stop').disabled = true;
}
$('rec').onclick = recordLoop;
$('stop').onclick = () => { running = false; say('Stopped.'); };
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || /INPUT|SELECT/.test(e.target.tagName)) return;
  e.preventDefault();
  if (running) $('stop').click(); else if (!$('rec').disabled) $('rec').click();
});

$('undo').onclick = async () => {
  const i = rows.findLastIndex((r) => r.clip.signer === signer());
  if (i < 0) return say('Nothing to undo.');
  const [{ key, clip }] = rows.splice(i, 1);
  await tx('readwrite', (s) => s.delete(key));
  say(`Removed last clip (${clip.sign}).`); render();
};
$('dl').onclick = () => {
  const clips = rows.filter((r) => r.clip.signer === signer()).map((r) => r.clip);
  if (!clips.length) return say('No clips for this signer.');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([JSON.stringify({ clips })], { type: 'application/json' })),
    download: `clips_${signer()}.json`
  });
  a.click(); URL.revokeObjectURL(a.href);
};
