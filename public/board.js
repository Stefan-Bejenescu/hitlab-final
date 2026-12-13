// The canvas: pan, zoom, move, resize, link and edit cards; audio players; the library; the right-click menu;
// the sidebar of instruments; and the Dots, who sit in the top bar and work on the board through the server.
import { $, h, icon, svg, db, put, api, src, take, wave, thumb, main, tint, pick } from './app.js';
import { uid, time, NONE } from './media.js';
import { FAMILIES, STAGES, tool } from './tools.js';
import * as cards from './cards.js';
import * as projects from './projects.js';
import { DOTS, seats, subscribe, ask } from './dots.js';
import { chatView } from './chat.js';
import { ideaCard, openIdea, ideaChanged, closeIdea, blankIdea } from './idea.js';
import { openSongDna } from './dnaview.js';
import { openWiki } from './wiki.js';
import { closeAllWorkspaces } from './nav.js';

let B = null, V = { x: 0, y: 0, z: 1 }, sel = null, selLink = null, hoverLink = null, past = [], els = {}, world, links, endsEl, panel = null, tab = 'This board', timer, chat = null, flyout = null, menu = null;
const audio = new Audio(); let playing = null;
const root = document.getElementById('board');
const by = id => B.items.find(i => i.id === id), solid = () => B.items.filter(i => i.t !== 'link');
const A = i => db.assets[i.a] || { name: 'Missing file', color: NONE, type: '/' };
const SOUND = new Set(['song', 'part']);
const toW = (x, y) => [(x - V.x) / V.z, (y - V.y) / V.z], toS = (x, y) => [x * V.z + V.x, y * V.z + V.y];

// ---- saving. The server merges what a Dot added meanwhile, so a save never loses a Dot's card.
// The page keeps the revision it last read from the server. After a save that merged a Dot's newer cards it must not take
// the new revision, or its next save (still without those cards) would read as "the person removed them".
// Deletions are explicit: the page names the cards the person removed since it last synced (`known`), and the server
// deletes only those. A card the page never saw (a Dot's, just made) can never be erased by a save from this page.
let saving = Promise.resolve(), dirty = false, known = new Set();
const sync = b => { known = new Set(b.items.map(i => i.id)); };
function save() { clearTimeout(timer); const b = B; b.edited = Date.now(); dirty = true; timer = setTimeout(() => saveNow(b), 250); }
function saveNow(b = B) {
  clearTimeout(timer); if (!b) return saving; dirty = false;
  return saving = saving.then(() => {
    const ids = new Set(b.items.map(i => i.id)), removed = b === B ? [...known].filter(id => !ids.has(id)) : [];
    return fetch(`/api/boards/${b.id}`, { method: 'PUT', body: JSON.stringify({ ...b, removed }) }).then(r => r.json()).then(j => {
      if (b === B) for (const id of removed) known.delete(id);
      if (j.merged) { if (b === B) refresh(); } else if (j.rev) b.rev = j.rev;
    });
  }).catch(() => {});
}
const mark = () => { past.push(JSON.stringify(B.items)); if (past.length > 60) past.shift(); };
function undo() { if (!past.length) return false; B.items = JSON.parse(past.pop()); sel = null; selLink = null; paint(); save(); return true; }

const call = n => { B.name = n; const e = root.querySelector('.top .ws'); if (e) e.value = n; document.title = n + ' · Hitlab'; };
const dye = () => { const c = tint(B); for (const k of ['song', 'mark', 'text', 'wash']) root.style.setProperty('--' + k, c[k]); };
export function leave() { if (!B) return; quiet(); pop(); shut(); closeChat(); closeIdea(); cards.close(); B = null; }

export function open(b) {
  quiet(); B = b; sync(b); past = []; sel = null; selLink = null; hoverLink = null; els = {}; panel = null; flyout = null; menu = null; chat = null; tab = 'This board'; dye();
  const zoom = k => view(innerWidth / 2, innerHeight / 2, V.z * k);
  root.replaceChildren(h('div', { id: 'grid' }), world = h('div', { id: 'world' }, links = svg('svg', { id: 'links' }), endsEl = svg('svg', { id: 'ends' })),
    h('div.top', null, h('div', null, h('button.logo', { ariaLabel: 'All projects', 'data-tip': 'All projects', onclick: () => projects.show() }, h('img', { src: 'logo.svg', alt: 'hitlab.' })), h('span.slash', null, '/'),
      h('input.ws', { value: b.name, ariaLabel: 'Board name', onchange: e => { b.name = e.target.value.trim() || b.name; e.target.value = b.name; document.title = b.name + ' · Hitlab'; save(); } })),
      h('div.who', null, seats(id => toggleChat(id)))),
    h('div.zm', null, h('button.ico', { title: 'Undo', ariaLabel: 'Undo', onclick: () => undo() }, icon('undo')), h('button.ico', { ariaLabel: 'Zoom out', onclick: () => zoom(.8) }, icon('minus')), h('button', { id: 'pc', ariaLabel: 'Fit board', onclick: () => fit() }), h('button.ico', { ariaLabel: 'Zoom in', onclick: () => zoom(1.25) }, icon('plus'))),
    rail(), h('div.hint', null, h('b', null, 'Drop a track to start'), h('span', null, 'Songs, footage and images all work.'), h('button.btn.b1', { onclick: () => pick(f => dropped(f, innerWidth / 2, innerHeight / 2)) }, 'Choose files')));
  paint(); fit(0);
}

