// Artist DNA, expanded: a dark page in the manner of a streaming app's artist page. A photo header, then tabs.
// Each dimension has its own shape (chips, a mood cloud, sliders, a map, a timeline...) instead of a paragraph.
// Shapes come from the artist's brief: Claude's layout of the stored facts, so "our reading". Clicking a tile shows
// the sourced facts behind it. Calendar, logistics and the label's direction are typed in by the team and kept in db.artists.
import { h, icon, db, put } from '../app.js';
// The old research inspector is not part of this app (it was hidden behind SHOW_RESEARCH = false).
const inspector = () => {}, research = async () => null, support = () => ({ facts: [] });
import { identityTiles } from './identity.js';

// the open artist's research, and how to open the inspector; set by artistView
// The research layer (inspector, coverage, insights) runs in the background and feeds the Dots; set true to show it on the page.
const SHOW_RESEARCH = false;
const IN = { R: null, open: () => {} };
const OBJ = { 'Sound & positioning': 'sonic', 'Emotional identity': 'emotional', 'Thematic identity': 'thematic', 'Visual identity': 'visual', 'Public persona': 'persona', 'Brand positioning': 'positioning', 'Cultural identity': 'cultural', 'Brand boundaries': 'guardrails', 'Artist preferences': 'guardrails', 'Reputational sensitivities': 'guardrails', 'Public perception': 'persona', 'Audience profile': 'audience', 'Competitive landscape': 'positioning', 'Collaboration network': 'network', 'Career trajectory': 'trajectory', 'Marketing track record': 'track', 'Catalogue': 'track', 'Commercial performance · live': 'trajectory', 'Content identity': 'visual', 'Strategic direction': 'positioning' };
const top = key => { const o = IN.R?.objectives.find(x => x.key === key); return o && { o, c: o.claims.filter(c => c.level === 'insight' && c.status !== 'rejected').sort((a, b) => (b.status !== 'proposed') - (a.status !== 'proposed') || b.headline - a.headline)[0] }; };

const NO = 'Nothing stored yet.';
const BASIS = { sourced: 'Sourced', inferred: 'Our reading', hypothesis: 'Hypothesis', measured: 'Measured', label: 'From the label' };
const fmt = n => n == null ? '–' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
const initials = n => n.split(/\s+/).filter(w => /^[\p{L}\d]/u.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hue = n => [...n].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
// a face: initials at once, the photo swapped in when the lookup finds one
const faces = new Map(), look = n => faces.get(n) || faces.set(n, fetch('/api/dna/face?n=' + encodeURIComponent(n)).then(r => r.ok ? r.json() : {}).then(r => r.image, () => null)).get(n);
const face = (name, img) => {
  const b = h('b', { style: `background:hsl(${hue(name)} 35% 32%)` }, initials(name)), put = src => { const i = h('img', { alt: '', referrerPolicy: 'no-referrer', src }); i.onload = () => b.replaceWith(i); };
  img ? put(img) : look(name).then(s => s && put(s));
  return h('span.sp-fc', { title: name }, b, h('span', null, name));
};
// genres as cards, the main one larger: a hierarchy instead of a row of equal pills. A genre keeps its colour across artists.
const genres = l => l?.length ? h('div.sp-gn', null, l.map((g, i) => h('span' + (i ? '' : '.main'), { style: `--g:${hue(g.toLowerCase())}` }, i ? '' : h('small', null, 'Main genre'), h('b', null, g)))) : h('p.sp-no', null, NO);
const chips = (l, cls = '') => l?.length ? h('div.sp-ch' + cls, null, l.map(x => h('span', null, x))) : h('p.sp-no', null, NO);
const val = v => typeof v === 'string' ? v : v?.rule ? v.rule : v?.description || (Array.isArray(v) ? v.join(', ') : Object.entries(v || {}).map(([k, x]) => `${k}: ${Array.isArray(x) ? x.join(', ') : x}`).join(' · '));

// a tile: a title and its shape; clicking it opens the facts behind it
function tile(title, span, body, { dims = [], d, basis = 'inferred', note, facts: withFacts = true } = {}) {
  const facts = dims.flatMap(k => d?.dna[k] || []);
  const ev = h('div.sp-ev', { hidden: true }, facts.length ? h('ul', null, facts.map(f => h('li', null, h('span', null, val(f.value)), h('span.sp-fm', null, f.source && (/^https?:/.test(f.source) ? h('a', { href: f.source, target: '_blank', rel: 'noopener noreferrer', onclick: e => e.stopPropagation() }, new URL(f.source).hostname.replace(/^www\./, '')) : h('span', null, f.source)))))) : h('p.sp-no', null, note || 'No stored facts behind this tile.'));
  const t = h('section.sp-t.sp-w' + span, { tabIndex: 0, title: facts.length ? `${facts.length} fact${facts.length > 1 ? 's' : ''} behind this. Click to see them.` : '' },
    h('header', null, h('h4', null, title)), body, ev);
  const key = OBJ[title], T = key && top(key);
  if (T?.c) t.insertBefore(h('p.sp-ins', null, T.c.status === 'corrected' && T.c.labelText ? T.c.labelText : T.c.text, T.c.status === 'approved' || T.c.status === 'corrected' ? h('span.sp-ok', { title: 'Approved by the label' }, '✓') : ''), ev);
  if (T) { t.querySelector('header').append(h('span.sp-cv', { title: `Researched ${T.o.score}%. Click to inspect the evidence.` }, h('i', { style: `--p:${T.o.score}` }))); t.title = 'Click to inspect the research behind this'; }
  const flip = e => { if (e.target.closest('input,textarea,select,button,a')) return; if (key && IN.R) return IN.open(key); ev.hidden = !ev.hidden; t.classList.toggle('sp-open', !ev.hidden); };
  if (!withFacts) { t.removeAttribute('title'); t.removeAttribute('tabindex'); t.classList.add('sp-still'); ev.remove(); return t; } // a tile whose parts are interactive themselves
  t.onclick = flip; t.onkeydown = e => (e.key === 'Enter' || e.key === ' ') && !e.target.closest('input,textarea,select') && (e.preventDefault(), flip(e));
  return t;
}

// the photo's main colours, for the header wash and the visual identity palette
export function palette(src) {
  return new Promise(ok => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
    im.onload = () => { try {
      const c = document.createElement('canvas'), N = 48; c.width = c.height = N; const x = c.getContext('2d'); x.drawImage(im, 0, 0, N, N);
      const px = []; const D = x.getImageData(0, 0, N, N).data; for (let i = 0; i < D.length; i += 4) px.push([D[i], D[i + 1], D[i + 2]]);
      let cs = [0, .3, .6, .9].map(k => px[Math.floor(k * px.length)]);
      for (let it = 0; it < 8; it++) { const g = cs.map(() => [0, 0, 0, 0]); for (const p of px) { let b = 0, bd = 1e9; cs.forEach((c, j) => { const dd = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2; if (dd < bd) { bd = dd; b = j; } }); g[b][0] += p[0]; g[b][1] += p[1]; g[b][2] += p[2]; g[b][3]++; } cs = g.map((s, j) => s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3], s[3]] : cs[j]); }
      cs.sort((a, b) => (b[3] || 0) - (a[3] || 0)); const sat = c => Math.max(...c.slice(0, 3)) - Math.min(...c.slice(0, 3));
      const rgb = c => `rgb(${c.slice(0, 3).map(Math.round).join(',')})`; ok({ colors: cs.map(rgb), accent: rgb(cs.slice().sort((a, b) => sat(b) - sat(a))[0]) });
    } catch { ok(null); } };
    im.onerror = () => ok(null); im.src = src;
  });
}

