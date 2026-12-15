// First-person sentences spoken for the patient when a symptom sign is recognised.
// Deliberately neutral: a sign says WHAT, not how severe. Do not add "severe", "persistent", "heavy"...
// (severe_pain is the one sign whose meaning is severity).
import { getTslSignById } from './tslMedicalVocabulary.js';

const SENTENCES = {
  chest_pain: { ta: 'எனக்கு நெஞ்சு வலி இருக்கிறது.', en: 'I have chest pain.' },
  breathlessness: { ta: 'எனக்கு மூச்சுத்திணறல் இருக்கிறது.', en: 'I have difficulty breathing.' },
  fever: { ta: 'எனக்கு காய்ச்சல் இருக்கிறது.', en: 'I have a fever.' },
  headache: { ta: 'எனக்கு தலைவலி இருக்கிறது.', en: 'I have a headache.' },
  stomach_pain: { ta: 'எனக்கு வயிற்று வலி இருக்கிறது.', en: 'I have stomach pain.' },
  vomiting: { ta: 'எனக்கு வாந்தி மற்றும் குமட்டல் இருக்கிறது.', en: 'I have vomiting and nausea.' },
  throat_pain: { ta: 'எனக்கு தொண்டை வலி இருக்கிறது.', en: 'I have throat pain.' },
  dizziness: { ta: 'எனக்கு தலைசுற்றல் இருக்கிறது.', en: 'I feel dizzy.' },
  cough: { ta: 'எனக்கு இருமல் இருக்கிறது.', en: 'I have a cough.' },
  allergy: { ta: 'எனக்கு ஒவ்வாமை இருக்கிறது.', en: 'I have an allergy.' },
  fracture: { ta: 'எனக்கு எலும்பு முறிவு உள்ளது.', en: 'I have a bone fracture.' },
  eye_ear_pain: { ta: 'எனக்கு கண் அல்லது காது வலி உள்ளது.', en: 'I have eye or ear pain.' },
  bleeding: { ta: 'எனக்கு ரத்தப்போக்கு உள்ளது.', en: 'I am bleeding.' },
  emergency_sos: { ta: 'தயவுசெய்து உடனே உதவுங்கள், இது அவசர நிலை.', en: 'Please help immediately, this is an emergency.' },
  diabetes: { ta: 'எனக்கு சர்க்கரை நோய் உள்ளது.', en: 'I have diabetes.' },
  blood_pressure: { ta: 'எனக்கு ரத்த அழுத்தப் பிரச்சினை உள்ளது.', en: 'I have a blood pressure problem.' },
  severe_pain: { ta: 'எனக்கு கடுமையான வலி உள்ளது.', en: 'I am in severe pain.' }
};

export const SYMPTOM_SIGN_IDS = Object.keys(SENTENCES);

export function getPatientSentence(signId) {
  if (SENTENCES[signId]) return { ...SENTENCES[signId] };
  const sign = getTslSignById(signId);
  return sign ? { ta: sign.tamilName, en: sign.englishName } : null;
}
