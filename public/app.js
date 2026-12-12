// Shared helpers, files coming in, and the start of the app. The canvas is in board.js, the projects screen in projects.js.
import { uid, kindOf, title, study, NONE } from './media.js';
import * as board from './board.js';
import * as projects from './projects.js';

export const $ = s => document.querySelector(s);
// h('div.card', {onclick}, children): text is always text, never markup
export function h(tag, props, ...kids) {
  const [t, ...c] = tag.split('.'), e = document.createElement(t || 'div'); if (c.length) e.className = c.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (v != null) k in e && k !== 'style' && !k.startsWith('aria') ? e[k] = v : e.setAttribute(k === 'ariaLabel' ? 'aria-label' : k, v);
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
}
export const I = { shield: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z', okc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 12l2.5 2.5 4.5-5', ig: 'M7.5 3.5h9a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM17.2 6.8v.01', yt: 'M3 8.5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM10 9.5v5l4.5-2.5z', tt: 'M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.5 2.5 2.5 4.5 5 4.5', back: 'M4.500 5v5h5M5 10a8 8 0 1 1-1 4', fwd: 'M19.500 5v5h-5M19 10a8 8 0 1 0 1 4', vol: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11', mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5', open: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', check: 'M5 12.5l4.500 4.500L19 7.500', cursor: 'M5 4l5.5 15 2.3-6.2L19 10.5z', wave: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4', video: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM10 9.5v5l4.5-2.5z', chart: 'M4 20h16M7 16v-4M12 16V5M17 16V9', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20v-1.5A4.5 4.5 0 0 1 7.500 14h3a4.500 4.500 0 0 1 4.500 4.500V20M16 4.300a3.500 3.500 0 0 1 0 6.400M18 14.300a4.500 4.500 0 0 1 3 4.200V20', bulb: 'M9 17c0-2.500-3-3.800-3-7.500a6 6 0 0 1 12 0c0 3.700-3 5-3 7.500zM9.500 21h5', doc: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h3',
  play: 'M8 5.500v13l10.500-6.500z', pause: 'M9 6v12M15 6v12', disc: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6.500 12A5.500 5.500 0 0 1 12 6.500', trend: 'M3 17l6-6 4 4 8-9M15 6h6v6', flask: 'M9 3h6M10 3v6L4.800 18a2 2 0 0 0 1.700 3h11a2 2 0 0 0 1.700-3L14 9V3M7.500 15h9',
  spark: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 7.500l1.300 3.200 3.200 1.300-3.200 1.300L12 16.500l-1.300-3.200L7.500 12l3.200-1.300z', cutter: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.300 8L20 19M8.300 16L20 5', loop: 'M4 8h15M16 5l3 3-3 3M20 16H5M8 13l-3 3 3 3', mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6', layers: 'M12 3l9 4.500-9 4.500-9-4.500zM3 12l9 4.500 9-4.500M3 16.500L12 21l9-4.500', eq: 'M3 11v2M6 8v8M9 5v14M12 9v6M15 5v14M18 8v8M21 11v2', frames: 'M4 5h4v14H4zM10 5h4v14h-4zM16 5h4v14h-4z', chev: 'M10 7l5 5-5 5', chevUp: 'M6 14l6-6 6 6', chevDown: 'M6 10l6 6 6-6', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', send: 'M12 19V5M6 11l6-6 6 6', find: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', arrowLeft: 'M15 6l-6 6 6 6', grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z', list: 'M5 7h14M5 12h14M5 17h14', lib: 'M4 8h16v11H4zM7 4h10', note: 'M5 5h14v10l-4 4H5zM15 19v-4h4', clip: 'M8 3h8v18H8z', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', minus: 'M5 12h14', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', film: 'M9 7l8 5-8 5z', pen: 'M5 19l1-4L16 5l3 3L9 18z',
  h: 'M6 5v14M14 5v14M6 12h8M18 10l2-1v10', grip: 'M9 6a1.2 1.2 0 1 1 0 .01M15 6a1.2 1.2 0 1 1 0 .01M9 12a1.2 1.2 0 1 1 0 .01M15 12a1.2 1.2 0 1 1 0 .01M9 18a1.2 1.2 0 1 1 0 .01M15 18a1.2 1.2 0 1 1 0 .01',
  eye: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6zM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z',
  eyeOff: 'M3 3l18 18M10.6 10.6a2.3 2.3 0 0 0 3.2 3.2M9.9 5.3A10 10 0 0 1 12 5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.1 4M6.7 6.7A16 16 0 0 0 2.5 12s3.5 6.5 9.5 6.5a10 10 0 0 0 4.2-.9',
  sliders: 'M4 7h6M14 7h6M10 5v4M4 17h10M18 17h2M14 15v4M4 12h3M11 12h9M7 10v4', lock: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4', link: 'M10 14l4-4M8.5 15.5a3.5 3.5 0 0 1 0-5l2-2a3.5 3.5 0 0 1 5 5l-1 1M15.5 8.5a3.5 3.5 0 0 1 0 5l-2 2a3.5 3.5 0 0 1-5-5l1-1', image: 'M4 5h16v14H4zM8.5 9.5a1.1 1.1 0 1 0 0-.01M5 17l4.5-4.5 3.5 3 3-2.5 3 4', gallery: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', file: 'M6 3h8l4 4v14H6zM14 3v4h4', copy: 'M8 8h11v12H8zM5 16H4V4h11v1', format: 'M4 6h16M4 12h10M4 18h14', heading: 'M5 5v14M13 5v14M5 12h8M17 10v9', dna: 'M7 4c0 6 10 10 10 16M17 4c0 6-10 10-10 16M8.5 7h7M8.5 17h7' };