// a small trend line of the daily values; hovering shows the day and the value
function spark(s, pct) {
  if (!s?.length || s.length < 2) return '';
  const W = 96, H = 28, lo = Math.min(...s.map(x => x.v)), hi = Math.max(...s.map(x => x.v)), X = i => i / (s.length - 1) * W, Y = v => hi === lo ? H / 2 : 3 + (1 - (v - lo) / (hi - lo)) * (H - 6);
  const ns = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const g = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'sp-spk' + (pct > 0 ? ' up' : pct < 0 ? ' dn' : ''), role: 'img', 'aria-label': `Daily values from ${s[0].date} to ${s.at(-1).date}` });
  const dot = el('circle', { r: 3, cx: W, cy: Y(s.at(-1).v) }), tip = h('span.sp-tip', { hidden: true });
  g.append(el('polyline', { points: s.map((x, i) => `${X(i).toFixed(1)},${Y(x.v).toFixed(1)}`).join(' ') }), dot);
  const box = h('span.sp-spw', null, g, tip), day = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  g.onpointermove = e => { const r = g.getBoundingClientRect(), i = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (s.length - 1)); dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(s[i].v)); tip.hidden = false; tip.textContent = `${day(s[i].date)} · ${s[i].v >= 1e6 ? (s[i].v / 1e6).toFixed(2) + "M" : fmt(s[i].v)}`; tip.style.left = X(i) / W * 100 + '%'; };
  g.onpointerleave = () => { tip.hidden = true; dot.setAttribute('cx', W); dot.setAttribute('cy', Y(s.at(-1).v)); };
  return box;
}

// where the positioning statement comes from: a compact summary on hover, the full inspector on click
function why() {
  const pop = h('span.sp-pop', { role: 'tooltip' }, h('span', null, 'Loading the research…'));
  const fill = () => {
    const o = IN.R?.objectives.find(x => x.key === 'positioning'), c = o?.claims.find(x => x.headline && x.status !== 'rejected');
    if (!o) return;
    if (!c) return pop.replaceChildren(h('b', null, 'Not investigated yet'), h('span', null, 'This line comes from the artist brief, not from a positioning investigation.'), h('span.sp-pd', null, 'Click to open the research'));
    const s = support(c, o.claims), st = { proposed: 'Proposed, not reviewed by the label', approved: 'Approved by the label', corrected: 'Corrected by the label', rejected: 'Rejected' }[c.status];
    pop.replaceChildren(h('b', null, st),
      h('span', null, `Supported by ${s.supports} observation${s.supports === 1 ? '' : 's'} from ${s.sources} source${s.sources === 1 ? '' : 's'}${s.contradicts ? `, ${s.contradicts} contradicting` : ''}.`),
      c.verdict && c.status === 'proposed' ? h('span', null, 'Critical review: ' + c.verdict.split(':')[0] + '.') : '',
      h('span', null, `Question researched ${o.score}%. ${o.gaps.length} open question${o.gaps.length === 1 ? '' : 's'}.`),
      h('span.sp-pd', null, 'Click for the evidence'));
  };
  const w = h('span.sp-why', null, h('button.sp-info', { ariaLabel: 'Why this positioning: open the evidence', onclick: e => { e.stopPropagation(); const c = IN.R?.objectives.find(x => x.key === 'positioning')?.claims.find(x => x.headline); IN.open('positioning', c?.id); } }, 'i'), pop);
  w.onmouseenter = fill; return w;
}

