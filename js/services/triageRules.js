// Urgency from the sign ids the patient reported. Pure. No diagnosis, no drugs, no tests.
import { getTslSignById } from '../data/tslMedicalVocabulary.js';

const RED = ['chest_pain', 'breathlessness', 'emergency_sos', 'bleeding'];
const AMBER = ['fever', 'headache', 'stomach_pain', 'vomiting', 'dizziness', 'throat_pain', 'fracture', 'allergy', 'severe_pain', 'eye_ear_pain'];

const LEVELS = {
  RED: { when: 'see now', whenTa: 'உடனே பார்க்கவும்' },
  AMBER: { when: 'see soon', whenTa: 'விரைவில் பார்க்கவும்' },
  GREEN: { when: 'routine', whenTa: 'வழக்கமான பார்வை' }
};

const name = id => {
  const s = getTslSignById(id);
  return { en: s ? s.englishName : id, ta: s ? s.tamilName : id };
};

export function triage(signIds) {
  const ids = Array.isArray(signIds) ? signIds : [];
  const red = ids.find(id => RED.includes(id));
  const amber = ids.find(id => AMBER.includes(id));
  const level = red ? 'RED' : amber ? 'AMBER' : 'GREEN';
  const trigger = red || amber;
  const { when, whenTa } = LEVELS[level];
  if (!trigger) {
    return { level, reasonEn: `No urgent sign reported: ${when}.`, reasonTa: `அவசர அறிகுறி எதுவும் தெரிவிக்கப்படவில்லை: ${whenTa}.` };
  }
  const n = name(trigger);
  return { level, reasonEn: `Reported sign: ${n.en}: ${when}.`, reasonTa: `தெரிவிக்கப்பட்ட சைகை: ${n.ta}: ${whenTa}.` };
}
