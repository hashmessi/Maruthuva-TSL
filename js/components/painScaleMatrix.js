// Pain scale (Wong-Baker bands, text only). Reports the chosen band.
import { h } from './dom.js';

export const PAIN_LEVELS = [
  { level: 0, score: '0', titleTa: 'வலி இல்லை', titleEn: 'No pain' },
  { level: 2, score: '1-2', titleTa: 'லேசான வலி', titleEn: 'Mild' },
  { level: 4, score: '3-4', titleTa: 'மிதமான வலி', titleEn: 'Moderate' },
  { level: 6, score: '5-6', titleTa: 'அதிக வலி', titleEn: 'Strong' },
  { level: 8, score: '7-8', titleTa: 'மிக அதிக வலி', titleEn: 'Very strong' },
  { level: 10, score: '9-10', titleTa: 'தாங்க முடியாத வலி', titleEn: 'Worst possible' }
];

export class PainScaleMatrix {
  constructor(container, onSelect = null) {
    this.container = container;
    this.onSelect = onSelect;
    this.selected = null;
    this.render();
  }

  render() {
    this.buttons = PAIN_LEVELS.map((p) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': 'false', class: 'pain-btn',
      onclick: () => this.select(p.level)
    }, h('strong', null, p.score), h('span', { lang: 'ta' }, p.titleTa), h('span', null, p.titleEn)));
    this.container.replaceChildren(h('div', { class: 'pain-scale', role: 'radiogroup', 'aria-label': 'Pain, 0 to 10' }, ...this.buttons));
  }

  select(level) {
    this.selected = PAIN_LEVELS.find((p) => p.level === level) || null;
    this.buttons.forEach((b, i) => b.setAttribute('aria-checked', String(PAIN_LEVELS[i].level === level)));
    this.onSelect?.(this.selected);
  }

  reset() {
    this.selected = null;
    this.buttons.forEach((b) => b.setAttribute('aria-checked', 'false'));
  }
}