export function artistView(d, body, live) {
  const b = d.brief || {}, slug = d.id.replace(/^artist:/, ''), mine = () => (db.artists[slug] ||= { id: slug, events: [], logistics: {}, direction: '' }), keep = () => { clearTimeout(keep.t); keep.t = setTimeout(() => put('artists', mine()), 400); };
  const listeners = live?.reach?.spotify;
  const hero = h('header.sp-hero', null, d.image ? h('img.sp-bg', { src: d.image.replace('/1000x1000-', '/1500x1500-'), alt: '', referrerPolicy: 'no-referrer' }) : '', h('div.sp-sh'),
    h('div.sp-ht', null,
      h('span.sp-k', null, 'Artist DNA'),
      h('h1', null, d.name),
      h('p.sp-pos', null, h('span.sp-stm', null, (d.headline?.text || b.statement || b.positioning || d.summary?.split('. ')[0] || '').replace(/[.]$/, '')), SHOW_RESEARCH ? why() : ''),
      h('dl.sp-kv', null,
        b.stage ? h('div', null, h('dt', null, 'Career stage'), h('dd', null, b.stage), b.scope ? h('small', null, b.scope) : '') : '',
        listeners?.now ? h('div', null, h('dt', null, 'Monthly listeners'), h('dd', null, fmt(listeners.now)), h('small', null, 'Spotify')) : '',
        listeners?.changePct != null ? h('div', null, h('dt', null, 'Audience momentum'), h('dd.sp-mom', null, h('span.sp-tr' + (listeners.changePct > 0 ? '.up' : listeners.changePct < 0 ? '.dn' : ''), null, (listeners.changePct > 0 ? '+' : listeners.changePct < 0 ? '−' : '') + Math.abs(listeners.changePct) + '%'), spark(listeners.series, listeners.changePct)), h('small', null, 'Past 28 days')) : '')));
  // the compact bar that takes over from the big header as you scroll, as on a streaming app's artist page
  const bar = h('div.sp-bar', { 'aria-hidden': 'true' }, d.image ? h('img', { src: d.image, alt: '', referrerPolicy: 'no-referrer' }) : '', h('b', null, d.name), listeners?.now ? h('span', null, `${fmt(listeners.now)} monthly listeners`) : '');
  const page = h('div.sp-page', null, bar, hero);
  requestAnimationFrame(() => { const sc = body.closest('.sp-x'); if (!sc) return; const on = () => { const f = Math.min(1, Math.max(0, (sc.scrollTop - hero.offsetHeight + 160) / 90)); bar.style.opacity = f; bar.style.pointerEvents = f > .5 ? 'auto' : 'none'; hero.querySelector('.sp-ht').style.opacity = 1 - Math.min(1, sc.scrollTop / (hero.offsetHeight * .7)); }; sc.addEventListener('scroll', on, { passive: true }); on(); bar.onclick = () => sc.scrollTo({ top: 0, behavior: 'smooth' }); });
  if (d.image) palette(d.image).then(p => { if (!p) return; page.style.setProperty('--acc', p.accent); body.closest('.sp-x')?.style.setProperty('--acc', p.accent); for (const e of page.querySelectorAll('.sp-pal')) e.replaceChildren(...p.colors.map(c => h('b', { style: `background:${c}`, title: c }))); });

  const T = {
    Identity: () => [
      soundTile(d, b),
      ...(d.identity ? identityTiles(d, { obj, pic, palette }) : []), // Emotion & narrative, Cultural identity, Visual identity, Persona & voice (identity.js)
    ],
    Guardrails: () => guardrailsTile(d),
    'Track record': () => trackTile(d),
    'Seeding & distribution': () => seedTile(d, live),
    Research: () => IN.R ? [h('section.sp-t.sp-w6.sp-cal', null, h('header', null, h('h4', null, 'Research coverage')),
      h('p.ri-note', null, 'How completely each question about this artist has been researched, measured against fixed requirements. It is not the likelihood that a conclusion is right. Click a question to see its evidence and gaps.'),
      h('ul.sp-cov', null, IN.R.objectives.map(o => h('li', { tabIndex: 0, onclick: () => IN.open(o.key), onkeydown: e => e.key === 'Enter' && IN.open(o.key) },
        h('b', null, o.title), h('span.sp-cb', null, h('i', { style: `width:${o.score}%` })), h('em', null, o.score + '%'),
        h('span.sp-cm', null, o.missing.length ? o.missing.filter(m => !/Investigated|Reviewed/.test(m)).slice(0, 2).join(' · ') || (o.missing.includes('Investigated against its questions') ? 'Not investigated yet' : 'Awaiting the label’s review') : 'Complete')))))]
      : [h('p.sp-no', null, 'Loading the research…')],
  };
  const grid = h('div.sp-grid'), tabs = h('nav.sp-tabs', { role: 'tablist' }, Object.keys(T).filter(k => SHOW_RESEARCH || k !== 'Research').map(k => h('button', { role: 'tab', 'aria-selected': false, onclick: () => show(k) }, k)));
  const show = k => { cur = k; for (const t of tabs.children) t.setAttribute('aria-selected', t.textContent === k); grid.replaceChildren(...T[k]()); };
  page.append(tabs, grid, b.madeAt ? '' : h('footer.sp-lg', null, h('span.sp-sp'), h('span', null, 'The brief for this artist hasn’t been written yet, so most tiles are empty.')));
  let cur = 'Identity';
  IN.R = null;
  IN.open = (key, focus) => IN.R && inspector(body.closest('.k-xl') || document.body, d, IN.R, key, { focus, onChange: n => { IN.R = n; const h0 = top('positioning'); if (h0?.c?.headline) page.querySelector('.sp-stm').textContent = (h0.c.status === 'corrected' && h0.c.labelText ? h0.c.labelText : h0.c.text).replace(/[.]$/, ''); show(cur); } });
  if (SHOW_RESEARCH) research(d.id).then(R => { if (!R) return; IN.R = R; show(cur); });
  show('Identity'); return page;
}

function map(m, me) {
  const e = h('div.sp-map', null, h('span.sp-ax.x0', null, m.x[0]), h('span.sp-ax.x1', null, m.x[1]), h('span.sp-ax.y0', null, m.y[0]), h('span.sp-ax.y1', null, m.y[1]));
  for (const p of m.points) e.append(h('b' + (p.name.toLowerCase() === me.toLowerCase() ? '.me' : ''), { style: `left:${p.x}%;bottom:${p.y}%` }, p.name));
  return e;
}

// ---- calendar: what is coming up, typed in by the team
const KINDS = ['Release', 'Show', 'TV and radio', 'Shoot', 'Press', 'Travel', 'Other'];
function calendar(mine, keep) {
  const wrap = h('section.sp-t.sp-w6.sp-cal'), today = new Date().toISOString().slice(0, 10);
  const draw = () => {
    const l = (mine().events || []).slice().sort((a, b) => a.date.localeCompare(b.date)), next = l.filter(e => e.date >= today), past = l.filter(e => e.date < today).reverse();
    const months = [...Array(6)].map((_, k) => { const t = new Date(); t.setDate(1); t.setMonth(t.getMonth() + k); return t; });
    const strip = h('div.sp-mo', null, months.map(m => { const key = m.toISOString().slice(0, 7), n = next.filter(e => e.date.startsWith(key)); return h('div', null, h('b', null, m.toLocaleString(undefined, { month: 'short' })), h('span', null, n.map(e => h('i.k-' + KINDS.indexOf(e.kind), { title: `${e.date} · ${e.title}` })))); }));
    const row = e => h('li', null, h('time', null, new Date(e.date + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: e.date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })), h('em.k-' + KINDS.indexOf(e.kind), null, e.kind), h('span', null, h('b', null, e.title), e.place ? h('span', null, e.place) : ''), h('button.sp-x', { ariaLabel: 'Remove ' + e.title, onclick: () => { mine().events = mine().events.filter(x => x !== e); keep(); draw(); } }, icon('x')));
    const f = { date: h('input', { type: 'date', value: today, ariaLabel: 'Date' }), kind: h('select', { ariaLabel: 'Kind' }, KINDS.map(k => h('option', null, k))), title: h('input', { placeholder: 'What: single out, Untold set, video shoot', ariaLabel: 'What' }), place: h('input', { placeholder: 'Where (optional)', ariaLabel: 'Where' }) };
    const add = h('form.sp-add', { onsubmit: e => { e.preventDefault(); if (!f.title.value.trim()) return f.title.focus(); (mine().events ||= []).push({ id: crypto.randomUUID(), date: f.date.value || today, kind: f.kind.value, title: f.title.value.trim().slice(0, 120), place: f.place.value.trim().slice(0, 80) }); keep(); draw(); } }, f.date, f.kind, f.title, f.place, h('button.sp-btn', { type: 'submit' }, 'Add'));
    wrap.replaceChildren(h('header', null, h('h4', null, 'Calendar'), h('i.sp-d.label', { title: 'From the label' })), strip, add,
      next.length ? h('ul.sp-ev2', null, next.map(row)) : h('p.sp-no', null, 'Nothing coming up. Add releases, shows, shoots and press days so the Dots plan around them.'),
      past.length ? h('details', null, h('summary', null, `${past.length} past`), h('ul.sp-ev2.past', null, past.map(row))) : '');
  };
  draw(); return wrap;
}

