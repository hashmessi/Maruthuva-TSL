// Doctor sentence -> TSL sign ids. Pure. Rule: show nothing rather than a wrong sign.
// Pass ONLY the doctor's original sentence (never a concatenation of translations).
import { getTslSignById } from '../data/tslMedicalVocabulary.js';

// Ids with a case in tslAvatarRenderer.getSignPoseKeyframes (others fall to a generic wave).
const ANIMATION_IDS = [
  'chest_pain', 'breathlessness', 'fever', 'headache', 'stomach_pain', 'medicine_tablet', 'injection',
  'throat_pain', 'dizziness', 'where_is_pain', 'emergency_sos', 'rest_and_water', 'breathe_deeply',
  'open_mouth_tongue', 'cough', 'vomiting', 'blood_test', 'after_food', 'before_food',
  'morning_afternoon_night', 'how_many_days', 'eye_ear_pain', 'allergy', 'fracture', 'bleeding',
  'show_prescription'
];
export const ANIMATED_SIGNS = new Set(ANIMATION_IDS.filter(id => getTslSignById(id)));

// en: whole-word phrases. ta: stems matched at the START of a word only (Tamil is agglutinative);
// a string is consecutive words, an array means all of these words must appear.
const KEYWORDS = [
  { signId: 'fever', en: ['fever', 'febrile', 'high temperature'], ta: ['காய்ச்சல்'] },
  { signId: 'headache', en: ['headache', 'head ache', 'migraine', 'head pain', 'pain in the head', 'pain in your head'], ta: ['தலைவலி', 'தலை வலி', 'தலையில் வலி'] },
  { signId: 'chest_pain', en: ['chest pain', 'pain in the chest', 'pain in your chest', 'chest hurts'], ta: ['நெஞ்சு வலி', 'நெஞ்சுவலி', 'நெஞ்சில் வலி', 'மார்பு வலி'] },
  { signId: 'breathlessness', en: ['breathless', 'breathlessness', 'shortness of breath', 'short of breath', 'difficulty breathing', 'difficulty in breathing', 'trouble breathing', 'breathing problem', 'breathing difficulty'], ta: ['மூச்சுத்திணறல்', 'மூச்சுத் திணறல்', 'மூச்சு திணறல்', 'மூச்சு விடுவதில் சிரமம்'] },
  { signId: 'stomach_pain', en: ['stomach pain', 'stomach ache', 'stomachache', 'abdominal pain', 'belly pain', 'pain in the stomach', 'pain in your stomach', 'stomach hurts'], ta: ['வயிற்று வலி', 'வயிற்றுவலி', 'வயிறு வலி', 'வயிற்றில் வலி'] },
  { signId: 'vomiting', en: ['vomit', 'vomiting', 'vomited', 'nausea', 'nauseous', 'throwing up', 'throw up'], ta: ['வாந்தி', 'குமட்டல்'] },
  { signId: 'throat_pain', en: ['sore throat', 'throat pain', 'throat ache', 'pain in the throat', 'pain in your throat'], ta: ['தொண்டை வலி', 'தொண்டையில் வலி'] },
  { signId: 'dizziness', en: ['dizzy', 'dizziness', 'giddy', 'giddiness', 'vertigo', 'lightheaded'], ta: ['தலைசுற்ற', 'தலை சுற்ற', 'மயக்கம்'] },
  { signId: 'cough', en: ['cough', 'coughing'], ta: ['இருமல்'] },
  { signId: 'allergy', en: ['allergy', 'allergies', 'allergic'], ta: ['ஒவ்வாமை'] },
  { signId: 'fracture', en: ['fracture', 'fractured', 'broken bone'], ta: ['எலும்பு முறிவு', 'எலும்பு முறி'] },
  { signId: 'eye_ear_pain', en: ['eye pain', 'ear pain', 'earache', 'ear ache', 'eye ache', 'pain in the eye', 'pain in your eye', 'pain in the eyes', 'pain in your eyes', 'pain in the ear', 'pain in your ear', 'pain in the ears', 'pain in your ears'], ta: ['கண் வலி', 'காது வலி', 'கண்ணில் வலி', 'காதில் வலி'] },
  { signId: 'bleeding', en: ['bleeding', 'bleed', 'bleeds', 'blood loss'], ta: ['ரத்தப்போக்கு', 'ரத்தப் போக்கு', 'இரத்தப்போக்கு', 'இரத்தப் போக்கு'] },
  { signId: 'emergency_sos', en: ['sos', 'medical emergency', 'this is an emergency', 'is this an emergency'], ta: ['அவசர நிலை', 'அவசரம்'] },
  { signId: 'where_is_pain', en: ['where is the pain', 'where is your pain', 'where is pain', 'where does it hurt', 'where does it pain', 'where do you feel pain', 'point to the pain', 'show me where it hurts'], ta: ['வலி எங்கே', 'வலி எங்கு', 'எங்கே வலி', 'எங்கு வலி'] },
  { signId: 'how_many_days', en: ['how many days', 'how long', 'since when'], ta: ['எத்தனை நாட்க', 'எத்தனை நாள்', 'எவ்வளவு நாட்க', 'எவ்வளவு நாளாக'] },
  { signId: 'breathe_deeply', en: ['deep breath', 'deep breaths', 'breathe deeply', 'breathe deep'], ta: [['மூச்சு', 'ஆழமாக'], ['மூச்சை', 'ஆழமாக']] },
  { signId: 'open_mouth_tongue', en: ['open your mouth', 'open mouth', 'show your tongue', 'show tongue', 'stick out your tongue'], ta: [['வாயை', 'திற'], 'நாக்கை'] },
  { signId: 'medicine_tablet', en: ['tablet', 'tablets', 'pill', 'pills', 'capsule', 'capsules', 'take this medicine', 'take the medicine', 'take your medicine'], ta: ['மாத்திரை'] },
  { signId: 'injection', en: ['injection', 'injections', 'syringe'], ta: ['ஊசி', 'மருந்தூசி'] },
  { signId: 'blood_test', en: ['blood test', 'blood tests', 'blood sample', 'lab test', 'lab tests', 'blood draw'], ta: ['ரத்தப் பரிசோதனை', 'ரத்த பரிசோதனை', 'இரத்தப் பரிசோதனை', ['ரத்தம்', 'எடு']] },
  { signId: 'show_prescription', en: ['prescription', 'prescriptions'], ta: ['மருந்துச் சீட்டு', 'மருந்து சீட்டு', 'மருந்துச்சீட்டு'] },
  { signId: 'rest_and_water', en: ['take rest', 'complete rest', 'bed rest', 'rest well', 'rest at home', 'get some rest'], ta: ['ஓய்வு', 'ஓய்வெடு'] },
  { signId: 'after_food', en: ['after food', 'after meal', 'after meals', 'after eating', 'after breakfast', 'after lunch', 'after dinner'], ta: ['உணவு உண்ட பிறகு', 'உண்ட பிறகு', 'சாப்பிட்ட பிறகு', 'சாப்பிட்ட பின்', 'உணவுக்கு பின்', 'உணவுக்குப் பின்', 'சாப்பாட்டிற்கு பின்'] },
  { signId: 'before_food', en: ['before food', 'before meal', 'before meals', 'before eating', 'before breakfast', 'empty stomach'], ta: ['உணவுக்கு முன்', 'உணவிற்கு முன்', 'சாப்பாட்டிற்கு முன்', 'வெறும் வயிற்றில்'] },
  { signId: 'morning_afternoon_night', en: ['morning and night', 'morning afternoon night', 'morning afternoon and night', 'three times a day', 'thrice a day', 'thrice daily'], ta: [['காலை', 'இரவு']] },
  // Known topics WITHOUT an animation: they must yield missing, never a nearby sign.
  { signId: 'diabetes', en: ['diabetes', 'diabetic', 'blood sugar'], ta: ['சர்க்கரை', 'நீரிழிவு'] },
  { signId: 'blood_pressure', en: ['blood pressure', 'hypertension', 'bp'], ta: ['ரத்த அழுத்த', 'இரத்த அழுத்த'] },
  { signId: 'severe_pain', en: ['severe pain', 'unbearable', 'very painful'], ta: ['தாங்க முடியாத', 'கடுமையான வலி'] }
];

