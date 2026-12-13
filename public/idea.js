// Idea cards, as creative objects. On the board: the title, the concept, the moment of the song to play and a filmstrip of
// the shots; the whole card opens it. Opened: an editorial page — the idea told as prose (the pitch, edited in place), the
// moment to hear with the shots marked on it, a storyboard of the shot list, then free notes. The facts an idea rests on,
// its tags and effort stay in the data for the Dots; the page is for understanding, hearing and making the idea.
import { h, icon, svg, db, src, wave, pick, take } from './app.js';
import { time, uid } from './media.js';
import { DOTS, avatar } from './dots.js';

const STYLES = { body: 'Text', lead: 'Lead', heading: 'Heading', subheading: 'Subheading', quote: 'Quote', callout: 'Callout' };
const fmt = s => time(Math.max(0, s || 0));
const span = (a, b) => `${fmt(a)}–${fmt(b)}`;

// ---- one player for song moments on cards and on the open idea
const audio = new Audio(); let playing = null, raf = 0;
function play(key, asset, start, end, onTick, from = start) {
  if (playing?.key === key && from === start) return stop();
  stop(); playing = { key, onTick, start, end };
  if (audio.dataset.a !== asset) { audio.src = src(asset); audio.dataset.a = asset; }
  const go = () => { audio.currentTime = from; audio.play().catch(stop); tick(); };
  audio.readyState >= 1 ? go() : audio.addEventListener('loadedmetadata', go, { once: true });
  paintPlaying();
}
function tick() {
  cancelAnimationFrame(raf); if (!playing) return;
  const { start, end, onTick } = playing;
  if (audio.currentTime >= end - 0.02) return stop();
  onTick?.((audio.currentTime - start) / (end - start), audio.currentTime); raf = requestAnimationFrame(tick);
}
function stop() { cancelAnimationFrame(raf); const p = playing; playing = null; audio.pause(); p?.onTick?.(0, p?.start); paintPlaying(); }
const paintPlaying = () => document.querySelectorAll('[data-play]').forEach(b => b.classList.toggle('on', b.dataset.play === playing?.key));
const playBtn = (key, asset, start, end, onTick, cls = 'ix-play') => h('button.' + cls, { 'data-play': key, ariaLabel: 'Play this part of the song', onclick: e => { e.stopPropagation(); play(key, asset, start, end, onTick); } }, icon('play'), icon('pause'));
// the moment's waveform twice: grey underneath, and the played part on top, clipped at the playhead (--p)
const bars = (asset, start, end, n) => { const a = db.assets[asset], k = a?.peaks?.length || 0, d = a?.dur || 1, from = Math.floor(start / d * k), to = Math.max(from + 4, Math.ceil(end / d * k)), pk = a?.peaks?.slice(from, to), top = wave(pk, n, () => 'currentColor'); top.classList.add('wv-top'); return [wave(pk, n, () => 'currentColor'), top]; };

// ---- what an idea holds, read the same way by the card and the open idea
const lead = i => (i.blocks || []).find(b => b.type === 'text' && b.text?.trim());
const moment = i => (i.blocks || []).find(b => b.type === 'snippet');
const pitchOf = i => (i.blocks || []).find(b => b.type === 'pitch');
/** The storyboard: the shot list's shots, with timing and on-screen text from the script's matching beat; or the script's beats. */
function frames(i) {
  const sh = (i.blocks || []).find(b => b.type === 'shots'), sc = (i.blocks || []).find(b => b.type === 'script'), ev = sc?.events || [];
  if (sh?.shots?.length) return { list: sh.shots.map((s, k) => ({ obj: s, src: 'shot', beat: ev[k], title: s.title, action: s.action, framing: s.framing, movement: s.movement, text: s.text ?? ev[k]?.text, start: ev[k]?.start, end: ev[k]?.end, seconds: s.seconds, sync: s.sync || ev[k]?.sync, done: s.done })), block: sh, script: sc };
  if (ev.length) return { list: ev.map(e => ({ obj: e, src: 'beat', title: e.title, action: e.visual, framing: e.framing, movement: e.camera, text: e.text, start: e.start, end: e.end, sync: e.sync })), block: sc, script: sc };
  return { list: [], block: null, script: sc };
}
export const previewIds = () => []; // kept for older callers: the card's content is fixed now