// ---- logistics: who to call, where they are, what a shoot needs, who approves
const LOG = [
  ['Team', [['manager', 'Manager', 'Name, phone or email'], ['booking', 'Booking agent', 'Name, phone or email'], ['pr', 'PR', 'Name, phone or email'], ['ar', 'A&R at the label', 'Name']]],
  ['Base and travel', [['base', 'Based in', 'City'], ['languages', 'Languages for content', 'Romanian, English, Spanish…'], ['travel', 'Travel notes', 'Passport, visas, preferred airports…', 1]]],
  ['Availability', [['availability', 'Busy or blocked', 'Tour dates, holidays, studio blocks…', 1], ['notice', 'Notice needed for a shoot', 'e.g. two weeks']]],
  ['Shoot needs', [['styling', 'Styling, hair and make-up', 'Who, and what they need', 1], ['rider', 'On-set requirements', 'Dressing room, catering, security…', 1]]],
  ['Rights and approvals', [['approver', 'Who approves content', 'Name, and how long it takes'], ['likeness', 'Use of image and likeness', 'What needs approval', 1], ['sync', 'Music and sync clearances', 'Samples, features, publishers to clear', 1]]],
];
function logistics(mine, keep) {
  const L = () => (mine().logistics ||= {});
  return LOG.map(([title, fields], i) => form(tile(title, i === 0 ? 6 : 3, h('div.sp-fs', null, fields.map(([k, label, ph, long]) => h('label.sp-f', null, h('span', null, label), h(long ? 'textarea' : 'input', { rows: long ? 2 : undefined, placeholder: ph, value: L()[k] || '', oninput: e => { L()[k] = e.target.value.slice(0, 600); keep(); } })))), { basis: 'label', note: 'Typed in by the team. Kept on this computer only.' })));
}
function form(t) { t.onclick = t.onkeydown = null; t.tabIndex = -1; t.classList.add('sp-cal'); t.title = 'Typed in by the team. Kept on this computer only.'; return t;
}

// ---- Sound & positioning: what they sound like, where it belongs commercially, and what music to learn from.
// Every genre, context, artist and era is an object: hover explains it; click opens it with things to do (listen, ask
// Byte, put it on the board); drag it onto the board to make a note there (a context also sets Byte researching it).
const send = (act, o, at) => dispatchEvent(new CustomEvent('hitlab:object', { detail: { act, title: o.name, text: o.note, ask: o.ask, research: !!o.research, ...at } }));

// one shared preview player: a 30-second Deezer preview, looked up when first played and never stored
const AUD = new Audio(); let playing = null;
export const previews = new Map(), clip = (a, t) => { const k = a + '|' + (t || ''); return previews.get(k) || previews.set(k, fetch(`/api/dna/preview?a=${encodeURIComponent(a)}${t ? '&t=' + encodeURIComponent(t) : ''}`).then(r => r.ok ? r.json() : null, () => null)).get(k); };
export const photos = new Map(), pic = q => photos.get(q) || photos.set(q, fetch('/api/dna/photo?q=' + encodeURIComponent(q)).then(r => r.ok ? r.json() : null, () => null)).get(q);
AUD.ontimeupdate = () => { if (!playing) return; if (!playing.el.isConnected) return stop(); playing.el.style.setProperty('--p', (AUD.currentTime / (AUD.duration || 30) * 100).toFixed(1) + '%'); };
AUD.onended = () => stop();
const label = b => b.classList.contains('so-b') ? (b.dataset.l || 'Listen') : '';
export function stopPreview() { AUD.pause(); if (playing) { playing.el.classList.remove('on'); playing.el.style.removeProperty('--p'); playing.btn.replaceChildren(icon('play'), label(playing.btn)); playing.btn.ariaLabel = 'Play ' + playing.name; } playing = null; }
const stop = stopPreview;
export function playPreview(el, btn, p, name) {
  if (playing?.el === el) return stop(); stop(); if (!p?.preview) return;
  playing = { el, btn, name }; el.classList.add('on'); btn.replaceChildren(icon('pause'), btn.classList.contains('so-b') ? 'Pause' : ''); btn.ariaLabel = 'Pause ' + name; AUD.src = p.preview; AUD.play().catch(stop);
}
const play = playPreview;
// a song row for inside a card: the play button appears once the song's preview is found; otherwise the row says so
const song = (artist, title, note, get) => {
  const r = h('div.so-sr.wait', null, h('span.so-pb.na'), h('span', null, h('b', null, title || 'Best-known song'), h('small', null, note || artist)));
  (get ? get() : clip(artist, title)).then(p => {
    r.classList.remove('wait');
    if (!p?.preview) { r.classList.add('na'); r.querySelector('small').textContent = (note || artist) + ' · no preview available'; return; }
    const b = h('button.so-pb', { ariaLabel: 'Play ' + p.title, onclick: e => { e.stopPropagation(); play(r, b, p, p.title); } }, icon('play'));
    r.firstChild.replaceWith(b); if (!title) r.querySelector('b').textContent = p.title;
  });
  return r;
};

