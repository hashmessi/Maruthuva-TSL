// Maruthuva TSL - coordinator. Wires the vision engine, signer, voice and log to the page.
import { loadSignModel, createModelClassifier } from './services/signModel.js';
import { TslVisionEngine } from './services/tslVisionEngine.js';
import { SpeechAudioService } from './services/speechAudioService.js';
import { TslAvatarRenderer } from './services/tslAvatarRenderer.js';
import { PrescriptionService } from './services/prescriptionService.js';
import { IndicTrans2Service } from './services/indicTrans2Service.js';
import { planSigns, ANIMATED_SIGNS } from './services/signPlanner.js';
import { triage } from './services/triageRules.js';
import { getPatientSentence } from './data/patientSentences.js';
import { DOCTOR_PRESETS } from './data/doctorPresets.js';
import { TSL_MEDICAL_LEXICON, getTslSignById } from './data/tslMedicalVocabulary.js';
import { BodyPainMap } from './components/bodyPainMap.js';
import { PainScaleMatrix } from './components/painScaleMatrix.js';
import { TslLexiconViewer } from './components/tslLexiconViewer.js';
import { PrescriptionDialog } from './components/prescriptionDialog.js';
import { logEntryEl } from './components/conversationLog.js';
import { h, shortTa, shortEn } from './components/dom.js';

const DEV = new URLSearchParams(location.search).get('dev') === '1';
const TAMIL = /[஀-௿]/;
const ANIMATED = new Set(ANIMATED_SIGNS);
const TRIAGE_LABEL = { RED: ['அவசரம்', 'Urgent', 'red'], AMBER: ['விரைவில்', 'Soon', 'amber'], GREEN: ['வழக்கம்', 'Routine', 'green'] };
const CAMERA_ERRORS = {
  NotAllowedError: ['கேமரா அனுமதி மறுக்கப்பட்டது. உலாவியில் கேமராவை அனுமதித்து மீண்டும் முயலவும்.', 'Camera is blocked. Allow the camera in the browser, then retry.'],
  NotFoundError: ['கேமரா கிடைக்கவில்லை.', 'No camera found. Plug one in, then retry.'],
  NotReadableError: ['கேமரா வேறு செயலியில் பயன்பாட்டில் உள்ளது.', 'The camera is in use by another app. Close it, then retry.']
};
const STATUS_TEXT = {
  off: 'கேமரா அணைந்துள்ளது - Camera is off',
  no_hand: 'கை தெரியவில்லை - No hand',
  body: 'உடல் தெரியவில்லை, பின்னால் நகருங்கள் - Body not visible, step back',
  watching: 'கவனிக்கிறது - Watching',
  holding: 'அசையாமல் இருங்கள் - Hold still',
  release: 'கையை இறக்குங்கள் - Lower your hand'
};

const $ = (id) => document.getElementById(id);
const time = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;

class MedTslApp {
  constructor() {
    this.speech = new SpeechAudioService();
    this.translator = new IndicTrans2Service();
    this.rx = new PrescriptionService();
    this.vision = null;
    this.avatar = null;

    this.log = [];
    this.symptoms = new Set();
    this.sos = false;
    this.pending = null; // detected sign awaiting Yes/No
    this.lastDoctor = null; // what the signer last showed, for replay
    this.msgToken = 0; // newer doctor message cancels stale callbacks
    this.audioLang = 'both';
    this.autoSpeak = true;
    this.micLang = 'ta-IN';
    this.camOn = false;
    this.frameState = 'off';

    this.init();
  }

  init() {
    this.avatar = new TslAvatarRenderer($('avatarCanvas'));
    this.vision = new TslVisionEngine($('webcamVideo'), $('webcamCanvas'));
    // Use the trained model when train.py has produced one; otherwise the engine keeps its geometric rules.
    loadSignModel().then((m) => { if (m) this.vision.setClassifier(createModelClassifier(m)); }).catch((e) => console.warn('[signModel]', e));
    this.vision.onSignDetected((ev) => this.onDetected(ev));
    this.vision.onFrameStats((s) => this.onFrameStats(s));
    this.vision.onError((err) => this.showCameraError(err));
    this.painMap = new BodyPainMap($('bodyMapContainer'), () => this.updatePainBtn());
    this.painScale = new PainScaleMatrix($('painScaleContainer'), () => this.updatePainBtn());
    this.lexicon = new TslLexiconViewer($('lexiconDialog'), (id) => this.playDictionarySign(id), ANIMATED);
    this.rxDialog = new PrescriptionDialog($('rxDialog'), this.rx, () => [...this.symptoms].map((id) => shortEn(getTslSignById(id)?.englishName || id)));
    this.buildQuestions();
    this.bindEvents();
    window.addEventListener('resize', () => this.avatar.resize());
    requestAnimationFrame(() => this.avatar.resize());
    this.renderTriage();
    if (DEV) this.initDev();
  }