export const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I[n]); s.append(p); return s; };
Object.assign(I, {
  bold: 'M7 5h5.5a3.2 3.2 0 0 1 0 6.4H7zM7 11.4h6.5a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M11 5h6M7 19h6M14 5l-4 14',
  quote: 'M9 9H6.5A1.5 1.5 0 0 0 5 10.5V13h3v3H5.5M18.5 9H16a1.5 1.5 0 0 0-1.5 1.5V13h3v3H15',
  columns: 'M4 5h16v14H4zM12 5v14',
  wide: 'M4 6v12M20 6v12M8 12h8M10.5 9.5L8 12l2.5 2.5M13.5 9.5L16 12l-2.5 2.5',
  more: 'M6 12a1 1 0 1 0 0 .01M12 12a1 1 0 1 0 0 .01M18 12a1 1 0 1 0 0 .01',
  upload: 'M12 15V4M7 9l5-5 5 5M5 18v2h14v-2',
  bookmark: 'M6 4h12v17l-6-4-6 4z',
  external: 'M14 4h6v6M20 4l-9 9M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
  spotify: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM7.5 10.5c3-.9 6.5-.7 9.2.6M8.2 13.5c2.4-.7 5.2-.5 7.4.5M9 16.3c1.8-.5 3.9-.4 5.5.4',
  prev: 'M6 5v14M18 6l-8 6 8 6z',
  next: 'M18 5v14M6 6l8 6-8 6z',
  redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  refresh: 'M20 11a8 8 0 1 0-2 5.3M20 4v7h-7',
  cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.3 8L20 19M8.3 16L20 5',
  text: 'M5 6h14M12 6v13',
  bulb: I.bulb, stop: 'M7 7h10v10H7z', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.01',
});
export const svg = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); return e; };

export const db = await (await fetch('/api/db')).json();
export const put = (kind, v) => fetch(`/api/${kind}/${v.id}`, { method: 'PUT', body: JSON.stringify(v) });
export const api = async (path, body) => { const r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`); return j; };
export const local = {}; // files still uploading play from memory
export const src = id => local[id] || '/files/' + id;

// ---- files in: usable at once, studied and saved in the background
export function take(files) {
  return [...files].map(f => {
    const a = { id: uid(), kind: kindOf(f), name: title(f.name), type: f.type || (kindOf(f) === 'audio' ? 'audio/mpeg' : 'application/octet-stream'), made: Date.now() };
    local[a.id] = URL.createObjectURL(f); db.assets[a.id] = a;
    const store = (x, b) => fetch('/api/files/' + x.id, { method: 'PUT', body: b }).then(r => r.ok ? put('assets', x) : Promise.reject());
    const ready = study(a, f).then(extra => { for (const [c, b] of extra) { local[c.id] = URL.createObjectURL(b); db.assets[c.id] = c; } return extra; });
    const saved = ready.then(x => Promise.all([store(a, f), ...x.map(([c, b]) => store(c, b))]));
    saved.catch(() => a.unsaved = 1);
    return { a, ready, saved };
  });
}
export const main = b => (b.assets || []).map(i => db.assets[i]).find(a => a && a.kind === 'audio');
export const tint = b => { const l = (b.assets || []).map(i => db.assets[i]).filter(a => a && a.color); return (l.find(a => a.kind === 'audio') || l[0] || { color: NONE }).color; };

export function wave(peaks, n, fill) { // n bars in a 0..n*3 by 100 box
  const s = svg('svg', { viewBox: `0 0 ${n * 3} 100`, preserveAspectRatio: 'none', class: 'wv' }), k = (peaks || []).length / n;
  for (let i = 0; i < n; i++) { const v = peaks ? Math.max(.05, ...peaks.slice(i * k | 0, Math.max((i * k | 0) + 1, (i + 1) * k | 0))) * 96 : 8; s.append(svg('rect', { x: i * 3, y: 50 - v / 2, width: 1.6, height: v, style: 'fill:' + fill(i / n) })); }
  return s;
}
export function thumb(a) {
  const t = h('span.th'); if (a.thumb) t.style.backgroundImage = `url("${a.thumb}")`;
  if (a.kind === 'audio') { if (a.thumb) t.classList.add('cov'); t.append(wave(a.peaks, 28, () => a.thumb ? '#fff' : '#0a0a0a')); } if (a.kind === 'file' || a.bad) t.append(h('em', null, a.type.split('/')[1]?.slice(0, 12) || 'File'));
  return t;
}
export function pick(fn, accept = '') { const p = $('#pick'); p.accept = accept; p.value = ''; p.onchange = () => p.files.length && fn([...p.files]); p.click(); }

// ---- start
// samples that arrived without a waveform or colour: work them out once
for (const a of Object.values(db.assets)) if (a.kind !== 'file' && !a.bad && !a.thumb && !(a.kind === 'audio' && a.peaks)) study(a).then(() => { put('assets', a); board.redraw(a.id); });
// files dragged in from the desktop land on the open board
let over = 0; const lit = on => document.body.classList.toggle('over', on);
addEventListener('dragenter', e => { e.preventDefault(); over++; lit(true); }); addEventListener('dragleave', () => { if (--over <= 0) { over = 0; lit(false); } }); addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); over = 0; lit(false); const f = [...e.dataTransfer.files]; if (f.length && !$('#board').hidden && !e.defaultPrevented) board.dropped(f, e.clientX, e.clientY); });
// a link with a project's id (#id) opens its board straight away
const linked = db.boards[location.hash.slice(1)];
linked ? projects.openProject(linked) : projects.show();