// the object card: a peek on hover, opened with more and with actions on click
let pop = null, pinned = false, hideT, dragged = false;
export function closePop() { clearTimeout(hideT); pop?.remove(); pop = null; pinned = false; }
addEventListener('pointerdown', e => { if (pop && pinned && !pop.contains(e.target) && !e.target.closest('.so-o')) closePop(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { e.stopImmediatePropagation(); closePop(); } }, true);
function card(at, o, pin) {
  clearTimeout(hideT); if (pop && pinned && !pin) return; pop?.remove();
  const done = b => { b.replaceChildren(icon('check'), 'On the board'); b.disabled = true; };
  pop = h('div.so-pop' + (pin ? '.pin' : '') + (pin && o.wide ? '.wide' : ''), { role: pin ? 'dialog' : 'tooltip', ariaLabel: o.name, onpointerenter: () => clearTimeout(hideT), onpointerleave: () => !pinned && (hideT = setTimeout(closePop, 150)) },
    h('div.so-ph', null, o.img ? h('img', { alt: '', referrerPolicy: 'no-referrer', src: o.img, className: o.round ? 'r' : '' }) : '', h('div', null, h('small', null, o.kind), h('b', null, o.name))),
    o.badge ? h('span.so-bd.' + o.badge, null, o.badge === 'observed' ? 'Observed' : 'Suggested') : '',
    o.why ? h('p', null, o.why) : '',
    pin ? [
      ...(o.sections || []).filter(s => s[1]).map(([k, v]) => h('div.so-sec', null, h('h6', null, k), h('p', null, v))),
      o.songs?.length ? h('div.so-sec', null, h('h6', null, o.songsTitle || 'Listen'), h('div.so-sl', null, o.songs.map(s => song(...s)))) : '',
      o.extra ? o.extra() : '',
      o.credit ? h('p.so-cr', null, 'Photo: ', h('a', { href: o.credit.page, target: '_blank', rel: 'noopener noreferrer' }, o.credit.credit), ' · ' + o.credit.licence) : '',
      h('div.so-ac', null,
        h('button.so-b', { onclick: () => { closePop(); send('byte', o); } }, icon('spark'), o.research ? 'Research with Byte' : 'Ask Byte'),
        h('button.so-b', { onclick: e => { send('board', o); done(e.currentTarget); } }, icon('plus'), 'Add to board'))]
      : h('p.so-hint', null, 'Click to open · drag onto the board (Esc cancels)'));
  pinned = !!pin; (at.closest('.k-xl') || document.body).append(pop);
  const r = at.getBoundingClientRect(), w = pop.offsetWidth, hh = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
  pop.style.top = Math.max(8, r.bottom + 8 + hh > innerHeight - 8 ? r.top - hh - 8 : r.bottom + 8) + 'px';
}
// make an element an object: hover, click, keyboard, and drag onto the board
export const obj = (el, o) => {
  el.classList.add('so-o'); el.tabIndex = 0; el.setAttribute('role', 'button'); el.ariaLabel = `${o.name}, ${o.kind}`;
  el.onpointerenter = () => !pinned && !document.querySelector('.so-ghost') && (hideT = setTimeout(() => card(el, o), 300));
  el.onpointerleave = () => { clearTimeout(hideT); if (!pinned) hideT = setTimeout(closePop, 150); };
  el.onclick = e => { e.stopPropagation(); if (dragged) return (dragged = false); if (e.target.closest('.so-pb,.so-play')) return; card(el, o, true); };
  el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); card(el, o, true); } };
  el.onpointerdown = e => {
    if (e.button || e.target.closest('button')) return; const x0 = e.clientX, y0 = e.clientY, layer = el.closest('.k-xl'); let g = null, off = false;
    const esc = k => { if (k.key === 'Escape' && g) { k.stopImmediatePropagation(); off = true; g.remove(); layer?.classList.remove('so-drag'); } }; addEventListener('keydown', esc, true);
    el.setPointerCapture(e.pointerId);
    el.onpointermove = m => {
      if (!g && Math.hypot(m.clientX - x0, m.clientY - y0) > 6) { closePop(); g = h('div.so-ghost', null, o.img ? h('img', { alt: '', src: o.img, referrerPolicy: 'no-referrer' }) : '', h('span', null, o.name)); document.body.append(g); layer?.classList.add('so-drag'); }
      if (g) { g.style.left = m.clientX + 'px'; g.style.top = m.clientY + 'px'; }
    };
    el.onpointerup = el.onpointercancel = m => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null; removeEventListener('keydown', esc, true); if (!g) return; g.remove(); layer?.classList.remove('so-drag'); dragged = true; setTimeout(() => (dragged = false), 0);
      if (m.type === 'pointerup' && !off) send('drop', o, { x: m.clientX, y: m.clientY }); // the page is faded while dragging, so a drop anywhere lands on the board; Escape cancels
    };
  };
  return el;
};