  // ---------- events ----------
  bindEvents() {
    document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => this.setView(b.dataset.view)));
    document.querySelectorAll('[data-audio]').forEach((b) => b.addEventListener('click', () => this.setAudioLang(b.dataset.audio)));
    document.querySelectorAll('[data-miclang]').forEach((b) => b.addEventListener('click', () => this.setMicLang(b.dataset.miclang)));
    $('muteBtn').addEventListener('click', () => {
      const muted = this.speech.toggleMute();
      $('muteBtn').setAttribute('aria-pressed', String(muted));
      $('muteLabel').textContent = muted ? 'Muted' : 'Sound on';
    });
    $('speakerSelect').addEventListener('change', (e) => this.speech.setSpeaker?.(e.target.value));
    $('avatarSpeedSelect').addEventListener('change', (e) => this.avatar.setSpeed(parseFloat(e.target.value)));
    $('autoSpeakCheckbox').addEventListener('change', (e) => { this.autoSpeak = e.target.checked; });
    $('openLexiconBtn').addEventListener('click', () => { $('settingsMenu').hidePopover?.(); this.lexicon.show(); });
    $('openRxModalBtn').addEventListener('click', () => this.rxDialog.open());

    $('cameraBtn').addEventListener('click', () => (this.camOn ? this.stopCamera() : this.startCamera()));
    $('camRetryBtn').addEventListener('click', () => this.startCamera());
    $('yesBtn').addEventListener('click', () => this.confirmPending());
    $('noBtn').addEventListener('click', () => this.dismissPending());
    $('sosBtn').addEventListener('click', () => this.triggerSos());
    $('painSendBtn').addEventListener('click', () => this.sendPain());
    this.bindTabs();

    $('doctorForm').addEventListener('submit', (e) => { e.preventDefault(); this.sendTyped(); });
    $('doctorVoiceBtn').addEventListener('click', () => this.toggleMic());
    $('replayBtn').addEventListener('click', () => this.lastDoctor && this.showOnStage(this.lastDoctor));
    $('moreBtn').addEventListener('click', () => $('moreDialog').showModal());
    $('moreClose').addEventListener('click', () => $('moreDialog').close());
    $('clearLogBtn').addEventListener('click', () => this.newPatient());

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e) || document.querySelector('dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (k === 'y' && this.pending) this.confirmPending();
      else if (k === 'n' && this.pending) this.dismissPending();
      else if (/^[123]$/.test(k)) this.setView(['both', 'doctor', 'patient'][+k - 1]);
    });
  }

  bindTabs() {
    const tabs = [['tabSignBtn', 'tabSign'], ['tabPainBtn', 'tabPain']];
    tabs.forEach(([btn, panel]) => $(btn).addEventListener('click', () => {
      tabs.forEach(([b, p]) => {
        const on = b === btn;
        $(b).setAttribute('aria-selected', String(on));
        $(b).tabIndex = on ? 0 : -1;
        $(p).hidden = !on;
      });
    }));
  }

  setView(view) {
    $('mainAppContainer').dataset.view = view;
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    requestAnimationFrame(() => this.avatar.resize());
  }

  setAudioLang(mode) {
    this.audioLang = mode;
    this.speech.setLanguageMode(mode);
    document.querySelectorAll('[data-audio]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.audio === mode)));
  }

  setMicLang(lang) {
    this.micLang = lang;
    document.querySelectorAll('[data-miclang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.miclang === lang)));
    if (this.speech.isListening) this.stopMic();
  }

  // ---------- speech ----------
  speak(ta, en, force = false) {
    if (!this.autoSpeak && !force) return;
    const mode = this.audioLang === 'en' && !en ? 'ta' : this.audioLang === 'ta' && !ta ? 'en' : this.audioLang;
    this.speech.setLanguageMode(mode);
    this.speech.speakBilingual(ta || '', en || '');
  }

  // ---------- camera and detection ----------
  async startCamera() {
    $('camError').hidden = true;
    $('cameraBtn').disabled = true;
    try {
      await this.vision.initialize();
      await this.vision.startCamera();
      this.camOn = true;
      $('cameraBtn').replaceChildren(h('span', { lang: 'ta' }, 'நிறுத்து'), ' Stop camera');
      $('cameraBtn').classList.remove('primary');
      this.setFrameStatus('watching');
    } catch (err) {
      this.showCameraError(err);
    } finally {
      $('cameraBtn').disabled = false;
    }
  }

  stopCamera() {
    this.vision.stopCamera();
    this.camOn = false;
    $('cameraGuideOverlay').classList.remove('guide-hidden');
    $('cameraBtn').replaceChildren(h('span', { lang: 'ta' }, 'கேமரா தொடங்கு'), ' Start camera');
    $('cameraBtn').classList.add('primary');
    $('holdProgress').hidden = true;
    this.setFrameStatus('off');
  }

  showCameraError(err) {
    const known = CAMERA_ERRORS[err?.name];
    const [ta, en] = known || ['கண்காணிப்பு தொடங்கவில்லை. இணைய இணைப்பை சரிபார்த்து மீண்டும் முயலவும்.', 'Tracking could not start. The model may have failed to load or you may be offline. Check the connection, then retry.'];
    $('camErrorText').replaceChildren(h('span', { lang: 'ta' }, ta), h('br'), en);
    $('camError').hidden = false;
    this.camOn = false;
    $('cameraGuideOverlay').classList.remove('guide-hidden');
    this.setFrameStatus('off');
  }

  setFrameStatus(key) {
    if (this.frameState === key) return;
    this.frameState = key;
    $('frameStatus').textContent = STATUS_TEXT[key];
  }

  onFrameStats(s) {
    const key = !s.numHands ? 'no_hand' : s.state === 'holding' ? 'holding' : s.state === 'waiting_release' ? 'release' : !s.bodyTracked ? 'body' : 'watching';
    this.setFrameStatus(key);
    const p = $('holdProgress');
    p.hidden = key !== 'holding';
    if (!p.hidden) p.value = s.holdProgress;
    if (DEV) this.devState = `${s.state} hands=${s.numHands} body=${s.bodyTracked}`;
  }

  onDetected(ev) {
    if (!ev?.sign) return;
    this.pending = { sign: ev.sign, simulated: !!ev.simulated };
    this.renderPending();
  }

  renderPending() {
    const p = this.pending;
    $('signEmpty').hidden = !!p;
    $('signAsk').hidden = !p;
    if (!p) return;
    $('askTa').textContent = shortTa(p.sign.tamilName) + '?';
    $('askEn').textContent = shortEn(p.sign.englishName) + '?';
    $('askSim').hidden = !p.simulated;
    $('signNote').textContent = '';
  }

  dismissPending() {
    this.pending = null;
    this.renderPending();
    $('signNote').textContent = 'சரி, நீக்கப்பட்டது. Dismissed.';
  }

  confirmPending() {
    const { sign, simulated } = this.pending || {};
    if (!sign) return;
    this.pending = null;
    this.renderPending();
    const s = getPatientSentence(sign.id) || { ta: shortTa(sign.tamilName), en: shortEn(sign.englishName) };
    this.symptoms.add(sign.id);
    this.rx.addSymptom({ tamilName: shortTa(sign.tamilName), englishName: shortEn(sign.englishName) });
    this.addLog({ who: 'patient', ta: s.ta, en: s.en, simulated });
    this.renderTriage();
    this.speak(s.ta, s.en);
    $('signNote').textContent = 'பதிவில் சேர்க்கப்பட்டது. Added to the conversation.';
  }

  async triggerSos() {
    if (!(await this.confirm('அவசர உதவி அனுப்பவா? Send an emergency call for help?', 'SOS'))) return;
    this.sos = true;
    this.pending = null;
    this.renderPending();
    this.symptoms.add('emergency_sos');
    const ta = 'எனக்கு அவசர உதவி தேவை!';
    const en = 'I need emergency help now!';
    this.addLog({ who: 'patient', ta, en, urgent: true });
    this.renderTriage();
    this.speak(ta, en, true);
  }

  // ---------- point to pain ----------
  updatePainBtn() {
    $('painSendBtn').disabled = !this.painMap.selected;
  }

  sendPain() {
    const r = this.painMap.selected;
    if (!r) return;
    const lv = this.painScale.selected;
    const ta = `வலி: ${shortTa(r.nameTa)}${lv ? ` - ${lv.titleTa} (${lv.score}/10)` : ''}`;
    const en = `Pain: ${shortEn(r.nameEn)}${lv ? ` - ${lv.titleEn} (${lv.score}/10)` : ''}`;
    this.addLog({ who: 'patient', ta, en });
    this.speak(ta, en);
    this.painMap.reset();
    this.painScale.reset();
    this.updatePainBtn();
    $('painNote').textContent = 'மருத்துவருக்கு அனுப்பப்பட்டது. Sent to the doctor.';
  }

  // ---------- doctor ----------
  buildQuestions() {
    const items = DOCTOR_PRESETS.flatMap((c) => c.items);
    const quick = items.filter((i) => i.quick);
    const main = (quick.length ? quick : items).slice(0, 4);
    const btn = (p, cls, after, short) => h('button', { type: 'button', class: cls, onclick: () => { after?.(); this.sendPreset(p); } },
      h('span', { lang: 'ta' }, (short && p.quickTa) || p.textTa), h('span', { class: 'en' }, (short && p.quickEn) || p.textEn));
    $('quickQuestions').replaceChildren(...main.map((p) => btn(p, 'q', null, true)));
    $('moreList').replaceChildren(...DOCTOR_PRESETS.map((c) => h('section', null,
      h('h3', { lang: 'ta' }, c.categoryNameTa),
      ...c.items.map((p) => btn(p, 'q', () => $('moreDialog').close())))));
  }

  sendPreset(p) {
    const signs = (p.tslChain || []).filter((id) => ANIMATED.has(id));
    this.deliver({ text: p.textTa, ta: p.textTa, en: p.textEn, signs, missing: !signs.length, speakTa: p.audioTa || p.textTa, speakEn: p.audioEn || p.textEn });
  }

  async sendTyped() {
    const input = $('doctorTextInput');
    const text = input.value.trim();
    if (!text) return;
    const token = ++this.msgToken;
    $('sendDoctorTextBtn').disabled = true;
    $('stepCaption').textContent = 'மொழிபெயர்க்கிறது... Translating...';
    const isTa = TAMIL.test(text);
    let r = null;
    try { r = await (isTa ? this.translator.translateTaToEn(text) : this.translator.translateEnToTa(text)); } catch { r = null; }
    $('sendDoctorTextBtn').disabled = false;
    if (token !== this.msgToken) return; // a newer message took over
    const ok = !!(r && r.ok && r.translatedText);
    const other = ok ? r.translatedText : '';
    const plan = planSigns(text);
    input.value = '';
    this.deliver({
      text, ta: isTa ? text : other, en: isTa ? other : text,
      signs: plan.signs, missing: plan.missing || !plan.signs.length, negated: plan.negated,
      note: ok ? '' : 'மொழிபெயர்ப்பு கிடைக்கவில்லை - translation unavailable'
    });
  }

  // Show on the signer, log, then speak.
  deliver(msg) {
    this.msgToken++;
    this.lastDoctor = msg;
    $('subTa').textContent = msg.ta || '';
    $('subEn').textContent = msg.en || '';
    $('subNote').textContent = msg.note || '';
    $('replayBtn').disabled = false;
    this.showOnStage(msg);
    this.addLog({ who: 'doctor', ta: msg.ta, en: msg.en, note: msg.note });
    this.speak(msg.speakTa ?? msg.ta, msg.speakEn ?? msg.en);
  }

  showOnStage(msg) {
    const token = ++this.msgToken;
    const stage = $('stageText');
    $('stepCaption').textContent = '';
    stage.hidden = true;
    if (!msg.signs.length) {
      $('stageTextMain').textContent = msg.ta || msg.en || '';
      $('stageTextMain').lang = msg.ta ? 'ta' : 'en';
      $('stageTextNoteTa').textContent = 'சைகை இல்லை - உரை காட்டப்படுகிறது';
      $('stageTextNoteEn').textContent = 'No sign available - showing text';
      stage.hidden = false;
      return;
    }
    const names = msg.signs.map((id) => shortEn(getTslSignById(id)?.englishName || id));
    const total = names.length;
    $('stepCaption').textContent = `Signs: ${names.join(' > ')}`;
    this.avatar.playSequence(msg.signs,
      (sign, i) => { if (token === this.msgToken) $('stepCaption').textContent = `Sign ${i + 1} of ${total}: ${names[i]}`; },
      () => { if (token === this.msgToken) $('stepCaption').textContent = `Signs: ${names.join(' > ')}`; });
  }

  playDictionarySign(id) {
    const s = getTslSignById(id);
    this.showOnStage({ signs: [id] });
    $('subTa').textContent = shortTa(s?.tamilName);
    $('subEn').textContent = shortEn(s?.englishName);
    $('subNote').textContent = '';
    this.lastDoctor = { signs: [id], ta: shortTa(s?.tamilName), en: shortEn(s?.englishName) };
    $('replayBtn').disabled = false;
  }

  toggleMic() {
    if (this.speech.isListening) return this.stopMic();
    const input = $('doctorTextInput');
    const base = input.value.trim();
    let heard = '';
    const status = $('micStatus');
    const ok = this.speech.startListening(this.micLang,
      ({ final, interim }) => {
        if (final) heard = `${heard} ${final}`.trim();
        input.value = `${base} ${heard} ${final ? '' : interim}`.replace(/\s+/g, ' ').trim();
      },
      () => { $('doctorVoiceBtn').setAttribute('aria-pressed', 'false'); if (status.dataset.err !== '1') status.textContent = 'Check the text, then press Send.'; },
      (code) => {
        status.dataset.err = '1';
        status.textContent = code === 'not-allowed' || code === 'service-not-allowed'
          ? 'Microphone is blocked. Allow it in the browser, or type instead.'
          : code === 'no-speech' ? 'Nothing heard. Try again.' : code === 'stt_failed' ? 'Could not transcribe. Try again or type.' : 'Voice input is not available here. Type instead.';
      });
    if (ok) {
      status.dataset.err = '';
      status.textContent = 'Listening...';
      $('doctorVoiceBtn').setAttribute('aria-pressed', 'true');
    }
  }

  stopMic() {
    this.speech.stopListening();
    $('doctorVoiceBtn').setAttribute('aria-pressed', 'false');
    $('micStatus').textContent = '';
  }

  // ---------- log and triage ----------
  addLog(e) {
    const entry = { time: time(), ...e };
    this.log.push(entry);
    $('logEmpty').hidden = true;
    const box = $('consultationTimeline');
    box.append(logEntryEl(entry, (x) => this.speak(x.ta, x.en, true)));
    box.scrollTop = box.scrollHeight;
  }

  renderTriage() {
    const badge = $('triageBadge');
    const ids = [...this.symptoms];
    badge.hidden = !ids.length;
    if (!ids.length) return;
    const r = triage(ids);
    const level = this.sos ? 'RED' : r.level;
    const [ta, en, tone] = TRIAGE_LABEL[level];
    badge.className = `triage ${tone}`;
    $('triageLabel').textContent = `${ta} ${en}`;
    $('triageReason').textContent = this.sos ? 'SOS அழுத்தப்பட்டது - SOS pressed' : `${r.reasonTa} - ${r.reasonEn}`;
  }

  async newPatient() {
    if (!(await this.confirm('புதிய நோயாளி? பதிவு, அறிகுறிகள், மருந்துச் சீட்டு அழிக்கப்படும். New patient? This clears the conversation, symptoms and prescription.', 'Clear'))) return;
    this.log = [];
    this.symptoms.clear();
    this.sos = false;
    this.pending = null;
    this.lastDoctor = null;
    this.msgToken++;
    this.rxDialog.reset();
    this.painMap.reset();
    this.painScale.reset();
    this.renderPending();
    this.renderTriage();
    $('consultationTimeline').replaceChildren();
    $('logEmpty').hidden = false;
    ['subTa', 'subEn', 'subNote', 'stepCaption', 'signNote', 'painNote'].forEach((id) => { $(id).textContent = ''; });
    $('stageText').hidden = true;
    $('replayBtn').disabled = true;
  }

  confirm(text, okLabel) {
    const d = $('confirmDialog');
    $('confirmText').textContent = text;
    $('confirmYes').textContent = okLabel;
    return new Promise((resolve) => {
      d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true });
      d.showModal();
    });
  }

  // ---------- dev only (?dev=1) ----------
  initDev() {
    const strip = $('devStrip');
    strip.hidden = false;
    const info = h('span', { class: 'dev-info' });
    strip.replaceChildren(h('strong', null, 'Dev'),
      ...TSL_MEDICAL_LEXICON.map((s) => h('button', { type: 'button', onclick: () => this.vision.simulateSignDetection(s.id) }, `Simulated: ${shortEn(s.englishName)}`)), info);
    setInterval(() => {
      const l = this.speech.lastSpeech;
      info.textContent = `speech: ${l ? `${l.engine} ${l.ms}ms${l.cached ? ' cached' : ''}` : 'none'} | frame: ${this.devState || 'n/a'}`;
    }, 500);
    window.__medtsl_dev = { app: this, speech: this.speech, vision: this.vision, avatar: this.avatar };
  }
}

new MedTslApp();