// ---- cards
function paint() { for (const id in els) els[id].remove(); els = {}; solid().forEach(i => node(i)); lines(); }
const place = (i, e = els[i.id]) => { e.style.left = i.x + 'px'; e.style.top = i.y + 'px'; e.style.width = i.w + 'px'; e.style.height = i.h + 'px'; };
function node(i) {
  const a = A(i), c = a.color && a.color !== NONE ? a.color : tint(B), e = h('div.it.' + i.t);
  e.dataset.id = i.id; e.dataset.t = i.t; place(i, e);
  if (i.by && DOTS[i.by]) { e.dataset.by = i.by; e.style.setProperty('--by', DOTS[i.by].color); }
  if (SOUND.has(i.t)) player(i, e, a, c);
  else if (i.t === 'note') noteCard(i, e);
  else if (i.t === 'idea') ideaCard(i, e, IDEA);
  else if (cards.TYPES.has(i.t)) cards.mini(i, e, () => cards.expand(i));
  else if (i.t === 'img') e.append(h('img', { src: src(i.a), alt: a.name, draggable: false }));
  else if (i.t === 'vid') e.append(h('video', { src: src(i.a), poster: a.thumb || '', loop: true, playsInline: true, preload: 'metadata', muted: true }), playBtn(i), i.note ? h('span.vn', { title: i.note }, i.note) : '');
  else if (i.t === 'edit') editCard(i, e);
  if (['img', 'vid', 'note', 'idea', 'edit', ...cards.TYPES].includes(i.t)) e.append(h('i.rs'));
  for (const s of SIDES) e.append(h('i.pt', { 'data-side': s, title: 'Drag to connect' }));
  if (sel === i.id) e.classList.add('sel'); world.append(els[i.id] = e); return e;
}
// An idea card: a title line and the idea. Cards a Dot wrote say who, and what they rest on.
function noteCard(i, e) {
  const [first, ...rest] = (i.text || '').split('\n'), titled = i.title || (rest.length && first.length < 80 ? first : '');
  const body = i.title ? i.text || '' : titled ? rest.join('\n').trim() : i.text || '';
  if (titled) e.append(h('b.nt-ti', null, titled));
  e.append(h('div.nt-txt', { 'data-ph': 'Write an idea' }, body));
  const meta = [i.by && DOTS[i.by] ? h('span.nt-by', null, h('i', { style: `background:${DOTS[i.by].color}` }), DOTS[i.by].name) : '', i.facts?.length ? h('span.nt-src', { title: 'Facts from the knowledge base this rests on' }, `${i.facts.length} sources`) : '', i.kind ? h('span.nt-kd', null, i.kind) : ''];
  if (meta.some(Boolean)) e.append(h('div.nt-meta', null, meta));
}
// An edit: the cut list, and the rendered video once it exists.
function editCard(i, e) {
  const out = i.output && db.assets[i.output];
  const P = i.plan || {}, shots = P.shots || P.clips || [], caps = (P.captions || []).length;
  e.append(h('header', null, icon('video'), h('b', null, i.title || 'Edit'), h('span.s', null, i.plan ? `${shots.length} shots${caps ? ` · ${caps} captions` : ''} · ${(P.duration || 0).toFixed(1)} s` : '')));
  if (out) e.append(h('video', { src: src(out.id), controls: true, playsInline: true, preload: 'metadata', poster: out.thumb || '' }));
  else e.append(h('ol.ed-cl', null, shots.slice(0, 8).map(c => h('li', null, `${time(c.at)} · ${db.assets[c.asset]?.name || 'clip'} ${c.in?.toFixed?.(1) ?? 0}–${c.out?.toFixed?.(1) ?? ''} s${c.transition && c.transition !== 'cut' ? ' · ' + c.transition : ''}${c.note ? ' · ' + c.note : ''}`))));
  e.append(h('div.ed-ft', null, h('span.s.ed-st', null, i.status === 'rendering' ? (i.step || 'Rendering') + '…' : i.error ? i.error : out ? `Rendered · ${P.look?.grade || ''} look`.replace(/ · $/, '') : 'Not rendered yet'),
    h('button.btn', { disabled: i.status === 'rendering', onclick: async ev => { ev.stopPropagation(); try { await api('/api/render', { board: B.id, card: i.id }); } catch (err) { alert(err.message); } } }, out ? 'Render again' : 'Render')));
}

// ---- links between cards
const SIDES = ['top', 'right', 'bottom', 'left'], DIR = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
const port = (c, s) => s === 'top' ? [c.x + c.w / 2, c.y] : s === 'right' ? [c.x + c.w, c.y + c.h / 2] : s === 'bottom' ? [c.x + c.w / 2, c.y + c.h] : [c.x, c.y + c.h / 2];
function bestSides(a, b) {
  const dx = (b.x + b.w / 2) - (a.x + a.w / 2), dy = (b.y + b.h / 2) - (a.y + a.h / 2);
  if (b.y >= a.y + a.h && Math.abs(dy) >= Math.abs(dx) * .7) return ['bottom', 'top'];
  if (b.y + b.h <= a.y && Math.abs(dy) >= Math.abs(dx) * .7) return ['top', 'bottom'];
  return dx >= 0 ? ['right', 'left'] : ['left', 'right'];
}
function ends(a, b, l) { const [d1, d2] = bestSides(a, b), s1 = DIR[l?.fromSide] ? l.fromSide : d1, s2 = DIR[l?.toSide] ? l.toSide : d2; return [...port(a, s1), ...port(b, s2), s1, s2]; }
function bezier(x1, y1, s1, x2, y2, s2) {
  const [nx1, ny1] = DIR[s1] || [0, 0], [nx2, ny2] = DIR[s2] || [-nx1, -ny1], d = Math.max(36, Math.min(180, Math.hypot(x2 - x1, y2 - y1) * .45));
  const c1x = x1 + nx1 * d, c1y = y1 + ny1 * d, c2x = x2 + nx2 * d, c2y = y2 + ny2 * d;
  return { d: `M${x1} ${y1}C${c1x} ${c1y} ${c2x} ${c2y} ${x2} ${y2}`, mx: (x1 + 3 * c1x + 3 * c2x + x2) / 8, my: (y1 + 3 * c1y + 3 * c2y + y2) / 8 };
}
const EDGE = {
  label: { artist: 'signs', song: 'releases', audience: 'reaches' }, artist: { song: 'sings', audience: 'fans', label: 'signed to', vid: 'stars in', img: 'visual' },
  song: { audience: 'for', part: 'excerpt', note: 'inspires', vid: 'soundtrack', edit: 'scores' }, part: { note: 'scores', vid: 'soundtrack', edit: 'scores' },
  audience: { note: 'targets' }, note: { note: 'relates to', edit: 'becomes', vid: 'needs' }, vid: { edit: 'cut into', note: 'shows' }, img: { note: 'inspires', edit: 'used in' },
};
const autoLabel = (a, b) => EDGE[a.t]?.[b.t] || (a.t === b.t ? 'links' : 'connects');
function drawEnds() {
  const l = (selLink || hoverLink) && by(selLink || hoverLink), Aa = l && by(l.from), Z = l && by(l.to);
  if (!l || !Aa || !Z) return endsEl.replaceChildren();
  const [x1, y1, x2, y2] = ends(Aa, Z, l);
  endsEl.replaceChildren(svg('circle', { class: 'lk-end-hit', 'data-id': l.id, 'data-end': 'from', cx: x1, cy: y1, r: 12 }), svg('circle', { class: 'lk-end', cx: x1, cy: y1, r: 5.5 }),
    svg('circle', { class: 'lk-end-hit', 'data-id': l.id, 'data-end': 'to', cx: x2, cy: y2, r: 12 }), svg('circle', { class: 'lk-end', cx: x2, cy: y2, r: 5.5 }));
}
function lines() {
  root.classList.toggle('blank', !solid().length);
  links.replaceChildren(...B.items.filter(l => l.t === 'link' && by(l.from) && by(l.to)).map(l => {
    const Aa = by(l.from), Z = by(l.to), [x1, y1, x2, y2, s1, s2] = ends(Aa, Z, l), b = bezier(x1, y1, s1, x2, y2, s2);
    const g = svg('g', { class: 'lk-g' + (selLink === l.id ? ' sel' : '') + (hoverLink === l.id ? ' hov' : ''), 'data-id': l.id }), txt = l.n ?? autoLabel(Aa, Z);
    g.append(svg('path', { class: 'lk-hit', d: b.d }), svg('path', { class: 'lk-ln', d: b.d }));
    if (txt) { const t = svg('text', { x: b.mx, y: b.my + 4, class: 'lk' }); t.textContent = txt; g.append(t); }
    return g;
  }));
  drawEnds();
}
function pickLink(l) { if (l) pickOne(null); selLink = l ? l.id : null; lines(); }
function setHoverLink(id) { if (hoverLink === id) return; hoverLink = id; for (const g of links.children) g.classList.toggle('hov', g.dataset.id === id); drawEnds(); }
function removeLink(id) { mark(); B.items = B.items.filter(i => i.id !== id); if (selLink === id) selLink = null; if (hoverLink === id) hoverLink = null; lines(); save(); }
function snapPort(cx, cy, wx, wy, skip) {
  const ptEl = document.elementFromPoint(cx, cy)?.closest?.('.pt'), ptCard = ptEl && by(ptEl.closest('.it')?.dataset.id);
  if (ptCard && ptCard.id !== skip) return { card: ptCard, side: ptEl.dataset.side };
  let best = null, bd = 28 / V.z;
  for (const c of solid()) if (c.id !== skip) for (const s of SIDES) { const [px, py] = port(c, s), d = Math.hypot(wx - px, wy - py); if (d < bd) { bd = d; best = { card: c, side: s }; } }
  if (best) return best;
  const hit = [...solid()].reverse().find(c => c.id !== skip && wx >= c.x && wx <= c.x + c.w && wy >= c.y && wy <= c.y + c.h); if (!hit) return null;
  let side = SIDES[0], md = 1e9; for (const s of SIDES) { const [px, py] = port(hit, s), d = Math.hypot(wx - px, wy - py); if (d < md) { md = d; side = s; } }
  return { card: hit, side };
}
function dragLink(e, anchor, anchorSide, existing, movingEnd) {
  e.stopPropagation(); setHoverLink(null); if (!existing) pickLink(null);
  root.classList.add('linking'); root.setPointerCapture(e.pointerId);
  const [ax, ay] = port(anchor, anchorSide), draft = svg('path', { class: 'draft' }), ring = svg('circle', { class: 'draft-drop', r: 6 });
  endsEl.replaceChildren(draft, ring);
  let hot = null, target = null, moved = false, dropping = false;
  const mv = m => {
    if (m.pointerId !== e.pointerId) return;
    const dist = Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY); if (dist > 3) moved = true;
    const [wx, wy] = toW(m.clientX, m.clientY); target = snapPort(m.clientX, m.clientY, wx, wy, anchor.id);
    dropping = !!(existing && !target && dist > 16); hot?.classList.remove('hot'); hot = null;
    draft.classList.toggle('drop', dropping); ring.classList.toggle('on', dropping); if (dropping) { ring.setAttribute('cx', wx); ring.setAttribute('cy', wy); }
    if (target) { hot = els[target.card.id]?.querySelector(`.pt[data-side="${target.side}"]`); hot?.classList.add('hot'); const [tx, ty] = port(target.card, target.side); draft.setAttribute('d', bezier(ax, ay, anchorSide, tx, ty, target.side).d); }
    else draft.setAttribute('d', bezier(ax, ay, anchorSide, wx, wy, null).d);
  };
  const up = m => {
    if (m.pointerId !== e.pointerId) return;
    hot?.classList.remove('hot'); draft.remove(); ring.remove(); root.classList.remove('linking');
    for (const [k, f] of [['pointermove', mv], ['pointerup', up], ['pointercancel', up]]) root.removeEventListener(k, f);
    if (m.type === 'pointercancel' || !moved) return drawEnds();
    if (!target) { if (dropping) removeLink(existing.id); else drawEnds(); return; }
    mark();
    if (existing) {
      if (movingEnd === 'to') { existing.to = target.card.id; existing.toSide = target.side; existing.fromSide ||= anchorSide; }
      else { existing.from = target.card.id; existing.fromSide = target.side; existing.toSide ||= anchorSide; }
      if (existing.auto) existing.n = autoLabel(by(existing.from), by(existing.to)); pickLink(existing);
    } else {
      const dup = B.items.find(l => l.t === 'link' && l.from === anchor.id && l.to === target.card.id);
      if (dup) { dup.fromSide = anchorSide; dup.toSide = target.side; pickLink(dup); }
      else { const nl = { id: uid(), t: 'link', from: anchor.id, to: target.card.id, fromSide: anchorSide, toSide: target.side, n: autoLabel(anchor, target.card), auto: 1 }; B.items.push(nl); pickLink(nl); }
    }
    lines(); save();
  };
  for (const [k, f] of [['pointermove', mv], ['pointerup', up], ['pointercancel', up]]) root.addEventListener(k, f);
  mv(e);
}

