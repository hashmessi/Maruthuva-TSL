// English <-> Tamil clinical phrase translation. Class/file names are kept for existing imports.
// This does NOT run the IndicTrans2 model. It is: (1) a small table of exact phrase matches, then
// (2) the /api/translate server endpoint. Anything else fails with { translatedText: '', ok: false };
// the input is never echoed back and no sentence is guessed or assembled from keywords.

const clean = t => (t || '').trim().replace(/\s+/g, ' ');
const FAIL = { translatedText: '', ok: false };

// EN -> TA. Anchored: every pattern must carry the full meaning of the English sentence.
const EN_TO_TA = [
  [/^do you have (a )?fever\??$/i, 'உங்களுக்கு காய்ச்சல் இருக்கிறதா?'],
  [/^do you have (a )?headache\??$/i, 'உங்களுக்கு தலைவலி இருக்கிறதா?'],
  [/^do you have chest pain\??$/i, 'உங்களுக்கு நெஞ்சு வலி இருக்கிறதா?'],
  [/^do you have stomach pain\??$/i, 'உங்களுக்கு வயிற்று வலி இருக்கிறதா?'],
  [/^do you have (difficulty breathing|breathlessness|shortness of breath)\??$/i, 'உங்களுக்கு மூச்சுத்திணறல் இருக்கிறதா?'],
  [/^do you have (a )?cough\??$/i, 'உங்களுக்கு இருமல் இருக்கிறதா?'],
  [/^do you have (a )?cold\??$/i, 'உங்களுக்கு சளி இருக்கிறதா?'],
  [/^do you have (a )?sore throat\??$/i, 'உங்களுக்கு தொண்டை கரகரப்பு உள்ளதா?'],
  [/^do you have throat pain\??$/i, 'உங்களுக்கு தொண்டை வலி இருக்கிறதா?'],
  [/^do you have vomiting\??$/i, 'உங்களுக்கு வாந்தி இருக்கிறதா?'],
  [/^do you have nausea\??$/i, 'உங்களுக்கு குமட்டல் இருக்கிறதா?'],
  [/^do you have (loose motions?|diarrh?oea)\??$/i, 'உங்களுக்கு வயிற்றுப்போக்கு இருக்கிறதா?'],
  [/^do you have dizziness\??$/i, 'உங்களுக்கு தலைசுற்றல் இருக்கிறதா?'],
  [/^do you have (any )?allergy\??$/i, 'உங்களுக்கு ஏதேனும் ஒவ்வாமை உள்ளதா?'],
  [/^are you allergic to any medicines\??$/i, 'உங்களுக்கு ஏதேனும் மருந்து ஒவ்வாமை உள்ளதா?'],
  [/^do you have diabetes\??$/i, 'உங்களுக்கு சர்க்கரை நோய் உள்ளதா?'],
  [/^do you have high blood pressure\??$/i, 'உங்களுக்கு உயர் ரத்த அழுத்தம் உள்ளதா?'],
  [/^is the pain severe\??$/i, 'வலி மிகவும் கடுமையானதாக உள்ளதா?'],
  [/^where is (your|the) pain\??$/i, 'உங்களுக்கு வலி எங்கு இருக்கிறது? காட்டுங்கள்.'],
  [/^where does it hurt\??$/i, 'உங்களுக்கு எங்கு வலிக்கிறது? காட்டுங்கள்.'],
  [/^show me where it hurts\.?$/i, 'வலி உள்ள இடத்தை விரலால் காட்டுங்கள்.'],
  [/^point to the pain\.?$/i, 'வலி உள்ள இடத்தை சுட்டிக்காட்டுங்கள்.'],
  [/^how many days (have you had this|has it been|is this problem)\??$/i, 'எத்தனை நாட்களாக இந்த பிரச்சினை உள்ளது?'],
  [/^since when do you have this pain\??$/i, 'இந்த வலி எப்போது தொடங்கியது?'],
  [/^when did the fever start\??$/i, 'காய்ச்சல் எப்போது தொடங்கியது?'],
  [/^what is your problem\??$/i, 'உங்களுக்கு என்ன பிரச்சினை உள்ளது?'],
  [/^are you taking any medications\??$/i, 'நீங்கள் வேறு ஏதேனும் மருந்துகள் சாப்பிடுகிறீர்களா?'],
  [/^did you eat (food|breakfast|lunch)\??$/i, 'சாப்பிட்டீர்களா?'],

  [/^(please )?open your mouth and show your tongue\.?$/i, 'வாயைத் திறந்து நாக்கைக் காட்டுங்கள்.'],
  [/^(please )?open your mouth\.?$/i, 'வாயைத் திறந்து காட்டுங்கள்.'],
  [/^(please )?show your tongue\.?$/i, 'நாக்கைக் காட்டுங்கள்.'],
  [/^(please )?(breathe deeply|take a deep breath|take deep breaths)\.?$/i, 'ஆழமாக மூச்சு விடுங்கள்.'],
  [/^(please )?take a deep breath and hold\.?$/i, 'ஆழமாக மூச்சு இழுத்து பிடித்துக் கொள்ளுங்கள்.'],
  [/^(please )?breathe in and breathe out slowly\.?$/i, 'மெதுவாக மூச்சை உள்ளே இழுத்து வெளியே விடுங்கள்.'],
  [/^(please )?lie down( on the (bed|examination bed|table))?\.?$/i, 'படுத்துக் கொள்ளுங்கள்.'],
  [/^(please )?sit down\.?$/i, 'தயவுசெய்து அமருங்கள்.'],
  [/^(please )?sit here\.?$/i, 'தயவுசெய்து இங்கே அமருங்கள்.'],
  [/^(please )?sit down and relax\.?$/i, 'தயவுசெய்து அமர்ந்து அமைதியாக இருங்கள்.'],
  [/^(please )?stand up\.?$/i, 'எழுந்து நில்லுங்கள்.'],
  [/^(please )?stand straight\.?$/i, 'நேராக நில்லுங்கள்.'],
  [/^(please )?raise both (your )?(hands|arms)\.?$/i, 'இரு கைகளையும் மேலே தூக்குங்கள்.'],
  [/^(please )?turn your head to the left\.?$/i, 'தலையை இடது பக்கம் திருப்புங்கள்.'],
  [/^(please )?turn your head to the right\.?$/i, 'தலையை வலது பக்கம் திருப்புங்கள்.'],
  [/^(please )?do not move\.?$/i, 'அசையாமல் இருங்கள்.'],
  [/^let me check your blood pressure\.?$/i, 'உங்கள் ரத்த அழுத்தத்தை பரிசோதிக்கிறேன்.'],
  [/^let me check your pulse\.?$/i, 'உங்கள் நாடித் துடிப்பை பரிசோதிக்கிறேன்.'],
  [/^let me check your temperature\.?$/i, 'உடல் வெப்பநிலையை பரிசோதிக்கிறேன்.'],
  [/^let me listen to your chest\.?$/i, 'உங்கள் நெஞ்சைப் பரிசோதிக்கிறேன்.'],

  [/^take this tablet after food\.?$/i, 'இந்த மாத்திரையை உணவு உண்ட பிறகு சாப்பிடவும்.'],
  [/^take this tablet before food\.?$/i, 'இந்த மாத்திரையை உணவுக்கு முன் சாப்பிடவும்.'],
  [/^take this medicine after food\.?$/i, 'இந்த மருந்தை உணவு உண்ட பிறகு சாப்பிடவும்.'],
  [/^take this medicine before food\.?$/i, 'இந்த மருந்தை உணவுக்கு முன் சாப்பிடவும்.'],
  [/^take this tablet\.?$/i, 'இந்த மாத்திரையைச் சாப்பிடுங்கள்.'],
  [/^take 1 tablet (in the )?morning and (1 tablet at )?night\.?$/i, 'காலை 1 மற்றும் இரவு 1 மாத்திரை சாப்பிடவும்.'],
  [/^take 1 tablet (in the )?morning and (1 tablet at )?night after food\.?$/i, 'காலை மற்றும் இரவு உணவு உண்ட பிறகு 1 மாத்திரை சாப்பிடவும்.'],
  [/^take 1 tablet twice (daily|a day)\.?$/i, 'தினமும் இருமுறை 1 மாத்திரை சாப்பிடவும்.'],
  [/^take 1 tablet thrice (daily|a day)\.?$/i, 'தினமும் மூன்று முறை 1 மாத்திரை சாப்பிடவும்.'],
  [/^apply this ointment twice a day\.?$/i, 'இந்தக் களிம்பை பாதிக்கப்பட்ட இடத்தில் தினமும் இருமுறை தடவவும்.'],
  [/^put 2 drops in each eye\.?$/i, 'ஒவ்வொரு கண்ணிலும் 2 சொட்டு மருந்து ஊற்றவும்.'],
  [/^put 2 drops in each ear\.?$/i, 'ஒவ்வொரு காதிலும் 2 சொட்டு மருந்து ஊற்றவும்.'],
  [/^take this syrup after food\.?$/i, 'இந்த சிரப் மருந்தை உணவு உண்ட பிறகு குடிக்கவும்.'],
  [/^take this syrup twice daily\.?$/i, 'இந்த சிரப் மருந்தை தினமும் இருமுறை குடிக்கவும்.'],
  [/^you need an injection\.?$/i, 'உங்களுக்கு ஊசி செலுத்த வேண்டும்.'],

  [/^(you need a |take a )?blood test( required)?\.?$/i, 'உங்களுக்கு ரத்தப் பரிசோதனை செய்ய வேண்டும்.'],
  [/^(you need a |take a )?urine test( required)?\.?$/i, 'உங்களுக்கு சிறுநீர் பரிசோதனை செய்ய வேண்டும்.'],
  [/^(we need to take an |take an )?ecg( test)?\.?$/i, 'உங்களுக்கு ஈ.சி.ஜி பரிசோதனை எடுக்க வேண்டும்.'],
  [/^(you need a |take a )?chest x-?ray( test)?\.?$/i, 'மார்பு எக்ஸ்-ரே பரிசோதனை செய்ய வேண்டும்.'],
  [/^(you need an |take an )?ultrasound( scan)?\.?$/i, 'அல்ட்ராசவுண்ட் ஸ்கேன் பரிசோதனை செய்ய வேண்டும்.'],
  [/^check your blood sugar( level)?\.?$/i, 'ரத்த சர்க்கரை அளவை பரிசோதிக்க வேண்டும்.'],

  [/^(drink plenty of warm water and take complete rest)\.?$/i, 'நிறைய வெந்நீர் குடித்து முழுமையாக ஓய்வெடுக்கவும்.'],
  [/^drink warm water and take rest\.?$/i, 'வெந்நீர் குடித்து ஓய்வெடுக்கவும்.'],
  [/^drink warm water\.?$/i, 'வெந்நீர் குடிக்கவும்.'],
  [/^drink plenty of warm water\.?$/i, 'நிறைய வெந்நீர் குடிக்கவும்.'],
  [/^take rest\.?$/i, 'ஓய்வெடுக்கவும்.'],
  [/^take complete rest\.?$/i, 'முழுமையாக ஓய்வெடுக்கவும்.'],
  [/^eat light food\.?$/i, 'எளிதில் செரிக்கும் உணவுகளைச் சாப்பிடவும்.'],
  [/^(don'?t|do not) worry\.?$/i, 'கவலைப்பட வேண்டாம்.'],
  [/^your blood pressure is normal\.?$/i, 'உங்கள் ரத்த அழுத்தம் இயல்பாக உள்ளது.'],
  [/^your blood pressure is high\.?$/i, 'உங்கள் ரத்த அழுத்தம் அதிகமாக உள்ளது.'],
  [/^your blood pressure is slightly high\.?$/i, 'உங்கள் ரத்த அழுத்தம் சற்று அதிகமாக உள்ளது.'],
  [/^here is your prescription\.?$/i, 'இதோ உங்கள் மருந்துச் சீட்டு.']
];

// TA -> EN. Anchored whole sentences; meaning must match exactly (no added or dropped severity).
const TA_TO_EN = [
  [/^எனக்கு தலைவலி இருக்கிறது$/, 'I have a headache.'],
  [/^எனக்கு காய்ச்சல் இருக்கிறது$/, 'I have a fever.'],
  [/^எனக்கு நெஞ்சு வலி இருக்கிறது$/, 'I have chest pain.'],
  [/^எனக்கு வயிற்று வலி இருக்கிறது$/, 'I have stomach pain.'],
  [/^எனக்கு தொண்டை வலி இருக்கிறது$/, 'I have throat pain.'],
  [/^எனக்கு மூச்சுத்திணறல் இருக்கிறது$/, 'I have difficulty breathing.'],
  [/^எனக்கு வாந்தி மற்றும் குமட்டல் இருக்கிறது$/, 'I have vomiting and nausea.'],
  [/^எனக்கு இருமல் இருக்கிறது$/, 'I have a cough.'],
  [/^எனக்கு ஒவ்வாமை இருக்கிறது$/, 'I have an allergy.'],
  [/^எனக்கு ரத்தப்போக்கு உள்ளது$/, 'I am bleeding.'],
  [/^உங்களுக்கு காய்ச்சல் இருக்கிறதா$/, 'Do you have a fever?'],
  [/^உங்களுக்கு தலைவலி இருக்கிறதா$/, 'Do you have a headache?'],
  [/^உங்களுக்கு நெஞ்சு வலி இருக்கிறதா$/, 'Do you have chest pain?'],
  [/^உங்களுக்கு வயிற்று வலி இருக்கிறதா$/, 'Do you have stomach pain?'],
  [/^வாயைத் திறந்து நாக்கைக் காட்டுங்கள்$/, 'Open your mouth and show your tongue.'],
  [/^ஆழமாக மூச்சு விடுங்கள்$/, 'Take a deep breath.'],
  [/^இந்த மாத்திரையை உணவு உண்ட பிறகு சாப்பிடவும்$/, 'Take this tablet after food.'],
  [/^இந்த மாத்திரையை உணவுக்கு முன் சாப்பிடவும்$/, 'Take this tablet before food.'],
  [/^(உங்களுக்கு )?ரத்தப் பரிசோதனை செய்ய வேண்டும்$/, 'A blood test is required.'],
  [/^கவலைப்பட வேண்டாம்$/, "Don't worry."]
];

const lookup = (table, text) => {
  const t = clean(text);
  const hit = table.find(([re]) => re.test(t) || re.test(t.replace(/[.?!]+$/, '')));
  return hit ? hit[1] : null;
};

export class IndicTrans2Service {
  constructor() {
    this.apiEndpoint = localStorage.getItem('INDICTRANS2_ENDPOINT') || '/api/translate';
  }

  detectScript(text) {
    if (!text) return 'English';
    return /[஀-௿]/.test(text) ? 'Tamil' : 'English';
  }

  async #translate(text, src, tgt, table) {
    const input = clean(text);
    if (!input) return FAIL;
    const exact = lookup(table, input);
    if (exact) return { translatedText: exact, ok: true };
    try {
      const res = await fetch(this.apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input, src, tgt })
      });
      if (!res.ok) return FAIL;
      const data = await res.json();
      const out = clean(data && data.translatedText);
      // An unchanged string, or one still in the source script, is a failed translation.
      if (!out || out === input || this.detectScript(out) === this.detectScript(input)) return FAIL;
      return { translatedText: out, ok: true };
    } catch (_) {
      return FAIL;
    }
  }

  translateEnToTa(englishText) {
    return this.#translate(englishText, 'en', 'ta', EN_TO_TA);
  }

  translateTaToEn(tamilText) {
    return this.#translate(tamilText, 'ta', 'en', TA_TO_EN);
  }
}
