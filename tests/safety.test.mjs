import test from 'node:test';
import assert from 'node:assert/strict';
import { planSigns, ANIMATED_SIGNS } from '../js/services/signPlanner.js';
import { triage } from '../js/services/triageRules.js';
import { checkPrescription } from '../js/services/drugSafety.js';
import { getPatientSentence } from '../js/data/patientSentences.js';
import { TSL_MEDICAL_LEXICON } from '../js/data/tslMedicalVocabulary.js';
import { DOCTOR_PRESETS, PRESCRIPTION_MEDICINES } from '../js/data/doctorPresets.js';

globalThis.localStorage = { getItem: () => null };
globalThis.fetch = async () => { throw new Error('offline'); };
const { IndicTrans2Service } = await import('../js/services/indicTrans2Service.js');

const signs = t => planSigns(t).signs;
const missing = t => { const r = planSigns(t); assert.equal(r.missing, true, t); assert.deepEqual(r.signs, [], t); };

test('planner: expected signs', () => {
  assert.deepEqual(signs('Are you allergic to penicillin?'), ['allergy']);
  assert.deepEqual(signs('How many days have you had this?'), ['how_many_days']);
  assert.deepEqual(signs('Where is the pain?'), ['where_is_pain']);
  assert.deepEqual(signs('Take this tablet after food'), ['medicine_tablet', 'after_food']);
  assert.deepEqual(signs('உங்களுக்கு காய்ச்சல் இருக்கிறதா?'), ['fever']);
  assert.deepEqual(signs('Do you have fever and cough?'), ['fever', 'cough']);
});

test('planner: unknown or unanimated -> missing, no fallback sign', () => {
  for (const t of ['Do you have diabetes?', 'Do you smoke?', 'Please sit down', 'Have you had surgery this year?',
    'Do you have any heart disease?', 'Do you have a cold?', 'Do you smoke after food?', 'Do you have back pain and fever?', '', 'asdf']) missing(t);
});

test('planner: whole-word matching', () => {
  for (const t of ['Is your heart fine?', 'this year', 'Can you hear me?', 'the arrest', 'Let me listen to your chest']) missing(t);
  assert.deepEqual(signs('Do you have ear pain?'), ['eye_ear_pain']);
  assert.deepEqual(signs('Take complete rest'), ['rest_and_water']);
});

test('planner: Tamil stems at word start only', () => {
  assert.deepEqual(signs('காய்ச்சலா'), ['fever']);
  missing('உடல் அதிகாய்ச்சல்');
});

test('planner: negation', () => {
  for (const t of ['You do not have a fever', "Don't take this tablet", 'without food', 'காய்ச்சல் இல்லை', 'மாத்திரை வேண்டாம்', 'சாப்பிடாதீர்கள் மாத்திரை']) {
    assert.deepEqual(planSigns(t), { signs: [], missing: true, negated: true }, t);
  }
});

test('ANIMATED_SIGNS excludes unanimated ids and includes the new ones', () => {
  for (const id of ['diabetes', 'blood_pressure', 'severe_pain']) assert.equal(ANIMATED_SIGNS.has(id), false);
  for (const id of ['how_many_days', 'bleeding', 'show_prescription', 'fever']) assert.equal(ANIMATED_SIGNS.has(id), true);
});

test('vocabulary: no unsourced claims, all pending review', () => {
  for (const e of TSL_MEDICAL_LEXICON) {
    assert.equal('tslVsIslNote' in e, false, e.id);
    assert.equal('schoolOrigin' in e, false, e.id);
    assert.equal(e.review, 'pending', e.id);
  }
});

test('patient sentences: neutral, symptoms covered', () => {
  for (const e of TSL_MEDICAL_LEXICON.filter(x => ['symptom', 'emergency', 'severity'].includes(x.category))) {
    const s = getPatientSentence(e.id);
    assert.ok(s && s.ta && s.en, e.id);
    if (e.id !== 'severe_pain') assert.doesNotMatch(s.en + s.ta, /severe|persistent|heavy|unbearable|கடுமை|தாங்க/i, e.id);
  }
  assert.equal(getPatientSentence('after_food').en.length > 0, true);
  assert.equal(getPatientSentence('nope'), null);
});