// ---- view
function apply() {
  world.style.transform = `translate(${V.x}px,${V.y}px) scale(${V.z})`;
  world.dataset.zoom = V.z <= .25 ? 'overview' : V.z <= .65 ? 'explore' : 'detail';
  world.style.setProperty('--invz', Math.min(5.5, 1 / Math.max(.15, V.z)).toFixed(3));
  const g = $('#grid'), s = 24 * V.z * (V.z < .5 ? 2 : 1); g.style.backgroundSize = `${s}px ${s}px`; g.style.backgroundPosition = `${V.x}px ${V.y}px`;
  $('#pc').textContent = Math.round(V.z * 100) + '%';
}
function view(sx, sy, z) { const [x, y] = toW(sx, sy); z = Math.min(3, Math.max(.12, z)); V = { x: sx - x * z, y: sy - y * z, z }; apply(); }
const bounds = l => ({ x: Math.min(...l.map(i => i.x)), y: Math.min(...l.map(i => i.y)), r: Math.max(...l.map(i => i.x + i.w)), b: Math.max(...l.map(i => i.y + i.h)) });
function animate(ms, f) { return new Promise(ok => { const t0 = performance.now(), step = t => { const p = Math.min(1, (t - t0) / ms); f(p); p < 1 ? requestAnimationFrame(step) : ok(); }; requestAnimationFrame(step); }); }
function fit(ms = 320, l = solid()) {
  if (!l.length) { V = { x: innerWidth / 2, y: innerHeight / 2, z: 1 }; return apply(); }
  const b = bounds(l), m = innerWidth < 760 ? 66 : 110, side = chat && innerWidth > 900 ? 440 : 60, w = innerWidth - m - side, H = innerHeight - 176;
  const z = Math.min(1.1, w / (b.r - b.x), H / (b.b - b.y)), t = { z, x: m + w / 2 - (b.x + b.r) / 2 * z, y: 90 + H / 2 - (b.y + b.b) / 2 * z }, f = { ...V };
  if (!ms) { V = t; return apply(); }
  return animate(ms, p => { const e = 1 - (1 - p) ** 3; V = { x: f.x + (t.x - f.x) * e, y: f.y + (t.y - f.y) * e, z: f.z + (t.z - f.z) * e }; apply(); });
}
const inView = l => { const b = bounds(l), [x, y] = toS(b.x, b.y), [r, bt] = toS(b.r, b.b); return x > 70 && y > 70 && r < innerWidth - (chat ? 440 : 20) && bt < innerHeight - 20; };
// nearest free space to the middle of the screen
function free(w, hh, l = solid()) {
  const [cx, cy] = toW((innerWidth - (chat ? 420 : 0)) / 2, innerHeight / 2), ok = (x, y) => l.every(i => x + w + 28 <= i.x || x >= i.x + i.w + 28 || y + hh + 28 <= i.y || y >= i.y + i.h + 28);
  for (let r = 0; r < 4000; r += 40) for (let k = 0, n = r ? 16 : 1; k < n; k++) { const x = cx - w / 2 + Math.cos(k / n * 6.283) * r, y = cy - hh / 2 + Math.sin(k / n * 6.283) * r * .7; if (ok(x, y)) return [Math.round(x), Math.round(y)]; }
  return [cx, cy];
}
function add(i, X, Y) { [X, Y] = X == null ? free(i.w, i.h) : [X, Y]; i = { id: uid(), ...i, x: X, y: Y }; B.items.push(i); node(i); lines(); return i; }
function shape(a) {
  if (a.kind === 'audio') return { t: 'song', a: a.id, w: 460, h: 176 };
  if (a.kind === 'image' || a.kind === 'video') { const k = 260 / Math.max(a.w || 1, a.h || 1); return { t: a.kind === 'image' ? 'img' : 'vid', a: a.id, w: Math.round((a.w || 1) * k), h: Math.round((a.h || 1) * k) }; }
  return { t: 'note', text: a.name, w: 220, h: 90 };
}
const own = a => { B.assets ||= []; for (const id of [a.id, a.cover]) if (id && !B.assets.includes(id)) B.assets.push(id); };
function pickOne(i) { sel = i ? i.id : null; for (const id in els) els[id].classList.toggle('sel', id === sel); if (i) { selLink = null; drawEnds(); } }