// =====================================================================  the card on the board
// A creative object: the title, the concept in a few lines, the moment of the song to play, and how far the shots are.
export function ideaCard(i, e, ctx) {
  const by = DOTS[i.by], m = moment(i), d = lead(i)?.text || pitchOf(i)?.hook || '', f = frames(i).list;
  e.append(h('div.ix-top', null, h('b.ix-ti' + (i.title ? '' : '.empty'), null, i.title || 'Untitled idea'), by ? h('span.ix-by', { title: `By ${by.name}` }, avatar(by.id, { size: 22 })) : ''));
  e.append(h('p.ix-d' + (d ? '' : '.empty'), null, d || 'Open it to write the idea.'));
  if (m) {
    const w = h('span.ix-w', null, bars(m.asset, m.start, m.end, 44), h('i.ix-ph'));
    e.append(h('div.ix-au', null, playBtn(`c${i.id}`, m.asset, m.start, m.end, p => w.style.setProperty('--p', p * 100 + '%')), h('div.ix-wc', null, w, h('div.ix-ts', null, h('span', null, fmt(m.start)), h('span', null, fmt(m.end))))));
  }
  if (f.length) {
    const secs = f.reduce((s, x) => s + (x.end != null ? x.end - x.start : 0), 0), done = f.filter(x => x.done).length;
    e.append(h('div.ix-sl', { title: 'Shot list' }, h('span.ix-strip', null, f.slice(0, 8).map(x => h('i' + (x.done ? '.on' : '')))), `${f.length} shot${f.length === 1 ? '' : 's'}${secs ? ` · ${Math.round(secs)} s` : ''}${done ? ` · ${done} filmed` : ''}`));
  }
}

// =====================================================================  the notebook
let nb = null; // { i, ctx, el, render }
// A Dot changed the open idea: show its version, unless the person is typing in it right now (theirs wins; saved next).
export function ideaChanged(i) {
  if (!nb || nb.i.id !== i.id || nb.i === i) return;
  const a = document.activeElement, typing = nb.el.contains(a) && (a.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(a.tagName));
  if (!typing) nb.adopt(i);
}
export function closeIdea() { if (!nb) return; stop(); nb.el.remove(); removeEventListener('keydown', nb.keys, true); nb = null; }