function soundTile(d, b) {
  const s = d.sound, A = d.name;
  if (!s?.signature?.tagline) return tile('Sound & positioning', 3, h('div', null, genres(b.genres), b.soundsLike?.length ? [h('p.sp-sub', null, 'Sounds like'), h('div.sp-fcs', null, b.soundsLike.map(n => face(n)))] : ''), { dims: ['artistic_identity'], d });
  // a fixed set of saturated hues: rust for the signature, then crimson, violet, teal, green, blue for the genres
  const g = s.genres, gh = x => hue(x.toLowerCase()), PAL = [14, 345, 280, 172, 145, 215];
  const genre = (x, i) => { const [, main, sub] = /^(.*?)\s*(?:\((.*)\))?$/.exec(x.name);
    return obj(h('div.so-gb', { style: `--g:${PAL[(i % 5) + 1]}` }, h('b', null, main), sub ? h('small', null, sub) : ''), { name: x.name, kind: 'Genre', why: x.why,
      note: `${A} · genre: ${x.name}. ${x.why}`, ask: `For ${A}: which playlists, creators and content formats work for ${x.name}, and how should the campaign use it?` }); };
  const sig = obj(h('div.so-sg', { style: `--g:${PAL[0]}` }, h('small', null, 'Signature sound'), h('b', null, s.signature.label), h('p', null, s.signature.tagline)),
    { name: s.signature.label, kind: 'Signature sound', why: s.signature.description, note: `${A} · signature sound: ${s.signature.label}. ${s.signature.description}`, ask: `For ${A}: how should the campaign express the "${s.signature.label}" sound in content? ${s.signature.description}` });
  const hero = h('div.so-hero', null, sig, g.slice(0, 2).map((x, i) => genre(x, i)), g.length > 2 ? h('div.so-gw', null, g.slice(2).map((x, i) => genre(x, i + 2))) : '');

  // listening contexts: landscape photos with the name on the image
  const ctx = c => {
    const o = { name: c.name, kind: 'Listening context', badge: c.evidence, why: c.why, sections: [[c.evidence === 'observed' ? 'Evidence' : 'Why we suggest it', c.basis]], songs: c.songs.map(t => [A, t]), songsTitle: 'Songs that fit',
      research: true, note: `${A} · listening context: ${c.name} (${c.evidence}). ${c.why}`, ask: `Research the "${c.name}" listening context for ${A}: ${c.why} ${c.evidence === 'observed' ? 'Evidence: ' : 'Not yet observed; rests on: '}${c.basis} What content, creators and partnerships fit it, and what would confirm it?` };
    const el = h('div.so-cx', { style: `--g:${gh(c.name)}` }, h('b', null, c.name)); // observed or suggested shows in its card, not on the photo
    pic(c.photo || c.name).then(p => { if (!p) return; el.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
    return obj(el, o);
  };

  const KIND = { sound: 'Sounds similar', audience: 'Shares listeners', positioning: 'Similar position' };
  const person = (x, k) => { const f = face(x.name); f.append(h('small', null, x.tag)); return obj(f, { name: x.name, kind: KIND[k], why: x.why, wide: true, round: true, get img() { return f.querySelector('img')?.src; },
    sections: [['Similar', x.similar], ['Different', x.different], ['Use it for', x.use]],
    songs: [[x.name, x.song, x.name], ...(x.ours ? [[A, x.ours, `${A} · ours`]] : [])], songsTitle: 'Compare by ear',
    note: `${A} · comparable artist (${KIND[k].toLowerCase()}): ${x.name}. ${x.why}`, ask: `Compare ${x.name} with ${A} (${KIND[k].toLowerCase()}): ${x.why} Which of ${x.name}'s campaigns and content formats are precedents we could use for ${A}?` }); };
  const tabsOf = Object.keys(KIND).filter(k => s[k]?.length);
  const row = h('div.so-ppl'), seg = h('div.so-seg', { role: 'tablist', ariaLabel: 'Kind of similarity' });
  const pick = k => { closePop(); seg.querySelectorAll('button').forEach(x => x.ariaSelected = String(x.dataset.k === k)); row.replaceChildren(...s[k].map(x => person(x, k))); };
  seg.append(...tabsOf.map(k => h('button', { role: 'tab', 'data-k': k, onclick: e => { e.stopPropagation(); pick(k); } }, { sound: 'Sound', audience: 'Audience', positioning: 'Positioning' }[k])));
  if (tabsOf.length) pick(tabsOf[0]);

  // evolution: small covers of releases from each era (each era its own record), on a timeline
  const eras = s.eras || [], cvs = [];
  const era = (e, i) => {
    const cv = h('div.so-ec', { style: `--g:${gh(e.title)}` }), btn = h('button.so-play', { ariaLabel: 'Play ' + (e.track || e.title) }, icon('play')); cvs[i] = cv;
    const o = { name: e.title, kind: e.years, why: e.description, sections: [['Sound', e.sound]], songs: [], songsTitle: 'Listen',
      note: `${A} · ${e.years}, ${e.title}: ${e.sound}. ${e.description}`, ask: `For ${A}: what did the ${e.years} "${e.title}" era (${e.sound}) teach us about marketing, and what from it could we bring back? ${e.description}` };
    cv.o = o; cv.btn = btn; return obj(h('div.so-er', null, cv, h('b', null, e.title), h('small', null, e.years)), o);
  };
  const eraEls = eras.map(era), used = new Set(), base = t => t.toLowerCase().replace(/\(.*?\)|#\w+|pt\.?\s*\d+|[^a-z0-9 ]/g, '').trim();
  let lists = [];
  Promise.all(eras.map(e => fetch(`/api/dna/eras?a=${encodeURIComponent(A)}&y=${encodeURIComponent(e.years)}`).then(r => r.ok ? r.json() : [], () => []))).then(ls => (lists = ls).forEach((l, i) => {
    const c = l.find(x => !used.has(base(x.title))); if (!c) return; used.add(base(c.title));
    cvs[i].prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: c.cover, title: `${c.title} (${c.year})` })); cvs[i].o.img = c.cover; cvs[i].o.sections.push(['Release from the era', `${c.title}, ${c.year}`]);
  })).then(() => eras.forEach(async (e, i) => {
    // the cover's play button plays the era's representative song, or else a song from the release on the cover
    const cv = cvs[i], rel = cv.o.sections.find(x => x[0] === 'Release from the era'), id = lists[i]?.find(x => rel && rel[1].startsWith(x.title))?.id;
    let p = e.track ? await clip(A, e.track) : null, from = p?.preview ? 'Representative song' : '';
    if (!p?.preview && id) { p = await fetch('/api/dna/album?id=' + id).then(r => r.ok ? r.json() : null, () => null); from = p?.preview ? 'From ' + rel[1] : ''; }
    if (!p?.preview) return;
    cv.btn.ariaLabel = 'Play ' + p.title; cv.btn.title = p.title; cv.btn.onclick = x => { x.stopPropagation(); play(cv, cv.btn, p, p.title); }; cv.append(cv.btn);
    cv.o.songs = [[A, p.title, from, () => Promise.resolve(p)]];
  }));
  const timeline = h('div.so-tl', null, eras.map((_, i) => h('i' + (i === eras.length - 1 ? '.now' : ''))));

  const t = tile('Sound & positioning', 6, h('div.so', null,
    h('div.so-row', null, h('div.so-s', null, h('h5', null, 'Sound and genres'), hero), s.contexts.length ? h('div.so-s', null, h('h5', null, 'Listening contexts'), h('div.so-cxs', null, s.contexts.map(ctx))) : h('div')),
    h('div.so-row.so-ln', null,
      tabsOf.length ? h('div.so-s', null, h('div.so-hd', null, h('h5', null, 'Comparable artists'), seg), row) : h('div'),
      eras.length ? h('div.so-s', null, h('h5', null, 'Evolution of sound'), h('div.so-ev', { style: `--n:${eras.length}` }, timeline, h('div.so-ers', null, eraEls))) : h('div')),
    s.continuity?.length ? h('p.so-ct.so-ln', null, h('span', null, 'Constant across eras'), h('b', null, s.continuity.join(' · '))) : ''), { d, facts: false });
  return t;
}
// ---- Guardrails, Track record, Seeding & distribution: the marketing playbook. Stated rules, observed or inferred
// preferences and our suggestions stay apart: only stated rules are unmarked, the others say what they are.
const GK = { rule: ['Stated rule', ''], preference: ['Preference', 'Preference: observed or inferred from the artist. Not a rule until the label confirms it.'], suggested: ['Suggested', 'Suggested: our recommendation, not the artist’s or label’s.'] };
function guardrailsTile(d) {
  const g = d.playbook?.guardrails, A = d.name;
  if (!g) return [tile('Creative guardrails', 6, h('p.sp-no', null, 'The playbook for this artist hasn’t been written yet.'), { d, facts: false })];
  const line = (x, side) => obj(h('li.gr-l', null, h('span', null, x.text), x.kind !== 'rule' ? h('em.gr-k', null, GK[x.kind][0]) : ''),
    { name: x.text, kind: GK[x.kind][0] + ' · ' + side, why: x.basis, sections: x.kind === 'rule' ? [] : [['How binding', GK[x.kind][1]]],
      note: `${A} · guardrail (${GK[x.kind][0].toLowerCase()}): ${x.text} ${x.basis}`, ask: `For ${A}: how should campaign content apply this ${GK[x.kind][0].toLowerCase()}: "${x.text}"? Basis: ${x.basis}` });
  return [tile('Creative guardrails', 6, h('div.pbk.grd', null,
    h('div.gr-c', null, h('h5', null, icon('okc'), 'Encourage'), h('ul', null, g.encourage.map(x => line(x, 'Encourage')))),
    h('div.gr-c.no', null, h('h5', null, icon('shield'), 'Restrictions'), h('ul', null, g.restrict.map(x => line(x, 'Restriction')))),
    g.preferences.length ? h('div.gr-p', null, h('h6', null, 'Artist preferences & approvals'), h('ul', null, g.preferences.map(x => line(x, 'Preferences & approvals')))) : '',
    h('p.gr-n', null, 'Unmarked lines are stated rules. Preference: observed or inferred, not binding until the label confirms it. Suggested: our recommendation.')), { d, facts: false })];
}