// ---- pointer: pan, pinch, move, resize, link
const ptr = new Map(); let pinch = 0;
root.addEventListener('pointermove', e => { if (!B || root.classList.contains('linking') || root.classList.contains('pan') || ptr.size) return; const g = e.target.closest?.('#links .lk-g, #ends .lk-end-hit'); setHoverLink(g ? g.dataset.id : null); });
root.addEventListener('pointerdown', e => {
  const mid = e.button === 1; if (B && !e.target.closest('.tools,.fly')) pop();
  if (!B || e.button > 1 || e.target.closest('.top,.zm,.tools,.fly,.panel,.menu,.ch-dock,.ed') || (!mid && e.target.closest('.play,.wr,.ct button,.k-ex,.ed-ft,video[controls],.ix-play'))) return;
  document.activeElement?.blur?.();
  const endEl = !mid && e.target.closest('#ends .lk-end-hit');
  if (endEl) { const l = by(endEl.dataset.id); if (l) { pickLink(l); const end = endEl.dataset.end, [, , , , s1, s2] = ends(by(l.from), by(l.to), l); return dragLink(e, end === 'to' ? by(l.from) : by(l.to), end === 'to' ? s1 : s2, l, end); } }
  if (!mid && e.target.classList.contains('pt')) { const c = by(e.target.closest('.it')?.dataset.id); if (c) { pickOne(c); return dragLink(e, c, e.target.dataset.side, null, 'to'); } }
  const lk = !mid && e.target.closest('#links .lk-g'); if (lk) { const l = by(lk.dataset.id); if (l) return pickLink(l); }
  ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) / V.z; }
  const n = e.target.closest('.it'), i = n && e.button === 0 && by(n.dataset.id), rs = e.target.classList.contains('rs'), x0 = e.clientX, y0 = e.clientY, s = i ? { ...i } : { ...V }; let moved = false;
  if (!mid) { pickOne(i || null); if (!i) pickLink(null); }
  root.setPointerCapture(e.pointerId);
  const mv = m => {
    if (m.pointerId !== e.pointerId) return; ptr.set(m.pointerId, [m.clientX, m.clientY]);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); return view((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); }
    const dx = m.clientX - x0, dy = m.clientY - y0; if (!moved && Math.hypot(dx, dy) < 4) return; if (!moved && i) mark(); moved = true;
    if (!i) { root.classList.add('pan'); V.x = s.x + dx; V.y = s.y + dy; return apply(); }
    if (rs) { i.w = Math.max(120, s.w + dx / V.z); i.h = ['note', 'idea', 'edit', ...cards.TYPES].includes(i.t) ? Math.max(80, s.h + dy / V.z) : i.w * s.h / s.w; } else { i.x = s.x + dx / V.z; i.y = s.y + dy / V.z; }
    place(i); lines();
  };
  const up = m => {
    if (m.pointerId !== e.pointerId) return; ptr.delete(e.pointerId); root.classList.remove('pan');
    for (const [k, f] of [['pointermove', mv], ['pointerup', up], ['pointercancel', up]]) root.removeEventListener(k, f);
    if (moved && i) save();
    else if (i?.t === 'idea' && !rs && !mid && ptr.size === 0 && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) openIdea(i, IDEA); // the whole card opens it
  };
  for (const [k, f] of [['pointermove', mv], ['pointerup', up], ['pointercancel', up]]) root.addEventListener(k, f);
});
addEventListener('wheel', e => {
  if (!B || root.hidden) return; if (e.target.closest?.('.panel,.menu,.fly,.ch-dock,.k-xl,.nt-txt.ed')) return e.ctrlKey && e.preventDefault();
  e.preventDefault(); shut();
  if (!e.ctrlKey && Math.abs(e.deltaX) + Math.abs(e.deltaY) < 60 && e.deltaMode === 0 && !Number.isInteger(e.deltaY)) { V.x -= e.deltaX; V.y -= e.deltaY; return apply(); } // trackpad scroll pans
  const d = (e.deltaY || (e.shiftKey ? e.deltaX : 0)) * (e.deltaMode ? 33 : 1), pinched = e.ctrlKey && Math.abs(d) < 20;
  view(e.clientX, e.clientY, V.z * Math.exp(-Math.max(-120, Math.min(120, d)) * (pinched ? .01 : .0018)));
}, { passive: false });
root.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
root.addEventListener('dblclick', e => {
  const n = document.elementFromPoint(e.clientX, e.clientY)?.closest('.it'), i = n && B && by(n.dataset.id);
  if (!i || n.querySelector('.ed') || e.target.closest?.('.ct button,.play,.k-ex,.ed-ft,video[controls]')) return;
  if (i.t === 'idea') openIdea(i, IDEA); else if (i.t === 'note' || i.t === 'part') edit(i); else if (cards.TYPES.has(i.t)) cards.expand(i);
});
function fresh(i) { const old = els[i.id], e = node(i); if (old) old.replaceWith(e); }
function remove(id) { mark(); const t = by(id); if (playing?.id === id) toggle(t); B.items = B.items.filter(i => i.id !== id && i.from !== id && i.to !== id); if (sel === id) sel = null; paint(); saveNow(); }
function edit(i) {
  pickOne(i); const e = i.t === 'part' ? els[i.id].querySelector('header .cn b') : (els[i.id].querySelector('.nt-txt'));
  if (!e) return;
  const full = i.t === 'note' ? (i.title ? `${i.title}\n${i.text || ''}` : i.text || '') : i.n || '';
  if (i.t === 'note') { els[i.id].querySelector('.nt-ti')?.remove(); e.textContent = full; }
  e.contentEditable = 'plaintext-only'; e.classList.add('ed'); e.focus(); getSelection().selectAllChildren(e); getSelection().collapseToEnd();
  e.onblur = () => {
    e.onblur = null; const t = e.innerText.trim();
    if (t !== full) { mark(); if (i.t === 'part') i.n = t || i.n; else { delete i.title; i.text = t; } save(); }
    if (by(i.id)) fresh(i);
  };
  if (i.t === 'part') e.onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); e.blur(); } };
}
addEventListener('keydown', e => {
  if (!B || root.hidden || document.querySelector('.k-xl')) return; const typing = e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if (e.key === 'Escape') { if (typing) e.target.blur(); else if (menu) shut(); else if (flyout) pop(); else if (panel) library(false); else if (chat) closeChat(); else { pickOne(null); pickLink(null); } return; }
  if (typing) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && (sel || selLink)) sel ? remove(sel) : removeLink(selLink);
  else if (SOUND.has(by(sel)?.t) && !e.ctrlKey && !e.altKey && !e.metaKey && [' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); const i = by(sel); e.key === ' ' ? toggle(i) : skip(i, e.key === 'ArrowLeft' ? -jump(i) : jump(i)); }
  else if (e.key === '/') { e.preventDefault(); toggleChat(lastDot, true); }
});

// ---- sound: every audio card is a small player that remembers where you left it
const TRI = 'M2 1l9 5-9 5z', PAU = 'M2 1h3v10H2zM7 1h3v10H7z';
function playBtn(i) { const s = svg('svg', { viewBox: '0 0 12 12' }); s.append(svg('path', { d: playing?.id === i.id ? PAU : TRI })); return h('button.play', { title: 'Play or pause', ariaLabel: 'Play or pause', onclick: () => toggle(i) }, s); }
const icons = () => { for (const i of solid()) els[i.id]?.querySelector('.play path')?.setAttribute('d', playing?.id === i.id ? PAU : TRI); };
const pos = {}; let muted = false, beat = 0;
const span = i => { const a = A(i); return i.t === 'part' ? [i.s, i.e] : [0, a.dur || 0]; };
const loops = i => !!i.lp, jump = i => { const [s, e] = span(i); return e - s >= 30 ? 10 : e - s >= 10 ? 5 : 2; };
const where = i => { const [s, e] = span(i), p = playing?.id === i.id ? audio.currentTime : pos[i.id] ?? s; return p < s || p > e ? s : p; };
function quiet() { cancelAnimationFrame(beat); const p = playing, i = p && B && by(p.id); if (i && SOUND.has(i.t)) pos[i.id] = where(i); playing = null; audio.pause(); if (p) els[p.id]?.querySelector('video')?.pause(); if (B) { icons(); if (i) progress(i); } }
function toggle(i, at) {
  const same = playing?.id === i.id; quiet(); if (same && at == null) return; const me = playing = { id: i.id };
  if (i.t === 'vid') { els[i.id].querySelector('video').play(); return icons(); }
  const a = A(i), [s, e] = span(i); let from = at ?? where(i); if (from < s || from > e - .08) from = s;
  if (audio.dataset.a !== a.id) { audio.src = src(a.id); audio.dataset.a = a.id; }
  const go = () => { if (playing !== me) return; audio.currentTime = from; audio.play().catch(() => playing === me && quiet()); };
  audio.readyState >= 1 ? go() : audio.addEventListener('loadedmetadata', go, { once: true });
  icons(); run();
}
function over() {
  const i = playing && B && by(playing.id); if (!i || i.t === 'vid') return; const [s, e] = span(i); if (!audio.ended && (audio.seeking || audio.currentTime < e - .01)) return;
  if (loops(i)) { audio.currentTime = s; if (audio.paused) audio.play().catch(() => quiet()); } else { quiet(); pos[i.id] = s; progress(i); }
}
function run() { cancelAnimationFrame(beat); over(); const i = playing && B && by(playing.id); if (!i) return; progress(i); beat = requestAnimationFrame(run); }
audio.ontimeupdate = over; audio.onended = over;
const skip = (i, d) => { const [s, e] = span(i), p = Math.max(s, Math.min(e, where(i) + d)); if (playing?.id === i.id) return toggle(i, p >= e - .08 ? (loops(i) ? s : e - .1) : p); pos[i.id] = p; progress(i); };
function progress(i) {
  const e = els[i.id], w = e?.querySelector('.wr'); if (!w) return;
  const [s, z] = span(i), p = z > s ? (where(i) - s) / (z - s) : 0, l = w.firstChild?.children || [], n = Math.round(p * l.length), was = w.n || 0;
  for (let k = Math.min(n, was); k < Math.max(n, was); k++) l[k]?.classList.toggle('pd', k < n);
  w.n = n; w.style.setProperty('--p', p * 100 + '%'); w.setAttribute('aria-valuenow', Math.round(p * 100));
  const t = time(where(i) - (i.t === 'part' ? 0 : s)); w.setAttribute('aria-valuetext', t); const c = e.querySelector('.ct b'); if (c && c.textContent !== t) c.textContent = t;
}
function player(i, e, a, c) {
  const [s, z] = span(i), d = z - s, song = i.t === 'song', J = jump(i), rest = c.mark.toLowerCase() === '#0a0a0a' ? '#a8a8a8' : c.mark, n = a.peaks?.length || 1, f = s / (a.dur || 1) * n | 0;
  const art = song && h('span.ca', a.thumb ? { style: `background-image:url("${a.thumb}")` } : null, a.thumb ? '' : icon('music'));
  const info = song ? [a.analysis?.bpm && Math.round(a.analysis.bpm) + ' BPM', a.analysis?.key].filter(Boolean).join(' · ') : i.kind || '';
  if (song) e.dataset.song = a.id;
  e.append(h('header', null, art, h('span.cn', null, h('b', null, song ? a.name : i.n || 'Snippet'), info ? h('span.s', null, info) : ''), song ? h('button.k-ex.k-ex-song', { ariaLabel: 'Song DNA', 'data-tip': 'Song DNA', onclick: ev => { ev.stopPropagation(); songDna(i); } }, icon('open')) : h('span.s', null, i.lp ? `${d.toFixed(1)} s loop` : `${time(s)} to ${time(z)}`)));
  const hook = a.hook ?? 0, hl = 15;
  const w = h('div.wr', { role: 'slider', ariaLabel: 'Position', 'aria-valuemin': 0, 'aria-valuemax': 100 }, song ? wave(a.peaks, 110, p => a.dur && p >= hook / a.dur && p < (hook + hl) / a.dur ? rest : '#cfcfcf') : wave(a.peaks?.slice(f, f + Math.max(6, d / (a.dur || 1) * n)), 44, () => rest), h('i.ph'), h('i.gh'));
  e.append(w);
  if (!(d > 0)) return;
  const at = m => { const b = w.getBoundingClientRect(); return Math.max(0, Math.min(1, (m.clientX - b.left) / b.width)); };
  w.onpointermove = m => { const k = at(m); w.style.setProperty('--g', k * 100 + '%'); w.lastChild.dataset.t = time(k * d); w.lastChild.classList.toggle('rt', k > .8); if (w.held) { pos[i.id] = s + k * d; progress(i); } };
  w.onpointerdown = m => { if (m.button) return; w.setPointerCapture(m.pointerId); if (playing) quiet(); w.held = true; w.onpointermove(m); };
  w.onpointerup = () => { if (w.held) { w.held = false; toggle(i, pos[i.id]); } }; w.onpointercancel = () => w.held = false;
  const lp = h('button.cb', { title: 'Loop', ariaLabel: 'Loop', 'aria-pressed': loops(i), onclick: () => { i.lp = loops(i) ? 0 : 1; save(); fresh(i); } }, icon('loop'));
  const sk = k => h('button.cb.sk', { title: `${k < 0 ? 'Back' : 'Forward'} ${J} seconds`, ariaLabel: `${k < 0 ? 'Back' : 'Forward'} ${J} seconds`, onclick: () => skip(i, k * J) }, icon(k < 0 ? 'back' : 'fwd'), h('em', null, J));
  e.append(h('div.ct', null, h('span.tl1', null, h('b', null, '0:00'), h('span.s', null, ' / ' + time(d))), h('span.tr', null, sk(-1), playBtn(i), sk(1)),
    h('span.xt', null, song && a.dur ? h('button.cb', { title: `Play the hook, ${time(hook)}`, ariaLabel: 'Play the hook', onclick: () => toggle(i, hook) }, icon('spark')) : '', lp,
      h('button.cb.mu', { title: 'Mute', ariaLabel: 'Mute', 'aria-pressed': muted, onclick: () => { audio.muted = muted = !muted; for (const b of root.querySelectorAll('.mu')) { b.setAttribute('aria-pressed', muted); b.replaceChildren(icon(muted ? 'mute' : 'vol')); } } }, icon(muted ? 'mute' : 'vol')))));
  queueMicrotask(() => progress(i));
}

// ---- the sidebar
const ADD = { id: 'add', name: 'Add', about: 'Put something on the board', icon: 'plus', show: [
  { name: 'Idea', about: 'A blank idea card', icon: 'bulb', run: () => blank() },
  { name: 'Files', about: 'Songs, footage or images from this computer', icon: 'upload', run: () => pick(f => dropped(f, innerWidth / 2, innerHeight / 2)) },
  { name: 'Library', about: 'Everything you have added before', icon: 'lib', run: () => library(true) },
] };
function rail() {
  const b = f => h('button.ico', { ariaLabel: f.name, 'data-tip': f.name, 'data-m': f.id, 'aria-expanded': false, onclick: () => pop(flyout?.f === f ? null : f) }, icon(f.icon));
  return h('div.tools', { role: 'toolbar', ariaLabel: 'Tools', 'aria-orientation': 'vertical' }, h('button.ico.on', { ariaLabel: 'Select', 'data-tip': 'Select', onclick: () => { pop(); library(false); } }, icon('cursor')), b(ADD), STAGES.flatMap(s => [h('hr'), ...FAMILIES.filter(f => f.stage === s).map(b)]));
}
function pop(f) {
  if (!f && !flyout) return; flyout?.e.remove(); flyout = null; if (f && panel) library(false);
  for (const e of root.querySelectorAll('.tools [data-m]')) e.setAttribute('aria-expanded', e.dataset.m === f?.id); root.querySelector('.tools .ico')?.classList.toggle('on', !f); if (!f) return;
  const w = DOTS[f.who], rows = f.show.map(k => typeof k === 'string' ? tool(k) : k);
  const row = t => h('button', { onclick: () => { pop(); t.id ? use(t.id) : t.run(); } }, h('i', null, icon(t.icon)), h('span', null, h('b', null, t.name), h('span.s', null, t.about)));
  const e = h('div.fly', { role: 'group', ariaLabel: f.name, style: w ? `--t:color-mix(in srgb,${w.color} 32%,#fff);--i:${w.ink}` : '--t:#f0f0f0;--i:#0a0a0a' },
    h('header', null, h('i', null, icon(f.icon)), h('span', null, h('b', null, f.name), h('span.s', null, f.about)), w ? h('em', null, w.name) : ''), rows.map(row));
  flyout = { f, e }; root.querySelector('.tools').after(e);
}
const needs = { idea: i => i?.t === 'idea' || i?.t === 'note', song: i => SOUND.has(i?.t), video: i => i?.t === 'vid' || i?.t === 'img' };
const NEED_SAY = { idea: 'Select an idea card first, then try again.', song: 'Select the song (or a snippet) first.', video: 'Select a clip of footage first.' };
function use(id, card = by(sel)) {
  const t = tool(id); if (!t) return;
  let c = card;
  if (t.needs && !needs[t.needs](c)) {
    const only = solid().filter(needs[t.needs]); c = t.needs === 'song' ? only.find(i => i.t === 'song') || only[0] : only.length === 1 ? only[0] : null;
    if (!c) return say(t.who, NEED_SAY[t.needs]);
  }
  t.run(API, c ? { card: c } : {});
}
const API = {
  note: () => blank(),
  upload: accept => pick(f => dropped(f, innerWidth / 2, innerHeight / 2), accept),
  recipe: (dot, recipe, { card, text } = {}) => runDot(dot, text || '', { recipe, cards: card ? [card.id] : sel ? [sel] : [] }),
  wiki: () => openWiki({ board: B?.id }),
  question: (dot, recipe, q) => { const t = prompt(q); if (t?.trim()) runDot(dot, t.trim(), { recipe }); },
};
async function runDot(dot, text, extra) {
  lastDot = dot; if (!chat || chat.dot !== dot) toggleChat(dot, true);
  try { await saveNow(); await ask(B.id, dot, text, extra); } catch (e) { say(dot, e.message); }
}
function say(dot, text) { toggleChat(dot, true); api('/api/note', { board: B.id, dot, text }).catch(() => alert(text)); }
const blank = (X, Y) => { mark(); const i = add(blankIdea(), X, Y); pickOne(i); saveNow(); openIdea(i, IDEA); };
// ---- the Song DNA page, and what the DNA pages send back to the board
function songDna(i) {
  if (playing) toggle(playing);
  openSongDna({ ...db.assets[i.a], id: i.a }, B.artist, { onOpenEcho: p => { closeAllWorkspaces(); toggleChat('echo', true, [{ kind: 'card', card: i.id, title: db.assets[i.a]?.name || 'Song', subtitle: p.start != null ? `${time(p.start)} to ${time(p.end)}` : 'song' }]); } });
}
const songCard = asset => solid().find(c => c.t === 'song' && c.a === asset);
function snippetCard(sn, X, Y) {
  const sc = songCard(sn.songId), n = add({ t: 'part', a: sn.songId, s: +(+sn.start).toFixed(2), e: +(+sn.end).toFixed(2), n: (sn.title || 'Snippet').slice(0, 60), w: 300, h: 150 }, X, Y);
  if (sc) B.items.push({ id: uid(), t: 'link', from: sc.id, to: n.id, n: 'excerpt', auto: 1 });
  return n;
}
addEventListener('hitlab:object', e => {
  if (!B) return; const { act, text, title, ask, x, y, snippet, target } = e.detail || {}, at = x != null && y != null ? toW(x, y) : null;
  if (act === 'byte' && ask) { closeAllWorkspaces(); return runDot('byte', e.detail.recipe && !e.detail.keep ? '' : ask, e.detail.recipe ? { recipe: e.detail.recipe } : {}); }
  if (act === 'snippet-extract' || act === 'snippet-drop' || act === 'snippet-compose') {
    if (!snippet) return; const into = target && by(target.id);
    if (act !== 'snippet-extract') closeAllWorkspaces();
    mark();
    if (into?.t === 'idea') { into.blocks = [...(into.blocks || []), { id: uid(), type: 'snippet', asset: snippet.songId, start: snippet.start, end: snippet.end, label: snippet.title }]; fresh(into); pickOne(into); }
    else pickOne(snippetCard(snippet, at ? at[0] - 150 : undefined, at ? at[1] - 75 : undefined));
    lines(); save(); return;
  }
  if (!text) return;
  if (act === 'board' || act === 'drop') { // a tile from a DNA page: dropped on an idea it becomes a reference in it, elsewhere a note
    const over = at && [...solid()].reverse().find(k => k.t === 'idea' && at[0] >= k.x && at[0] <= k.x + k.w && at[1] >= k.y && at[1] <= k.y + k.h);
    if (act === 'drop') closeAllWorkspaces();
    mark();
    if (over) { over.blocks = [...(over.blocks || []), { id: uid(), type: 'reference', title: (title || text).slice(0, 160), note: text.slice(0, 500) }]; fresh(over); pickOne(over); }
    else pickOne(add({ t: 'note', title: (title || '').slice(0, 80), text, w: 240, h: 150 }, at ? at[0] - 120 : undefined, at ? at[1] - 75 : undefined));
    save();
  }
});
// a question about a stretch of the song, from the Song DNA page: Echo answers it in a turn of its own
addEventListener('hitlab:ask-echo', e => {
  if (!B) return; const { question, start, end } = e.detail || {}, sc = solid().find(c => c.t === 'song');
  if (!question) return;
  runDot('echo', `${question}\n(Song ${(+start).toFixed(1)}–${(+end).toFixed(1)} s.)`, { cards: sc ? [sc.id] : [] });
});

// what an open Idea notebook can do on the board
const IDEA = {
  open: i => openIdea(i, IDEA),
  save: (i, repaint) => { const k = B.items.findIndex(x => x.id === i.id); if (k < 0) return; B.items[k] = i; if (repaint) fresh(i); save(); },
  board: () => B, song: () => { const s = B.items.find(x => x.t === 'song'), a = s && db.assets[s.a]; return a ? { ...a, id: s.a } : null; },
  own: a => { own(a); save(); },
  runDot: (dot, recipe, id) => runDot(dot, '', { recipe, cards: [id] }),
  chat: (dot, i) => { toggleChat(dot, true, [{ kind: 'card', card: i.id, title: i.title || 'Idea', subtitle: 'idea' }]); },
  duplicate: i => { const { id, ...o } = JSON.parse(JSON.stringify(i)); mark(); pickOne(add({ ...o, title: (o.title || 'Idea') + ' (copy)', by: undefined }, i.x + 28, i.y + 28)); save(); },
  focus: i => { pickOne(i); fit(320, [i]); },
  remove: i => remove(i.id),
};

// ---- the Dots' chat, docked on the right so the board stays in view while they work
let lastDot = 'byte';
const refs = () => solid().filter(c => c.t !== 'link').map(c => ({ card: c.id, kind: SOUND.has(c.t) ? 'audio' : c.t === 'vid' ? 'video' : c.t === 'img' ? 'image' : 'card',
  title: c.t === 'idea' ? (c.title || 'Untitled idea') : c.t === 'note' ? (c.title || c.text || 'Idea').split('\n')[0].slice(0, 60) : SOUND.has(c.t) ? (c.t === 'part' ? c.n : A(c).name) : c.t === 'vid' || c.t === 'img' ? A(c).name : ({ artist: 'Artist', label: 'Label', audience: 'Audience', edit: c.title || 'Edit' }[c.t] || c.t),
  subtitle: c.t === 'part' ? `${time(c.s)}–${time(c.e)}` : c.t }));
function toggleChat(dot, keep = false, attach) {
  if (chat?.dot === dot && !keep) return closeChat();
  if (chat?.dot === dot) { if (attach) chat.el.attach?.(attach); return; }
  closeChat(); lastDot = dot;
  const el = chatView({ board: B, dot, refs, attach, onClose: closeChat, onCard: id => { const i = by(id); if (!i) return; pickOne(i); if (!inView([i])) fit(320, [i]); els[id]?.classList.add('flash'); setTimeout(() => els[id]?.classList.remove('flash'), 1200); } });
  const dock = h('div.ch-dock', null, el); root.append(dock); chat = { dot, el, dock };
  root.classList.add('chatting');
}
function closeChat() { if (!chat) return; chat.el.cleanup?.(); chat.dock.remove(); chat = null; root.classList.remove('chatting'); }

// ---- the Dots change the board on the server: fetch it and redraw what changed
async function refresh() {
  if (!B) return; const b = B;
  await (dirty ? saveNow() : saving); const fresh_ = await api('/api/boards/' + b.id).catch(() => null); if (!fresh_ || b !== B) return;
  if (dirty) return refresh(); // the person changed something meanwhile: save that first, then read again
  const had = new Set(B.items.map(i => i.id));
  B.items = fresh_.items; B.rev = fresh_.rev; sync(B); B.assets = fresh_.assets; for (const [k, a] of Object.entries(fresh_.assetData || {})) db.assets[k] = a;
  paint(); for (const i of solid()) if (i.t === 'idea') ideaChanged(i); const born = solid().filter(i => !had.has(i.id));
  for (const i of born) els[i.id]?.classList.add('born');
  if (born.length && !inView(born)) fit(320);
}
subscribe(e => { if (B && e.type === 'board.changed' && e.board === B.id && e.from !== 'you') refresh(); });
// an edit's render progress shows on its card
subscribe(e => { if (B && e.type === 'edit.progress' && e.board === B.id) for (const c of document.querySelectorAll(`[data-id="${e.card}"] .ed-st`)) c.textContent = e.step + '…'; });
// the song pipeline's progress shows on the song's card; when it is done the board picks up the new tempo, sections and hook
subscribe(e => {
  if (!B || !/^song\.(progress|done|failed)$/.test(e.type) || !B.assets?.includes(e.asset)) return;
  for (const c of document.querySelectorAll(`[data-song="${e.asset}"] .cn .s`)) c.textContent = e.type === 'song.progress' ? e.step + '…' : e.type === 'song.failed' ? 'Could not process the song' : '';
  if (e.type === 'song.done') refresh();
});

// ---- the library
function library(on = !panel) {
  if (on) pop(); if (!on) { panel?.remove(); panel = null; return; }
  const l = Object.values(db.assets).filter(a => !a.hidden && (tab === 'Everything' || (B.assets || []).includes(a.id))).sort((a, b) => b.made - a.made), old = panel;
  const p = h('div.panel', { role: 'dialog', ariaLabel: 'Library' },
    h('header', { onpointerdown: e => { if (e.target.closest('button')) return; const x = e.clientX - p.offsetLeft, y = e.clientY - p.offsetTop, H = e.currentTarget; H.setPointerCapture(e.pointerId); H.onpointermove = m => { p.style.left = Math.max(0, Math.min(innerWidth - 80, m.clientX - x)) + 'px'; p.style.top = Math.max(0, Math.min(innerHeight - 80, m.clientY - y)) + 'px'; }; H.onpointerup = () => H.onpointermove = null; } },
      h('span.sp', null, 'Library'), h('button.ico', { ariaLabel: 'Close library', onclick: () => library(false) }, icon('x'))),
    h('div.tabs', null, ['This board', 'Everything'].map(t => h('button', { 'aria-pressed': tab === t, onclick: () => { tab = t; library(true); } }, t))),
    l.length ? h('div.lib', null, l.map(a => h('button', { title: 'Drag onto the board', onpointerdown: e => carry(e, a), onclick: e => { if (!e.detail) drop(a); } }, thumb(a), h('span.nm', null, a.name)))) : h('p.empty', null, 'Nothing here yet.'),
    h('button.btn', { onclick: () => pick(f => { take(f).forEach(g => { own(g.a); g.ready.then(() => panel && library(true)); }); save(); library(true); }) }, 'Add files'));
  if (old) { p.style.left = old.style.left; p.style.top = old.style.top; old.replaceWith(p); } else root.append(p); panel = p;
}
function carry(e, a) {
  if (e.button) return; e.preventDefault(); const g = h('div.ghost', null, thumb(a)), t = e.currentTarget, x0 = e.clientX, y0 = e.clientY; t.setPointerCapture(e.pointerId); let on = false;
  t.onpointermove = m => { if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) > 5) { on = true; document.body.append(g); } g.style.left = m.clientX + 'px'; g.style.top = m.clientY + 'px'; };
  t.onpointerup = t.onpointercancel = m => { t.onpointermove = t.onpointerup = t.onpointercancel = null; g.remove(); if (m.type === 'pointercancel') return; const o = document.elementFromPoint(m.clientX, m.clientY); if (!on) drop(a); else if (o && root.contains(o) && !o.closest('.panel,.top,.zm,.tools,.fly,.ch-dock')) drop(a, m.clientX, m.clientY); };
}
function drop(a, x, y) { mark(); own(a); const s = shape(a); let i; if (x == null) i = add(s); else { const [X, Y] = toW(x, y); i = add(s, X - s.w / 2, Y - s.h / 2); } pickOne(i); save(); return i; }
export async function dropped(files, x, y) {
  const b = B, got = take(files); await Promise.all(got.map(g => g.ready)); if (b !== B) return; mark();
  got.forEach((g, k) => { own(g.a); const s = shape(g.a), [X, Y] = toW(x + k * 30, y + k * 30); add(s, X - s.w / 2, Y - s.h / 2); });
  save(); if (panel) library(true); dye();
  Promise.all(got.map(g => g.saved)).then(() => saveNow()).catch(() => {});
}
export function redraw(id) { if (B) for (const i of solid()) if (i.a === id) fresh(i); }

