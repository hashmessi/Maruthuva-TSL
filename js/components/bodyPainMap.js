// Body map: tap the place that hurts. Reports the region; the app decides what to do with it.
import { BODY_REGIONS } from '../data/tslAnatomyMap.js';
import { h, svg, shortTa, shortEn } from './dom.js';

// Hotspot positions on a 200x400 silhouette; labels come from BODY_REGIONS.
const SPOTS = [
  ['head', 100, 45, 22], ['eyes_ears', 100, 42, 10], ['throat', 100, 80, 11], ['chest', 100, 115, 22],
  ['stomach', 100, 165, 22], ['arms_hands', 45, 140, 16], ['arms_hands', 155, 140, 16],
  ['back_spine', 100, 210, 16], ['legs_knees', 78, 290, 18], ['legs_knees', 122, 290, 18]
];

export class BodyPainMap {
  constructor(container, onSelect = null) {
    this.container = container;
    this.onSelect = onSelect;
    this.selected = null;
    this.render();
  }

  render() {
    const spots = SPOTS.map(([id, cx, cy, r]) => {
      const region = BODY_REGIONS.find((x) => x.id === id);
      if (!region) return null;
      const pick = () => this.select(id);
      return svg('circle', {
        class: 'hotspot', 'data-region': id, cx, cy, r, role: 'button', tabindex: '0',
        'aria-pressed': 'false', 'aria-label': `${shortTa(region.nameTa)} - ${shortEn(region.nameEn)}`,
        onclick: pick,
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }
      });
    });
    this.label = h('p', { class: 'region-label', role: 'status' }, 'உடலில் வலி உள்ள இடத்தை தொடவும் - Touch where it hurts');
    this.container.replaceChildren(h('div', { class: 'bodymap' },
      svg('svg', { viewBox: '0 0 200 400', class: 'silhouette', role: 'group', 'aria-label': 'Body map' },
        svg('path', { class: 'body-part', d: 'M100 20 C112 20 120 30 120 45 C120 60 112 70 100 70 C88 70 80 60 80 45 C80 30 88 20 100 20 Z' }),
        svg('path', { class: 'body-part', d: 'M92 70 L108 70 L112 90 L145 105 L165 180 L152 185 L135 125 L125 130 L130 220 L118 220 L115 360 L95 360 L92 245 L85 360 L65 360 L62 220 L50 220 L55 130 L45 125 L28 185 L15 180 L35 105 L68 90 Z' }),
        ...spots),
      this.label));
  }

  select(id) {
    const region = BODY_REGIONS.find((x) => x.id === id);
    if (!region) return;
    this.selected = region;
    this.container.querySelectorAll('.hotspot').forEach((n) => {
      const on = n.dataset.region === id;
      n.classList.toggle('active', on);
      n.setAttribute('aria-pressed', String(on));
    });
    this.label.textContent = `${shortTa(region.nameTa)} - ${shortEn(region.nameEn)}`;
    this.onSelect?.(region);
  }

  reset() {
    this.selected = null;
    this.container.querySelectorAll('.hotspot').forEach((n) => { n.classList.remove('active'); n.setAttribute('aria-pressed', 'false'); });
    this.label.textContent = 'உடலில் வலி உள்ள இடத்தை தொடவும் - Touch where it hurts';
  }
}
