// Sign dictionary dialog. Only signs the figure can animate get a Play button.
import { TSL_MEDICAL_LEXICON } from '../data/tslMedicalVocabulary.js';
import { h, shortTa, shortEn } from './dom.js';

export class TslLexiconViewer {
  constructor(dialog, onPlay, animated) {
    this.dialog = dialog;
    this.onPlay = onPlay;
    this.animated = new Set(animated || []);
    this.query = '';
    this.render();
  }

  render() {
    this.search = h('input', { type: 'search', id: 'lexSearch', autocomplete: 'off', oninput: (e) => { this.query = e.target.value; this.renderList(); } });
    this.list = h('div', { class: 'lex-list' });
    this.dialog.replaceChildren(
      h('div', { class: 'dlg-head' }, h('h2', { id: 'lexTitle' }, h('span', { lang: 'ta' }, 'சைகை அகராதி'), ' Sign dictionary'),
        h('button', { type: 'button', onclick: () => this.hide() }, 'Close')),
      h('p', { class: 'note' }, 'These signs are drafts. They have not yet been reviewed by Deaf signers.'),
      h('label', { for: 'lexSearch' }, 'Search'), this.search, this.list);
    this.renderList();
  }

  renderList() {
    const q = this.query.trim().toLowerCase();
    const signs = TSL_MEDICAL_LEXICON.filter((s) => !q || `${s.tamilName} ${s.englishName}`.toLowerCase().includes(q));
    const rows = signs.map((s) => {
      const can = this.animated.has(s.id);
      return h('div', { class: 'lex-row' },
        h('div', null, h('p', { lang: 'ta', class: 'lex-ta' }, shortTa(s.tamilName)), h('p', null, shortEn(s.englishName)),
          h('p', { class: 'note' }, s.description)),
        can ? h('button', { type: 'button', onclick: () => { this.hide(); this.onPlay?.(s.id); } }, 'Play sign')
          : h('span', { class: 'note' }, 'No animation yet'));
    });
    this.list.replaceChildren(...(rows.length ? rows : [h('p', { class: 'empty' }, 'No signs found.')]));
  }

  show() { this.dialog.showModal(); }
  hide() { this.dialog.close(); }
}
