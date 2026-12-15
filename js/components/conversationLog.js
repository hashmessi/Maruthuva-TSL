// Conversation log. All text is inserted as text nodes.
import { h } from './dom.js';

const WHO = { patient: ['நோயாளி', 'Patient'], doctor: ['மருத்துவர்', 'Doctor'], system: ['அமைப்பு', 'System'] };

export function logEntryEl(e, onReplay) {
  const [ta, en] = WHO[e.who] || WHO.system;
  return h('article', { class: `entry ${e.who}${e.urgent ? ' urgent' : ''}` },
    h('header', null,
      h('strong', null, h('span', { lang: 'ta' }, ta), ' ', en),
      h('time', null, e.time),
      e.urgent ? h('span', { class: 'tag urgent-tag' }, 'அவசரம் Urgent') : null,
      e.simulated ? h('span', { class: 'tag' }, 'Simulated') : null),
    e.ta ? h('p', { lang: 'ta', class: 'e-ta' }, e.ta) : null,
    e.en ? h('p', { class: 'e-en' }, e.en) : null,
    e.note ? h('p', { class: 'note' }, e.note) : null,
    (e.ta || e.en) ? h('button', { type: 'button', class: 'replay-voice', 'aria-label': 'Replay voice', onclick: () => onReplay(e) }, 'Replay voice') : null);
}