export function openIdea(i, ctx) {
  closeIdea(); i.blocks ||= [];
  let timer = 0; const save = (repaintCard = true) => { clearTimeout(timer); timer = setTimeout(() => ctx.save(i, repaintCard), 350); };
  const changed = () => save();
  const panel = h('div.nb.iv-panel', { role: 'dialog', ariaLabel: 'Idea' });
  const layer = h('div.nb-layer', { onpointerdown: e => { if (e.target === layer) closeIdea(); } }, panel);
  const keys = e => { if (e.key === 'Escape' && !document.querySelector('.nb-pop')) { e.stopPropagation(); if (panel.contains(document.activeElement)) document.activeElement.blur(); else closeIdea(); } };
  addEventListener('keydown', keys, true);
  nb = { i, ctx, el: layer, keys, render: () => render(), adopt: n => { clearTimeout(timer); i = n; i.blocks ||= []; nb.i = i; render(); } };
  document.body.append(layer);
  panel.addEventListener('paste', e => { if (!e.target.isContentEditable) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  panel.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key) && e.target.isContentEditable) e.preventDefault(); });
  panel.addEventListener('drop', e => { if (e.target.isContentEditable) e.preventDefault(); });

  // ---- small editable pieces bound to a field
  const edit = (obj, key, { ph = '', cls = '', multi = true, onEnter, tag = 'div' } = {}) => {
    const e = h(tag + '.nb-ed' + (cls ? '.' + cls : ''), { contentEditable: 'true', 'data-ph': ph, spellcheck: true }, obj[key] ?? '');
    e.oninput = () => { obj[key] = e.innerText.replace(/\n$/, ''); changed(); };
    e.onkeydown = k => { if (k.key === 'Enter' && (!multi || onEnter) && !k.shiftKey) { k.preventDefault(); onEnter ? onEnter(e) : e.blur(); } };
    return e;
  };
  const num = (obj, key, { step = 0.1, min = 0, cls = '' } = {}) => h('input.nb-num' + (cls ? '.' + cls : ''), { type: 'number', step, min, value: obj[key] ?? '', oninput: e => { const v = parseFloat(e.target.value); obj[key] = Number.isFinite(v) ? v : undefined; changed(); } });
  const lines = (obj, key, ph) => { // a list edited as one line per item
    const e = h('div.nb-ed.nb-lines', { contentEditable: 'true', 'data-ph': ph }, (obj[key] || []).join('\n'));
    e.oninput = () => { obj[key] = e.innerText.split('\n').map(s => s.trim()).filter(Boolean); changed(); };
    return e;
  };
  const askBtn = (dot, recipe, label) => h('button.nb-ask', { style: `--c:${DOTS[dot].color};--i:${DOTS[dot].ink}`, onclick: () => { ctx.runDot(dot, recipe, i.id); } }, avatar(dot, { size: 18 }), label);

  // ---- block renderers
  const R = {
    text(b, row) {
      const e = edit(b, 'text', { cls: 'nb-t.' + (b.style || 'body'), ph: b.style === 'heading' ? 'Heading' : b.style === 'quote' ? 'Quote' : 'Write something, or type /', onEnter: null });
      e.onkeydown = k => {
        if (k.key === '/' && !e.innerText.trim()) { k.preventDefault(); insertMenu(e, i.blocks.indexOf(b), b.id); }
        else if (k.key === 'Enter' && !k.shiftKey) { k.preventDefault(); const nbk = { id: uid(), type: 'text', text: '' }; i.blocks.splice(i.blocks.indexOf(b) + 1, 0, nbk); changed(); render(nbk.id); }
        else if (k.key === 'Backspace' && !e.innerText && i.blocks.length > 1) { k.preventDefault(); const at = i.blocks.indexOf(b); i.blocks.splice(at, 1); changed(); render(i.blocks[Math.max(0, at - 1)]?.id, true); }
      };
      const typed = e.oninput; // keyboards that do not report the key (phones, IMEs): an empty line that becomes "/" opens the menu too
      e.oninput = ev => { if (e.innerText.trim() === '/' && !(b.text || '').trim()) { e.textContent = ''; insertMenu(e, i.blocks.indexOf(b), b.id); return; } typed(ev); };
      return e;
    },
    snippet(b) { // a second moment, among the notes
      const w = h('span.ix-w', null, bars(b.asset, b.start, b.end, 70), h('i.ix-ph'));
      return h('div.iv-snip', null, playBtn(`n${i.id}${b.id}`, b.asset, b.start, b.end, p => w.style.setProperty('--p', p * 100 + '%')), h('div', null, edit(b, 'label', { cls: 'iv-sl', ph: 'Song moment', multi: false }), w), h('span.iv-sr', null, span(b.start, b.end)));
    },
    checklist(b) {
      b.items ||= [];
      const box = h('div.nb-check', null, edit(b, 'title', { cls: 'nb-bt', ph: 'Checklist', multi: false }));
      b.items.forEach((it, k) => box.append(h('label.nb-ci' + (it.done ? '.done' : ''), null,
        h('input', { type: 'checkbox', checked: !!it.done, onchange: e => { it.done = e.target.checked; changed(); e.target.parentElement.classList.toggle('done', it.done); } }),
        edit(it, 'text', { ph: 'Item', onEnter: () => { b.items.splice(k + 1, 0, { text: '' }); changed(); render(); focusLast(`[data-b="${b.id}"] .nb-ci:nth-of-type(${k + 2}) .nb-ed`); } }))));
      box.append(h('button.nb-add', { onclick: () => { b.items.push({ text: '' }); changed(); render(); focusLast(`[data-b="${b.id}"] .nb-ci:last-of-type .nb-ed`); } }, icon('plus'), 'Add item'));
      return box;
    },
    reference(b) { return h('div.nb-ref', null, icon('link'), h('div', null, edit(b, 'title', { cls: 'nb-bt', ph: 'Reference', multi: false }), b.url ? h('a', { href: b.url, target: '_blank', rel: 'noopener noreferrer' }, new URL(b.url).hostname.replace(/^www\./, '')) : '', edit(b, 'note', { ph: 'Why it matters' }))); },
    divider() { return h('hr.nb-hr'); },
    image(b) { return h('figure.nb-fig', null, h('img', { src: src(b.asset), alt: b.caption || '' }), edit(b, 'caption', { cls: 'nb-cap', ph: 'Caption', multi: false })); },
    video(b) { return h('figure.nb-fig', null, h('video', { src: src(b.asset), controls: true, playsInline: true, preload: 'metadata' }), edit(b, 'caption', { cls: 'nb-cap', ph: 'Caption', multi: false })); },
    audio(b) { return h('figure.nb-fig', null, h('audio', { src: src(b.asset), controls: true, preload: 'metadata' }), edit(b, 'caption', { cls: 'nb-cap', ph: 'Caption', multi: false })); },
    format(b) {
      b.stages ||= []; b.keep ||= []; b.change ||= []; b.why ||= []; b.variations ||= [];
      const empty = !b.premise && !b.stages.length;
      const stages = h('ol.nb-stages', null, b.stages.map((s, k) => h('li', null, h('span.nb-sn', null, k + 1), h('div', null, edit(s, 'name', { cls: 'nb-bt', ph: 'Stage', multi: false }), edit(s, 'desc', { ph: 'What happens' }), edit(s, 'cue', { cls: 'nb-cue', ph: 'Music cue', multi: false })),
        h('button.nb-x', { ariaLabel: 'Remove stage', onclick: () => { b.stages.splice(k, 1); changed(); render(); } }, icon('x')))));
      return h('div.nb-struct', null,
        h('header', null, icon('columns'), edit(b, 'title', { cls: 'nb-bt', ph: 'Format', multi: false }), h('select.nb-sel', { onchange: e => { b.difficulty = e.target.value || undefined; changed(); } }, h('option', { value: '' }, 'Difficulty'), ['easy', 'medium', 'hard'].map(d => h('option', { value: d, selected: b.difficulty === d }, d[0].toUpperCase() + d.slice(1)))), askBtn('byte', 'develop', empty ? 'Write it with Byte' : 'Rework with Byte')),
        h('div.nb-pr', null, h('span', null, 'Premise'), edit(b, 'premise', { ph: 'The repeatable idea in one sentence' })),
        h('div.nb-pr', null, h('span', null, 'Mechanic'), edit(b, 'mechanic', { ph: 'transformation, duet, POV, challenge…' })),
        h('div.nb-sub', null, 'Stages'), stages, h('button.nb-add', { onclick: () => { b.stages.push({ name: '', desc: '' }); changed(); render(); } }, icon('plus'), 'Add stage'),
        h('div.nb-cols', null, h('div', null, h('div.nb-sub', null, 'Every copy keeps'), lines(b, 'keep', 'One per line')), h('div', null, h('div.nb-sub', null, 'Each creator changes'), lines(b, 'change', 'One per line'))),
        h('div.nb-cols', null, h('div', null, h('div.nb-sub', null, 'Why people join in'), lines(b, 'why', 'One per line')), h('div', null, h('div.nb-sub', null, 'Variations'), lines(b, 'variations', 'One per line'))));
    },
  };

  // ---- inserting blocks
  const TEMPLATES = {
    format: () => ({ type: 'format', premise: '', mechanic: '', stages: [{ name: 'Setup', desc: '' }, { name: 'Switch', desc: '', cue: '' }, { name: 'Payoff', desc: '' }], keep: [], change: [], why: [], variations: [] }),
    script: () => { const sn = i.blocks.find(b => b.type === 'snippet'); const d = sn ? +(sn.end - sn.start).toFixed(1) : 15; return { type: 'script', objective: '', songStart: sn?.start ?? 0, duration: d, aspect: '9:16', events: [{ start: 0, end: +(d * .3).toFixed(1), title: 'Hook', visual: '' }, { start: +(d * .3).toFixed(1), end: +(d * .7).toFixed(1), title: 'Build', visual: '' }, { start: +(d * .7).toFixed(1), end: d, title: 'Payoff', visual: '', sync: true }] }; },
    shots: () => ({ type: 'shots', shots: (i.blocks.find(b => b.type === 'script')?.events || []).map(ev => ({ title: ev.title, action: ev.visual, framing: ev.framing, movement: ev.camera, seconds: Math.ceil((ev.end - ev.start) * 1.8) + 3, takes: ev.sync ? 3 : 2, sync: ev.sync ? 'Land it on the beat' : undefined })) }),
  };
  const momentChoices = () => {
    const l = [], song = ctx.song();
    for (const c of ctx.board().items.filter(c => c.t === 'part')) l.push({ label: c.n || 'Snippet', sub: span(c.s, c.e), block: { type: 'snippet', asset: c.a, start: c.s, end: c.e, label: c.n, card: c.id } });
    if (song) { const hk = song.hook ?? song.analysis?.hooks?.[0]?.start ?? 0; l.push({ label: 'The hook', sub: span(hk, hk + 15), block: { type: 'snippet', asset: song.id, start: hk, end: Math.min(song.dur || hk + 15, hk + 15), label: 'Hook' } }); }
    return l;
  };
  function insertMenu(anchor, at, replaceId) {
    document.querySelector('.nb-pop')?.remove();
    const items = [
      ...Object.entries(STYLES).map(([k, v]) => ({ k: 'text-' + k, label: v, icon: k === 'heading' || k === 'subheading' ? 'h' : k === 'quote' ? 'quote' : 'doc', make: () => ({ type: 'text', style: k, text: '' }) })),
      { k: 'snippet', label: 'Song moment', sub: 'A part of the song to play', icon: 'music', sub2: momentChoices },
      { k: 'checklist', label: 'Checklist', icon: 'check', make: () => ({ type: 'checklist', items: [{ text: '' }] }) },
      { k: 'image', label: 'Image', icon: 'image', upload: 'image/*' }, { k: 'video', label: 'Video', icon: 'video', upload: 'video/*' }, { k: 'audio', label: 'Audio', icon: 'music', upload: 'audio/*' },
      { k: 'reference', label: 'Reference', sub: 'A link or a note', icon: 'link', ask: true },
      { k: 'divider', label: 'Divider', icon: 'minus', make: () => ({ type: 'divider' }) },
      { k: 'format', label: 'Format', sub: 'Template · a repeatable mechanism and its stages', icon: 'columns', make: TEMPLATES.format },
      { k: 'script', label: 'Script', sub: 'Template · a timed sequence over the song', icon: 'doc', make: TEMPLATES.script },
      { k: 'shots', label: 'Shot list', sub: 'Template · what to film, from the script', icon: 'video', make: TEMPLATES.shots },
    ];
    const put = blk => { const nbk = { id: uid(), ...blk }; if (replaceId) i.blocks.splice(i.blocks.findIndex(b => b.id === replaceId), 1, nbk); else i.blocks.splice(at, 0, nbk); changed(); pop.remove(); render(nbk.id); };
    const q = h('input.nb-q', { placeholder: 'Insert anything…', oninput: () => list(q.value) });
    const box = h('div.nb-pl');
    const list = (f = '') => box.replaceChildren(...items.filter(x => (x.label + ' ' + (x.sub || '')).toLowerCase().includes(f.toLowerCase())).map(x => h('button.nb-pi', { onclick: () => choose(x) }, icon(x.icon), h('span', null, h('b', null, x.label), x.sub ? h('small', null, x.sub) : ''))));
    const choose = x => {
      if (x.make) return put(x.make());
      if (x.sub2) { const l = x.sub2(); box.replaceChildren(...(l.length ? l.map(c => h('button.nb-pi', { onclick: () => put(c.block) }, icon('music'), h('span', null, h('b', null, c.label), h('small', null, c.sub)))) : [h('p.nb-none', null, 'Add the song or cut a snippet first.')])); return; }
      if (x.upload) { pop.remove(); return pick(files => { const [g] = take(files); ctx.own(g.a); g.saved.then(() => {}); put({ type: x.k, asset: g.a.id }); }, x.upload); }
      if (x.ask) { const url = prompt('Link (optional)') ?? ''; let ok = ''; try { if (url.trim()) ok = new URL(url.trim()).href; } catch { /* not a link */ } put({ type: 'reference', title: ok ? new URL(ok).hostname.replace(/^www\./, '') : 'Reference', url: ok || undefined, note: '' }); }
    };
    const pop = h('div.nb-pop', { onpointerdown: e => e.stopPropagation() }, q, box); list();
    document.body.append(pop);
    const r = anchor.getBoundingClientRect(); pop.style.left = Math.min(r.left, innerWidth - 300) + 'px'; pop.style.top = Math.min(r.bottom + 6, innerHeight - 380) + 'px';
    q.focus(); q.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); pop.remove(); } if (e.key === 'Enter') box.querySelector('button')?.click(); };
    setTimeout(() => addEventListener('pointerdown', function off(e) { if (!pop.contains(e.target)) { pop.remove(); removeEventListener('pointerdown', off); } }), 0);
  }
  const focusLast = sel => requestAnimationFrame(() => { const e = panel.querySelector(sel); if (e) { e.focus(); getSelection().selectAllChildren(e); getSelection().collapseToEnd(); } });

  // ---- reordering by dragging the grip
  function drag(e, b) {
    e.preventDefault(); const rows = [...panel.querySelectorAll('.nb-row')], line = h('div.nb-drop'); panel.querySelector('.nb-blocks').append(line);
    const row = e.target.closest('.nb-row'); row.classList.add('dragging'); let to = i.blocks.indexOf(b);
    const mv = m => { let k = rows.findIndex(r => { const x = r.getBoundingClientRect(); return m.clientY < x.top + x.height / 2; }); if (k < 0) k = rows.length; to = k; const ref = rows[k] || rows.at(-1), x = ref.getBoundingClientRect(), p = panel.querySelector('.nb-blocks').getBoundingClientRect(); line.style.top = (k < rows.length ? x.top : x.bottom) - p.top + 'px'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); line.remove(); row.classList.remove('dragging'); const from = i.blocks.indexOf(b); if (to > from) to--; if (to !== from) { i.blocks.splice(from, 1); i.blocks.splice(to, 0, b); changed(); } render(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  function menu(anchor) {
    document.querySelector('.nb-pop')?.remove();
    const pop = h('div.nb-pop.nb-menu', { onpointerdown: e => e.stopPropagation() },
      h('button.nb-pi', { onclick: () => { pop.remove(); closeIdea(); ctx.duplicate(i); } }, icon('copy'), h('span', null, h('b', null, 'Duplicate idea'))),
      h('button.nb-pi', { onclick: () => { pop.remove(); closeIdea(); ctx.focus(i); } }, icon('open'), h('span', null, h('b', null, 'Show on the board'))),
      h('hr'), h('button.nb-pi.danger', { onclick: () => { pop.remove(); if (confirm('Delete this idea from the board?')) { closeIdea(); ctx.remove(i); } } }, icon('x'), h('span', null, h('b', null, 'Delete idea'))));
    document.body.append(pop); const r = anchor.getBoundingClientRect(); pop.style.left = Math.max(8, r.right - 240) + 'px'; pop.style.top = r.bottom + 6 + 'px';
    setTimeout(() => addEventListener('pointerdown', function off(e) { if (!pop.contains(e.target)) { pop.remove(); removeEventListener('pointerdown', off); } }), 0);
  }

  // ---- the open idea: the narrative, the moment to hear, the storyboard, then free notes
  const FRAMING = [[/extreme close|ecu|macro/i, 2.5], [/close|cu\b|face/i, 1.6], [/medium close|mcu/i, 1.2], [/medium|mid|waist|half/i, 0.9], [/wide|full|long|ws\b|establish/i, 0.42]];
  function figure(framing) {
    const k = (FRAMING.find(([r]) => r.test(framing || '')) || [, 0.7])[1], s = svg('svg', { viewBox: '0 0 90 160', class: 'iv-fig', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMax slice' });
    if (k < 0.6) s.append(svg('line', { x1: 0, y1: 128, x2: 90, y2: 128, class: 'iv-hz' }));
    const g = svg('g', { transform: `translate(45 160) scale(${k}) translate(-45 -160)` });
    g.append(svg('circle', { cx: 45, cy: 74, r: 15 }), svg('path', { d: 'M13 160C13 114 28 97 45 97S77 114 77 160Z' })); s.append(g); return s;
  }
  const para = (label, obj, key, ph) => h('div.iv-p', null, h('span.iv-ri', null, label), ' ', edit(obj, key, { tag: 'span', cls: 'iv-pe', ph }));
  function story() {
    const p = pitchOf(i), sc = frames(i).script, out = [];
    let L = lead(i); if (!L) { L = { id: uid(), type: 'text', style: 'lead', text: '' }; i.blocks.unshift(L); }
    out.push(edit(L, 'text', { cls: 'iv-lead', ph: 'The idea in a sentence or two' }));
    if (p?.insight) out.push(para('Where it comes from.', p, 'insight', 'The understanding it grows from'));
    if (p) out.push(para('The first second.', p, 'hook', 'What it looks and sounds like'), para('How it spreads.', p, 'mechanic', 'What every copy repeats, and what each creator makes their own'), para('With the music.', p, 'feel', 'How the video moves with the song, and what lands on its hits'), para('Who starts it.', p, 'seeding', 'The first creators'));
    if (p?.insight && p.why) out.push(para('Why people join in.', p, 'why', 'Why they would make it, watch it and share it'));
    else out.push(h('button.iv-more', { onclick: () => { i.blocks.splice(1, 0, { id: uid(), type: 'pitch', hook: '', mechanic: '' }); changed(); render(); } }, icon('plus'), 'Write the pitch'));
    if (sc?.objective) out.push(para('The goal.', sc, 'objective', 'What the video must make people feel or do'));
    return h('section.iv-story', null, ...out);
  }
  const stamp = (m, key) => { // a time that becomes a field when clicked
    const t = h('button.iv-tt', { title: 'Change', onclick: () => { const f = num(m, key, { cls: 'iv-n' }); t.replaceWith(f); f.focus(); f.select(); f.onblur = () => render(); f.onkeydown = e => { if (e.key === 'Enter') f.blur(); }; } }, fmt(m[key]));
    return t;
  };
  function player() {
    const m = moment(i), F = frames(i);
    if (!m) { const l = momentChoices(); return h('section.iv-pl.iv-none', null, h('p', null, 'No moment of the song yet.'), l.length ? h('div.iv-picks', null, l.map(c => h('button', { onclick: () => { i.blocks.splice(1, 0, { id: uid(), ...c.block }); changed(); render(); } }, icon('music'), c.label, h('small', null, c.sub)))) : ''); }
    const len = Math.max(0.5, m.end - m.start), song = db.assets[m.asset], cur = h('span.iv-cur', null, fmt(m.start));
    const ph = h('i.iv-ph'), hov = h('i.iv-hov', null, h('em'));
    const wv = h('div.iv-wave', { role: 'slider', ariaLabel: 'Play from', 'aria-valuemin': m.start, 'aria-valuemax': m.end }, bars(m.asset, m.start, m.end, 120), ph, hov);
    const tick = (p, t) => { ph.style.left = p * 100 + '%'; wv.style.setProperty('--p', p * 100 + '%'); cur.textContent = fmt(t ?? m.start); };
    wv.onpointermove = e => { const r = wv.getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); hov.style.left = x * 100 + '%'; hov.firstChild.textContent = fmt(m.start + x * len); };
    wv.onclick = e => { const r = wv.getBoundingClientRect(), x = Math.max(0, Math.min(.99, (e.clientX - r.left) / r.width)); play(`v${i.id}`, m.asset, m.start, m.end, tick, m.start + x * len); };
    const base = F.script?.songStart ?? m.start;
    const marks = h('div.iv-marks', null, F.list.map((x, k) => x.start == null ? '' : (() => { const t = base + x.start, q = (t - m.start) / len; return q < 0 || q > 1 ? '' : h('span' + (x.sync ? '.sync' : ''), { style: `left:${q * 100}%`, title: x.title || `Shot ${k + 1}`, onclick: () => panel.querySelector(`[data-fr="${k}"] .iv-ac`)?.focus() }, k + 1); })()));
    return h('section.iv-pl', null,
      h('div.iv-plh', null, edit(m, 'label', { cls: 'iv-ml', ph: 'Song moment', multi: false }), h('span', null, `${song?.name || 'Song'} · ${len.toFixed(1)} s`)),
      h('div.iv-plb', null, playBtn(`v${i.id}`, m.asset, m.start, m.end, tick, 'iv-play'), h('div.iv-wv', null, marks, wv, h('div.iv-ts', null, stamp(m, 'start'), cur, stamp(m, 'end')))));
  }
  function storyboard() {
    const F = frames(i), list = F.list, aspect = (F.script?.aspect || '9:16').replace(':', ' / ');
    const total = list.reduce((s, x) => s + (x.end != null ? x.end - x.start : 0), 0);
    const add = () => {
      if (F.block?.type === 'shots') F.block.shots.push({ title: '', action: '', takes: 2, seconds: 4 });
      else if (F.block?.type === 'script') { const last = F.block.events.at(-1); F.block.events.push({ start: last ? last.end : 0, end: (last ? last.end : 0) + 2, title: '', visual: '' }); }
      else i.blocks.push({ id: uid(), type: 'shots', shots: [{ title: '', action: '', takes: 2, seconds: 4 }] });
      changed(); render(); requestAnimationFrame(() => panel.querySelector('.iv-fr:last-of-type .iv-ac')?.focus());
    };
    const frame = (x, k) => {
      const o = x.obj, actKey = x.src === 'shot' ? 'action' : 'visual', moveKey = x.src === 'shot' ? 'movement' : 'camera';
      const when = x.start != null ? `${fmt(x.start)}–${fmt(x.end)}` : x.seconds ? `${x.seconds} s` : '';
      return h('figure.iv-fr' + (x.done ? '.done' : ''), { 'data-fr': k },
        h('div.iv-shot', { style: `aspect-ratio:${aspect}` }, figure(x.framing), h('span.iv-no', null, String(k + 1).padStart(2, '0')), when ? h('span.iv-tm', null, when) : '',
          edit(o.text == null && x.beat?.text ? x.beat : o, 'text', { cls: 'iv-ost', ph: 'On-screen text', multi: false }), x.sync ? h('i.iv-sync', { title: typeof x.sync === 'string' ? x.sync : 'On the beat' }, icon('music')) : '',
          x.src === 'shot' ? h('button.iv-done', { ariaLabel: x.done ? 'Filmed' : 'Mark as filmed', title: x.done ? 'Filmed' : 'Mark as filmed', onclick: () => { o.done = !o.done; changed(); render(); } }, icon('check')) : '',
          h('button.iv-x', { ariaLabel: 'Remove shot', title: 'Remove shot', onclick: () => { const l = x.src === 'shot' ? F.block.shots : F.block.events; l.splice(l.indexOf(o), 1); changed(); render(); } }, icon('x'))),
        h('figcaption', null, edit(o, actKey, { cls: 'iv-ac', ph: 'What happens' }), h('div.iv-fm', null, edit(o, 'framing', { tag: 'span', ph: 'Framing', multi: false }), h('span.iv-dot', null, '·'), edit(o, moveKey, { tag: 'span', ph: 'Camera', multi: false }))));
    };
    return h('section.iv-sb', null,
      h('header.iv-sbh', null, h('h2', null, 'Shot list'), list.length ? h('span', null, `${list.length} shots${total ? ` · ${Math.round(total)} s` : ''}`) : '', h('span.sp'),
        F.script ? '' : askBtn('byte', 'develop', 'Script it with Byte'), askBtn('cut', 'shoot', list.length ? 'Rework with Cut' : 'Plan it with Cut'), F.script ? askBtn('cut', 'edit', 'Edit the video with Cut') : ''),
      list.length ? h('div.iv-frames', null, list.map(frame), h('button.iv-addf', { style: `aspect-ratio:${aspect}`, onclick: add, ariaLabel: 'Add a shot' }, icon('plus'), 'Add a shot'))
        : h('div.iv-frames.iv-empty', null, [0, 1, 2].map(k => h('div.iv-fr.ghost', null, h('div.iv-shot', { style: `aspect-ratio:${aspect}` }, figure(['wide', 'medium', 'close'][k])))), h('p', null, 'No shots yet. Ask Cut to plan them from the idea, or ', h('button.iv-link', { onclick: add }, 'add the first one'), '.')));
  }
  function render(focusId) {
    const scroll = panel.scrollTop, by = DOTS[i.by], used = new Set([lead(i), pitchOf(i), moment(i)].filter(Boolean));
    const title = h('h1.iv-ti', { contentEditable: 'true', 'data-ph': 'Untitled idea' }, i.title || '');
    title.oninput = () => { i.title = title.innerText.trim(); changed(); };
    title.onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); panel.querySelector('.iv-lead')?.focus(); } };
    const rest = i.blocks.filter(b => !used.has(b) && b.type !== 'script' && b.type !== 'shots' && b.type !== 'pitch');
    const notes = h('div.nb-blocks.iv-notes', null, rest.map(b => h('div.nb-row', { 'data-b': b.id },
      h('div.nb-gut', null, h('button.nb-grip', { ariaLabel: 'Drag to move', title: 'Drag to move', onpointerdown: e => drag(e, b) }, icon('grip')),
        h('button.nb-del', { ariaLabel: 'Delete block', title: 'Delete block', onclick: () => { i.blocks.splice(i.blocks.indexOf(b), 1); changed(); render(); } }, icon('x'))),
      h('div.nb-c', null, (R[b.type] || (() => h('p.nb-none', null, `A ${b.type} block`)))(b)))));
    const adder = h('button.nb-adder', { onclick: e => insertMenu(e.currentTarget, i.blocks.length) }, icon('plus'), 'Add a note, an image, a reference… or type / in an empty line');
    panel.replaceChildren(
      h('header.iv-hd', null, by ? h('span.iv-by', null, avatar(by.id, { size: 26 }), h('span', null, h('b', null, by.name), ' had this idea')) : h('span.iv-by', null, 'Idea'), h('span.sp'),
        h('button.iv-ask', { title: 'Talk to Byte about this idea', onclick: () => { closeIdea(); ctx.chat('byte', i); } }, avatar('byte', { size: 22 }), 'Ask Byte'),
        h('button.nb-icon', { ariaLabel: 'More', onclick: e => menu(e.currentTarget) }, icon('more')),
        h('button.nb-icon', { ariaLabel: 'Close', onclick: closeIdea }, icon('x'))),
      h('article.iv', null, title, story(), player(), storyboard(), h('section.iv-nt', null, rest.length ? h('h2', null, 'Notes') : '', notes, adder)));
    panel.scrollTop = scroll;
    if (focusId) focusLast(`[data-b="${focusId}"] .nb-ed`);
    else if (!i.title && !lead(i)?.text) requestAnimationFrame(() => title.focus());
  }
  render();
}

export const blankIdea = () => ({ t: 'idea', title: '', kind: 'idea', blocks: [{ id: uid(), type: 'text', style: 'lead', text: '' }], w: 300, h: 300 });