// Topics we have no sign for. If present, the sentence is not fully representable -> missing.
const UNSUPPORTED = {
  en: ['smoke', 'smoking', 'smoker', 'alcohol', 'diarrhea', 'diarrhoea', 'loose motion', 'loose motions', 'pregnant', 'pregnancy', 'surgery', 'operation', 'cancer', 'kidney', 'urine', 'heart disease', 'asthma', 'thyroid', 'cholesterol', 'back pain', 'joint pain', 'knee pain', 'neck pain', 'leg pain', 'body pain', 'toothache', 'tooth pain'],
  ta: ['புகை', 'மது', 'வயிற்றுப்போக்கு', 'கர்ப்ப', 'அறுவை', 'புற்றுநோய்', 'சிறுநீர', 'ஆஸ்துமா', ['முதுகு', 'வலி'], ['மூட்டு', 'வலி'], ['இதய', 'நோய்']]
};

const EN_NEGATION = new Set(['no', 'not', 'never', 'without', 'none', 'nothing', 'neither', 'nor', 'cannot', 'dont', 'doesnt', 'didnt', 'isnt', 'arent', 'wasnt', 'werent', 'cant', 'wont', 'wouldnt', 'shouldnt', 'havent', 'hasnt']);
const TA_NEG_STARTS = ['இல்ல', 'வேண்டா', 'கூடாது', 'முடியாது'];
const TA_NEG_ENDS = ['ாதீர்கள்', 'ாதீங்கள்', 'ாதீர்', 'ாதீங்க', 'ாதே'];
const QUESTION_START = new Set(['do', 'does', 'did', 'are', 'is', 'have', 'has', 'can', 'could', 'will', 'would', 'how', 'what', 'where', 'when', 'which', 'who', 'why']);
// Modifier-only signs: alone in a question they mean the real topic was not understood.
const TRIVIAL = new Set(['after_food', 'before_food', 'morning_afternoon_night']);

