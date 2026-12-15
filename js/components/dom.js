// Tiny element builder. Children are appended as text nodes, never parsed as HTML.
const build = (el, attrs, kids) => {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((c) => c != null && c !== false));
  return el;
};

export const h = (tag, attrs, ...kids) => build(document.createElement(tag), attrs, kids);
export const svg = (tag, attrs, ...kids) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, kids);
// Tamil text of "நெஞ்சு வலி (details)" -> "நெஞ்சு வலி"; English of "A / B" -> "A"
export const shortTa = (s) => String(s || '').split(' (')[0].trim();
export const shortEn = (s) => String(s || '').split(' / ')[0].split(' (')[0].trim();
