// Ingredient-level prescription check. Pure. It can only say "conflict" or "not checked / clear";
// "clear" means every name was recognised and none of the rules below fired, NOT that the set is safe.

const ALIASES = {
  paracetamol: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol'],
  aspirin: ['aspirin', 'ecosprin', 'disprin'],
  ibuprofen: ['ibuprofen', 'brufen'],
  diclofenac: ['diclofenac', 'voveran'],
  nitroglycerin: ['nitroglycerin', 'nitroglycerine', 'glyceryl trinitrate', 'gtn'],
  'isosorbide dinitrate': ['isosorbide dinitrate', 'sorbitrate'],
  'isosorbide mononitrate': ['isosorbide mononitrate'],
  sildenafil: ['sildenafil', 'viagra'],
  warfarin: ['warfarin'],
  tramadol: ['tramadol'],
  metformin: ['metformin'],
  pantoprazole: ['pantoprazole'],
  cetirizine: ['cetirizine'],
  amoxicillin: ['amoxicillin'],
  'oral rehydration salts': ['ors', 'ors electrolyte sachet', 'oral rehydration salts'],
  enalapril: ['enalapril'], lisinopril: ['lisinopril'], ramipril: ['ramipril'], perindopril: ['perindopril'], captopril: ['captopril'],
  'potassium chloride': ['potassium chloride']
};
// The preset "Cough Expectorant Syrup" states no ingredient, so it is deliberately unresolvable (-> unknown).
const LOOKUP = new Map(Object.entries(ALIASES).flatMap(([ing, names]) => names.map(n => [n, ing])));

const CLASSES = {
  nsaid: ['aspirin', 'ibuprofen', 'diclofenac'],
  nitrate: ['nitroglycerin', 'isosorbide dinitrate', 'isosorbide mononitrate'],
  pde5: ['sildenafil'],
  anticoagulant: ['warfarin'],
  ace: ['enalapril', 'lisinopril', 'ramipril', 'perindopril', 'captopril'],
  potassium: ['potassium chloride']
};
const inClass = (ing, cls) => CLASSES[cls].includes(ing);

const RULES = [
  { test: (a, b) => a === b, en: 'The same ingredient is prescribed twice (duplicate therapy); overdose risk.', ta: 'ஒரே மருந்துப் பொருள் இரு முறை எழுதப்பட்டுள்ளது (இரட்டிப்பு மருந்து); அளவு மீறும் ஆபத்து.' },
  { test: (a, b) => inClass(a, 'nsaid') && inClass(b, 'nsaid'), en: 'Two NSAIDs (aspirin counts): higher risk of stomach bleeding and kidney injury.', ta: 'இரண்டு வலி நிவாரணிகள் (ஆஸ்பிரினும் அடங்கும்): வயிற்றில் ரத்தப்போக்கு மற்றும் சிறுநீரக பாதிப்பு ஆபத்து அதிகம்.' },
  { test: (a, b) => inClass(a, 'anticoagulant') && inClass(b, 'nsaid'), en: 'Warfarin with an NSAID or aspirin: higher risk of serious bleeding.', ta: 'வார்ஃபரினுடன் வலி நிவாரணி அல்லது ஆஸ்பிரின்: கடுமையான ரத்தப்போக்கு ஆபத்து அதிகம்.' },
  { test: (a, b) => inClass(a, 'nitrate') && inClass(b, 'pde5'), en: 'Nitrate with a PDE5 inhibitor (e.g. sildenafil): risk of dangerous drop in blood pressure.', ta: 'நைட்ரேட் மருந்துடன் சில்டெனாஃபில்: ரத்த அழுத்தம் ஆபத்தாகக் குறையும்.' },
  { test: (a, b) => inClass(a, 'ace') && inClass(b, 'potassium'), en: 'ACE inhibitor with potassium: risk of high blood potassium.', ta: 'ACE தடுப்பான் மருந்துடன் பொட்டாசியம்: ரத்தத்தில் பொட்டாசியம் அதிகரிக்கும் ஆபத்து.' }
];

function normalize(raw) {
  return String(raw ?? '').toLowerCase()
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|µg|g|ml|iu|units?|%)\b/g, ' ')
    .replace(/\b(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syrup|inj|injection|suspension|drops)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\b\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function resolve(raw) {
  const s = String(raw ?? '').toLowerCase();
  const inner = (s.match(/\(([^)]*)\)/) || [])[1];
  const candidates = [normalize(s.replace(/\([^)]*\)/g, ' ')), inner && normalize(inner)];
  for (const c of candidates) if (c && LOOKUP.has(c)) return LOOKUP.get(c);
  return null;
}

export function checkPrescription(names) {
  const items = (Array.isArray(names) ? names : []).map(n => String(n ?? '').trim()).filter(Boolean)
    .map(name => ({ name, ing: resolve(name) }));
  const unknown = items.filter(i => !i.ing).map(i => i.name);
  const known = items.filter(i => i.ing);
  const conflicts = [];
  for (let i = 0; i < known.length; i++) {
    for (let j = i + 1; j < known.length; j++) {
      const [x, y] = [known[i], known[j]];
      const rule = RULES.find(r => r.test(x.ing, y.ing) || r.test(y.ing, x.ing));
      if (rule) conflicts.push({ a: x.name, b: y.name, effectEn: rule.en, effectTa: rule.ta });
    }
  }
  const status = conflicts.length ? 'conflict' : unknown.length ? 'not_checked' : 'clear';
  return { status, conflicts, unknown };
}
