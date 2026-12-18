// Prints [{text, lang}] for every sentence the scripted demo speaks, cleaned exactly as the client does before POSTing.
import { readFileSync } from 'node:fs';
globalThis.window = globalThis.window || {};
const { SpeechAudioService } = await import('../js/services/speechAudioService.js');
const { SYMPTOM_SIGN_IDS, getPatientSentence } = await import('../js/data/patientSentences.js');
const { DOCTOR_PRESETS } = await import('../js/data/doctorPresets.js');

const clean = (t) => SpeechAudioService.prototype._cleanText.call(null, t);
const out = new Map();
const add = (text, lang) => { const c = clean(text); if (c) out.set(`${lang}|${c}`, { text: c, lang }); };

for (const id of SYMPTOM_SIGN_IDS) { const s = getPatientSentence(id); add(s.ta, 'ta'); add(s.en, 'en'); }
for (const p of DOCTOR_PRESETS.flatMap((c) => c.items)) {
  add(p.audioTa || p.textTa, 'ta'); add(p.audioEn || p.textEn, 'en');
}
// SOS sentences live inline in app.js triggerSos(); read them from source so they cannot drift.
const sos = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').match(/triggerSos[\s\S]*?const ta = '([^']+)';\s*const en = '([^']+)';/);
if (!sos) throw new Error('SOS sentences not found in app.js');
add(sos[1], 'ta'); add(sos[2], 'en');

console.log(JSON.stringify([...out.values()]));