const TPAL = [14, 280, 172, 215, 345];
function trackTile(d) {
  const P = d.playbook?.precedents || [], AP = d.playbook?.approaches || [], A = d.name;
  if (!P.length) return [tile('Marketing track record', 6, h('p.sp-no', null, 'No marketing precedents recorded for this artist yet.'), { d, facts: false })];
  // each precedent's recurring approach (the approach's reasoning names the precedents it recurs in), for its colour
  const flat = t => t.toLowerCase().replace(/[‘’'"“”]/g, '');
  const apOf = x => AP.findIndex(a => flat(a.why).includes(flat(x.title)) || (x.song && flat(a.why).includes(flat(x.song))));
  const hue = x => { const k = apOf(x); return k < 0 ? 215 : TPAL[k % TPAL.length]; };
  const cards = [], objs = [];
  const prec = (x, i) => {
    const k = apOf(x), tag = k >= 0 ? h('span.tr-tag', null, AP[k].name) : '';
    const im = h('div.tr-im', { style: `--g:${hue(x)}` }, tag), el = h('div.tr-c', { style: `--g:${hue(x)}` }, im, h('div.tr-b', null, h('small', null, x.period), h('b', null, x.title), h('strong', null, x.mechanism), h('p', null, x.summary)));
    cards[i] = el;
    const o = { name: x.title, kind: `${x.period} · ${x.mechanism}`, why: x.summary, wide: true, research: false,
      sections: [['What was done', x.strategy], ['Promotional content', x.content], ['Observed afterwards', x.performance], ['What audiences made', x.ugc], ['Reusable mechanism', x.reusable],
        ['Evidence', x.evidence === 'documented' ? 'Described by sources. What followed is not proof the tactic caused it.' : 'Pieced together from several facts, so details may be incomplete. What followed is not proof the tactic caused it.']],
      songs: [], songsTitle: 'The song',
      note: `${A} · precedent: ${x.title} (${x.period}), ${x.mechanism}. ${x.strategy} Reusable: ${x.reusable}`,
      ask: `For ${A}'s next song: how could we reuse the "${x.mechanism}" mechanism from ${x.title} (${x.period}) in short-form content and creator seeding? What was done: ${x.strategy} ${x.reusable}` };
    if (x.song) clip(A, x.song).then(p => {
      if (p?.cover) { im.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.cover, loading: 'lazy' })); o.img = p.cover; }
      if (!p?.preview) return; o.songs = [[A, p.title, 'The song it promoted', () => Promise.resolve(p)]];
      const b = h('button.so-play', { ariaLabel: 'Play ' + p.title, title: p.title, onclick: e => { e.stopPropagation(); play(im, b, p, p.title); } }, icon('play')); im.append(b);
    });
    else if (x.photo) pic(x.photo).then(p => p || pic('recording studio')).then(p => { if (!p) return; im.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
    objs[i] = o; return obj(el, o);
  };
  const n = x => P.filter(p => flat(x.why).includes(flat(p.title)) || (p.song && flat(x.why).includes(flat(p.song)))).length;
  const appr = (x, i) => obj(h('div.tr-a', { style: `--g:${TPAL[i % TPAL.length]}` }, h('small', null, n(x) ? `${n(x)} precedent${n(x) > 1 ? 's' : ''}` : 'Recurring'), h('b', null, x.name), h('p', null, x.why.replace(/^It recurs in /, 'Seen in '))), { name: x.name, kind: 'Recurring approach', why: x.why,
    note: `${A} · recurring marketing approach: ${x.name}. ${x.why}`, ask: `For ${A}: should the next campaign use "${x.name}" again, and in what short-form form? ${x.why}` });
  const list = h('div.tr-cs', null, P.map(prec));
  // the career timeline: when each precedent happened (a span for a period, a dot per year for "2012 and 2025")
  const yrs = x => (String(x.period).match(/(19|20)\d\d/g) || []).map(Number), span = x => /[–-]/.test(x.period) && !/ and /.test(x.period);
  const all = P.flatMap(yrs), now = new Date().getFullYear(), y0 = all.length ? Math.min(...all) : now, y1 = Math.max(now, ...all), X = y => (y - y0) / Math.max(1, y1 - y0) * 100;
  const focusCard = i => { cards[i]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' }); cards.forEach((c, j) => c?.classList.toggle('hl', j === i)); };
  const marks = P.flatMap((x, i) => { const ys = yrs(x); if (!ys.length) return [];
    const on = { onpointerenter: () => cards.forEach((c, j) => c?.classList.toggle('hl', j === i)), onpointerleave: () => cards.forEach(c => c?.classList.remove('hl')), onclick: () => focusCard(i) };
    const lab = h('span.tr-tl-l' + (X(ys[0]) > 75 ? '.end' : ''), { style: `left:${X(ys[0])}%;--r:${i % 2}` }, x.title);
    return [lab, ...(span(x) && ys.length > 1 ? [h('button.tr-tl-r', { ...on, ariaLabel: x.title + ', ' + x.period, title: x.title + ' · ' + x.period, style: `left:${X(ys[0])}%;width:max(10px,${X(ys.at(-1)) - X(ys[0])}%);--g:${hue(x)}` })]
      : ys.map(y => h('button.tr-tl-d', { ...on, ariaLabel: x.title + ', ' + y, title: x.title + ' · ' + y, style: `left:${X(y)}%;--g:${hue(x)}` })))]; });
  const ticks = [...new Set([y0, ...Array.from({ length: 20 }, (_, k) => Math.ceil(y0 / 5) * 5 + k * 5).filter(y => y > y0 + 1 && y < y1 - 1), y1])];
  const timeline = all.length ? h('div.tr-tl', { role: 'group', ariaLabel: 'Precedents over the career, ' + y0 + ' to ' + y1 }, h('div.tr-tl-a'), ...marks, ...ticks.map(y => h('small.tr-tl-t', { style: `left:${X(y)}%` }, y))) : '';
  // what carries over: each precedent's reusable mechanism, as the takeaway to plan from
  const carry = P.filter(x => x.reusable).map(x => { const i = P.indexOf(x);
    return obj(h('div.tr-r', { style: `--g:${hue(x)}` }, h('small', null, x.title + ' · ' + x.period), h('p', null, x.reusable)), { ...objs[i], name: 'Reusable: ' + x.title }); });
  return [tile('Marketing track record', 6, h('div.pbk', null,
    h('div.so-s', null, h('h5', null, 'Campaigns & creative precedents'), timeline, list),
    carry.length ? h('div.so-s.so-ln', null, h('h5', null, 'What carries over'), h('div.tr-rs', null, carry)) : '',
    AP.length ? h('div.so-s.so-ln', null, h('h5', null, 'Recurring marketing approaches'), h('div.tr-as', null, AP.map(appr))) : '',
    h('p.gr-n', null, 'Past campaigns to reason from by analogy. A song doing well afterwards does not show that the tactic caused it.')), { d, facts: false })];
}

const CHECK = 'Content style, audience fit, songs they have used, typical reach and engagement, whether their videos get recreated, any existing relationship with the label, cost and availability.';
function seedTile(d, live) {
  const pb = d.playbook || {}, A = d.name, E = pb.ecosystems || [], R = pb.relationships || [];
  const eco = (x, i) => {
    const im = h('div.sd-im'), el = h('div.sd-c', { style: `--g:${[300, 24, 205][i % 3]}` }, im, h('div.sd-b', null, h('b', null, x.name), h('span', null, x.focus)),
      x.formats?.length ? h('ul.sd-f', null, x.formats.slice(0, 3).map(t => h('li', null, t))) : '');
    const o = { name: x.name, kind: 'Creator ecosystem · suggested', why: x.why, research: true, wide: true,
      sections: [['Formats they could make', x.formats.join(' · ')], ['Why audiences might recreate it', x.ugc], ['What to check for each creator', CHECK]],
      note: `${A} · creator ecosystem: ${x.name} (${x.focus}). ${x.why} Formats: ${x.formats.join(', ')}.`,
      ask: `Find ${x.name.toLowerCase()} (${x.focus}) who could seed ${A}'s next song. ${x.why} For each, check: ${CHECK}` };
    pic(x.photo || x.name).then(p => p || pic('smartphone filming video')).then(p => { if (!p) return; im.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
    return obj(el, o);
  };
  const rel = x => { const f = face(x.name); f.append(h('small', null, x.song ? '‘' + x.song + '’' : x.relation.replace(/\s*\(.*$/, '')));
    return obj(f, { name: x.name, kind: x.relation, why: x.why, round: true, get img() { return f.querySelector('img')?.src; }, songs: x.song ? [[A, x.song, 'Together']] : [], songsTitle: 'Shared song',
      note: `${A} · relationship: ${x.name} (${x.relation}). ${x.why}`, ask: `For ${A}'s next song: could ${x.name} (${x.relation}) help distribute it, and how? ${x.why}` }); };
  const CH = [['youtube', 'YouTube', 'yt'], ['instagram', 'Instagram', 'ig'], ['tiktok', 'TikTok', 'tt'], ['spotify', 'Spotify listeners', 'music']].filter(([k]) => live?.reach?.[k]?.now);
  return [tile('Seeding & distribution', 6, h('div.pbk', null,
    E.length ? h('div.so-s', null, h('h5', null, 'Creator ecosystems'), h('div.sd-cs', null, E.map(eco))) : '',
    R.length ? h('div.so-s.so-ln', null, h('h5', null, 'Existing relationships'), h('div.so-ppl.sd-ppl', null, R.map(rel))) : '',
    h('div.so-s.so-ln', null, h('h5', null, 'Owned channels'), CH.length ? [h('ul.sd-ch', null, CH.map(([k, n, ic]) => { const r = live.reach[k], p = r.changePct;
      return h('li', null, icon(ic), h('span', null, n), r.series?.length > 1 ? spark(r.series, p) : h('i'), p != null ? h('em.sp-tr' + (p > 0 ? '.up' : p < 0 ? '.dn' : ''), { title: 'Change over the past 28 days' }, (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%') : h('em'), h('b', null, fmt(r.now))); })), h('p.gr-n', null, 'Past 28 days. Source: www.soundcharts.com · live, not stored.')] : h('p.sp-no', null, 'Live channel data unavailable.'))), { d, facts: false })];
}