test('triage', () => {
  for (const id of ['chest_pain', 'breathlessness', 'emergency_sos', 'bleeding']) assert.equal(triage([id]).level, 'RED');
  for (const id of ['fever', 'headache', 'stomach_pain', 'vomiting', 'dizziness', 'throat_pain', 'fracture', 'allergy', 'severe_pain', 'eye_ear_pain']) assert.equal(triage([id]).level, 'AMBER');
  assert.equal(triage(['cough']).level, 'GREEN');
  assert.equal(triage([]).level, 'GREEN');
  assert.equal(triage(['fever', 'chest_pain']).level, 'RED');
  assert.match(triage(['fever']).reasonEn, /see soon/);
});

test('drugSafety: conflicts', () => {
  assert.equal(checkPrescription(['Aspirin', 'Ibuprofen']).status, 'conflict');
  assert.equal(checkPrescription(['Sildenafil', 'Sorbitrate (isosorbide dinitrate)']).status, 'conflict');
  assert.equal(checkPrescription(['Viagra 50mg tab', 'GTN']).status, 'conflict');
  assert.equal(checkPrescription(['Paracetamol 650mg', 'Dolo 650mg']).status, 'conflict');
  assert.equal(checkPrescription(['Warfarin', 'Ecosprin 75']).status, 'conflict');
  assert.equal(checkPrescription(['Warfarin', 'Brufen 400mg']).status, 'conflict');
  assert.equal(checkPrescription(['Disprin', 'Voveran']).status, 'conflict');
});

test('drugSafety: clear / not_checked', () => {
  assert.equal(checkPrescription(['Tramadol', 'Paracetamol']).status, 'clear');
  assert.equal(checkPrescription(['Pantoprazole 40mg', 'Cetirizine 10mg']).status, 'clear');
  assert.equal(checkPrescription(['Paracetamol']).status, 'clear');
  assert.equal(checkPrescription([]).status, 'clear');
  const r = checkPrescription(['Paracetamol', 'Zorbex 5mg']);
  assert.equal(r.status, 'not_checked');
  assert.deepEqual(r.unknown, ['Zorbex 5mg']);
  assert.equal(checkPrescription(['Zorbex']).status, 'not_checked');
  assert.equal(checkPrescription(['Aspirin', 'Ibuprofen', 'Zorbex']).status, 'conflict');
  for (const m of PRESCRIPTION_MEDICINES) {
    const r = checkPrescription([m.name]);
    assert.equal(r.status, m.id === 'cough_syrup' ? 'not_checked' : 'clear', m.id);
  }
});

test('presets: chains animated, 4 quick', () => {
  const items = DOCTOR_PRESETS.flatMap(c => c.items);
  for (const p of items) for (const id of p.tslChain) assert.ok(ANIMATED_SIGNS.has(id), `${p.id}:${id}`);
  assert.equal(items.filter(p => p.quick === true).length, 4);
  for (const p of items) for (const id of p.tslChain) assert.ok(planSigns(p.textEn).signs.includes(id) || planSigns(p.textTa).signs.includes(id), `${p.id}:${id} not in sentence`);
});

test('indicTrans2: exact ok, failure never echoes', async () => {
  const s = new IndicTrans2Service();
  assert.deepEqual(await s.translateEnToTa('Do you have fever?'), { translatedText: 'உங்களுக்கு காய்ச்சல் இருக்கிறதா?', ok: true });
  assert.deepEqual(await s.translateEnToTa('Do you have severe chest pain?'), { translatedText: '', ok: false });
  assert.deepEqual(await s.translateTaToEn('எனக்கு நெஞ்சு வலி இருக்கிறது.'), { translatedText: 'I have chest pain.', ok: true });
  assert.deepEqual(await s.translateTaToEn('எனக்கு கடுமையான நெஞ்சு வலி இருக்கிறது'), { translatedText: '', ok: false });
  assert.deepEqual(await s.translateEnToTa(''), { translatedText: '', ok: false });
  assert.equal(s.detectScript('காய்ச்சல்'), 'Tamil');
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ translatedText: 'same text' }) });
  assert.deepEqual(await s.translateEnToTa('same text'), { translatedText: '', ok: false });
});
