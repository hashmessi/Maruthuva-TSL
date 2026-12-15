// Prescription dialog: medicines, drug-pair check, print and QR (QR is blocked while a conflict exists).
import { PRESCRIPTION_MEDICINES } from '../data/doctorPresets.js';
import { checkPrescription } from '../services/drugSafety.js';
import { h } from './dom.js';

export class PrescriptionDialog {
  constructor(dialog, rx, getSymptoms) {
    this.dialog = dialog;
    this.rx = rx; // PrescriptionService
    this.getSymptoms = getSymptoms;
    const $ = (id) => dialog.querySelector('#' + id);
    this.el = Object.fromEntries(['rxMedicineSelect', 'rxCustomInput', 'rxTimingSelect', 'rxFoodSelect', 'rxDaysInput',
      'rxMedicineList', 'rxSafety', 'rxQrCodeImg', 'rxQrCaption', 'printRxBtn', 'rxSymptoms'].map((id) => [id, $(id)]));
    this.el.rxMedicineSelect.replaceChildren(...PRESCRIPTION_MEDICINES.map((m) => h('option', { value: m.id }, m.name)));
    $('addMedToRxBtn').addEventListener('click', () => this.add());
    $('closeRxModalBtn').addEventListener('click', () => this.dialog.close());
    this.el.printRxBtn.addEventListener('click', () => window.print());
  }

  open() { this.refresh(); this.dialog.showModal(); }

  add() {
    const custom = this.el.rxCustomInput.value.trim();
    const item = custom ? { id: 'custom', name: custom } : PRESCRIPTION_MEDICINES.find((m) => m.id === this.el.rxMedicineSelect.value);
    if (!item) return;
    const days = Math.min(30, Math.max(1, parseInt(this.el.rxDaysInput.value, 10) || 3));
    this.rx.addMedicine(item, this.el.rxTimingSelect.value, this.el.rxFoodSelect.value, days);
    this.el.rxCustomInput.value = '';
    this.refresh();
  }

  text() {
    const p = this.rx.currentPrescription;
    const lines = ['Maruthuva TSL prescription', `Date: ${new Date().toLocaleDateString('en-GB')}`];
    const sy = this.getSymptoms();
    if (sy.length) lines.push(`Symptoms: ${sy.join(', ')}`);
    p.medicines.forEach((m, i) => lines.push(`${i + 1}. ${m.medicine.name} - ${this.rx.getSimpleTimingDose(m.timing, m.foodRelation, m.durationDays)}`));
    lines.push('Check with a doctor or pharmacist before use.');
    return lines.join('\n');
  }

  refresh() {
    const meds = this.rx.currentPrescription.medicines;
    const e = this.el;
    const sy = this.getSymptoms();
    e.rxSymptoms.textContent = sy.length ? `Symptoms: ${sy.join(', ')}` : '';
    e.rxMedicineList.replaceChildren(...(meds.length ? meds.map((m) => h('li', null,
      h('span', null, `${m.medicine.name} - ${this.rx.getSimpleTimingDose(m.timing, m.foodRelation, m.durationDays)}`),
      h('button', { type: 'button', 'aria-label': `Remove ${m.medicine.name}`, onclick: () => { this.rx.removeMedicine(m.id); this.refresh(); } }, 'Remove')))
      : [h('li', { class: 'note' }, 'No medicines added.')]));

    const res = meds.length ? checkPrescription(meds.map((m) => m.medicine.name)) : null;
    let box = null;
    if (res?.status === 'conflict') {
      box = h('div', { class: 'safety conflict' }, h('strong', null, 'Do not prescribe together'),
        ...res.conflicts.map((c) => h('p', null, `${c.a} + ${c.b}: ${c.effectEn}`, h('br'), h('span', { lang: 'ta' }, c.effectTa))));
    } else if (res?.status === 'not_checked') {
      box = h('div', { class: 'safety caution' }, `Not checked: ${res.unknown.join(', ')}`);
    } else if (res) {
      box = h('div', { class: 'safety ok' }, 'No known conflict in our short list');
    }
    e.rxSafety.replaceChildren(...(box ? [box] : []));

    const blocked = !meds.length || res.status === 'conflict';
    e.printRxBtn.disabled = blocked;
    e.rxQrCodeImg.hidden = blocked;
    e.rxQrCaption.hidden = blocked;
    if (!blocked) e.rxQrCodeImg.src = this.rx.generateQrCodeUrl(this.text());
    else e.rxQrCodeImg.removeAttribute('src');
  }

  reset() { this.rx.reset(); }
}