const tokenize = text =>
  (text || '').normalize('NFC').toLowerCase().replace(/[‘’]/g, "'")
    .split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);

// A trailing pulli (்) is dropped so suffixed forms match (காய்ச்சல் -> காய்ச்சலுக்கு).
const stemOf = w => w.replace(/்$/, '');
const isTamil = w => /[஀-௿]/.test(w);

// Index of the first token where `entry` matches, or -1.
function find(tokens, entry) {
  if (Array.isArray(entry)) {
    const idx = entry.map(stem => tokens.findIndex(t => isTamil(t) && t.startsWith(stemOf(stem))));
    return idx.includes(-1) ? -1 : Math.min(...idx);
  }
  const words = entry.split(' ');
  const tamil = isTamil(entry);
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((w, k) => tamil ? isTamil(tokens[i + k]) && tokens[i + k].startsWith(stemOf(w)) : tokens[i + k] === w)) return i;
  }
  return -1;
}

const firstMatch = (tokens, entries) => {
  const hits = entries.map(e => find(tokens, e)).filter(i => i >= 0);
  return hits.length ? Math.min(...hits) : -1;
};

const MISSING = (negated = false) => ({ signs: [], missing: true, negated });

export function planSigns(text) {
  const tokens = tokenize(text);
  if (!tokens.length) return MISSING();

  const negated = tokens.some(t => {
    const bare = t.replace(/'/g, '');
    return EN_NEGATION.has(bare) || TA_NEG_STARTS.some(s => t.startsWith(s)) || TA_NEG_ENDS.some(s => t.endsWith(s));
  });
  if (negated) return MISSING(true);

  if (firstMatch(tokens, [...UNSUPPORTED.en, ...UNSUPPORTED.ta]) >= 0) return MISSING();

  const hits = KEYWORDS
    .map(k => ({ signId: k.signId, pos: firstMatch(tokens, [...k.en, ...k.ta]) }))
    .filter(h => h.pos >= 0)
    .sort((a, b) => a.pos - b.pos);
  if (!hits.length || hits.some(h => !ANIMATED_SIGNS.has(h.signId))) return MISSING();

  const signs = hits.map(h => h.signId);
  const isQuestion = /[?？]/.test(text) || QUESTION_START.has(tokens[0]);
  if (isQuestion && signs.every(s => TRIVIAL.has(s))) return MISSING();
  return { signs, missing: false, negated: false };
}