// ---- right click
function shut() { if (!menu) return; menu.remove(); menu = null; }
addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) shut(); }, true);
addEventListener('resize', shut); addEventListener('blur', shut);
const copy = t => navigator.clipboard?.writeText(t);
const askAbout = (dot, recipe, i) => () => runDot(dot, '', { recipe, cards: [i.id] });
function choices(i, x, y) {
  if (!i) return [
    ['New idea', () => { const [X, Y] = toW(x, y); blank(X, Y); }],
    ['New note', () => { const [X, Y] = toW(x, y); mark(); const n = add({ t: 'note', text: '', w: 240, h: 140 }, X, Y); save(); edit(n); }],
    ['Add files…', () => pick(f => dropped(f, x, y))],
    ['Open library', () => library(true)],
    null,
    ['Fill the board with ideas (Byte)', () => runDot('byte', '', { recipe: 'ideate', cards: [] })],
    ['Suggest three ideas (Byte)', () => runDot('byte', '', { recipe: 'ideas', cards: [] })],
    ['Find opportunities (Byte)', () => runDot('byte', '', { recipe: 'opportunities', cards: [] })],
    solid().length && null,
    solid().length && ['Show whole board', () => fit()],
  ];
  if (i.t === 'link') return [['Edit label', () => { const t = prompt('Connection label', i.n ?? autoLabel(by(i.from), by(i.to))); if (t === null) return; mark(); i.n = t.trim().slice(0, 40); delete i.auto; lines(); save(); }], ['Remove connection', () => removeLink(i.id), 'Del']];
  const a = A(i), on = playing?.id === i.id, file = db.assets[i.a] && ['Save a copy', () => h('a', { href: src(i.a), download: a.name }).click()];
  const own_ = {
    song: () => [[on ? 'Pause' : 'Play', () => toggle(i)], ['Song DNA', () => songDna(i)], ['Understand the song (Echo)', askAbout('echo', 'listen', i)], ['Find moments (Echo)', askAbout('echo', 'moments', i)], file],
    part: () => [[on ? 'Pause' : 'Play', () => toggle(i)], ['Rename', () => edit(i)], ['Ideas for this snippet (Byte)', askAbout('byte', 'ideas', i)], file],
    note: () => [['Edit', () => edit(i)], ['Develop into a script (Byte)', askAbout('byte', 'develop', i)], ['Shot list (Cut)', askAbout('cut', 'shoot', i)], ['Edit to the song (Cut)', askAbout('cut', 'edit', i)], i.text && ['Copy text', () => copy((i.title ? i.title + '\n' : '') + i.text)]],
    idea: () => [['Open', () => openIdea(i, IDEA)], ['Write a script (Byte)', askAbout('byte', 'develop', i)], ['Shot list (Cut)', askAbout('cut', 'shoot', i)], ['Edit to the song (Cut)', askAbout('cut', 'edit', i)], ['More ideas like this (Byte)', askAbout('byte', 'ideas', i)], ['Talk to Byte about it', () => IDEA.chat('byte', i)]],
    vid: () => [[on ? 'Pause' : 'Play', () => toggle(i)], ['Look at this footage (Cut)', askAbout('cut', 'footage', i)], file],
    img: () => [['Look at this image (Cut)', askAbout('cut', 'footage', i)], file],
    edit: () => [['Render', () => api('/api/render', { board: B.id, card: i.id }).catch(e => alert(e.message))], i.output && ['Save the video', () => h('a', { href: src(i.output), download: (i.title || 'edit') + '.mp4' }).click()]],
    artist: () => [['Expand Artist DNA', () => cards.expand(i)]], label: () => [['Expand Label DNA', () => cards.expand(i)]], audience: () => [['Expand Audience DNA', () => cards.expand(i)]],
  }[i.t]?.() || [];
  return [...own_, null, ['Duplicate', () => { const { id, ...o } = i; mark(); pickOne(add(o, i.x + 28, i.y + 28)); save(); }], null, ['Remove from board', () => remove(i.id), 'Del']];
}
function menuAt(i, x, y) {
  shut(); i?.t === 'link' ? pickLink(i) : pickOne(i); const rows = choices(i, x, y).filter(r => r === null || r);
  while (rows[0] === null) rows.shift(); while (rows.at(-1) === null) rows.pop();
  menu = h('div.menu', { role: 'menu', tabIndex: -1 }, rows.map(r => r === null ? h('hr') : h('button', { role: 'menuitem', onclick: () => { shut(); r[1](); } }, r[0], r[2] ? h('span.s', null, r[2]) : '')));
  root.append(menu); menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px'; menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px'; menu.focus();
  menu.onkeydown = e => {
    e.stopPropagation(); const l = [...menu.querySelectorAll('button')], k = l.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); l[k < 0 ? 0 : (k + d + l.length) % l.length].focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); shut(); }
  };
}
addEventListener('contextmenu', e => {
  if (!B || root.hidden) return; if (e.target.closest('input,textarea,.ed,.top,.zm,.tools,.fly,.panel,.ch-dock,.k-xl')) return;
  e.preventDefault(); const n = e.target.closest('.it'), lk = !n && e.target.closest('#links .lk-g'), i = n ? by(n.dataset.id) : lk ? by(lk.dataset.id) : null;
  menuAt(i, e.clientX, e.clientY);
});
