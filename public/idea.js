// Idea cards. On the board: a white card with the idea's title and a preview of its blocks.
// Opened: a notebook of blocks — text in several styles, the pitch, song moments, a format, a timed script,
// a shot list, checklists, media and references — that the person and the Dots both write in.
import { h, icon, db, src, wave, pick, take, api } from './app.js';
import { time, uid } from './media.js';
import { DOTS, avatar } from './dots.js';

const STYLES = { body: 'Text', lead: 'Lead', heading: 'Heading', subheading: 'Subheading', quote: 'Quote', callout: 'Callout' };
const KIND = { idea: 'Idea', opportunity: 'Opportunity' };
const FRICTION = { low: 'Low effort', medium: 'Medium effort', high: 'High effort' };
const fmt = s => time(Math.max(0, s || 0));
const span = (a, b) => `${fmt(a)}–${fmt(b)}`;

// ---- one player for song moments on cards and in notebooks
const audio = new Audio(); let playing = null, raf = 0;
function play(key, asset, start, end, onTick) {
  if (playing?.key === key) return stop();
  stop(); playing = { key, onTick, start, end };
  if (audio.dataset.a !== asset) { audio.src = src(asset); audio.dataset.a = asset; }
  const go = () => { audio.currentTime = start; audio.play().catch(stop); tick(); };
  audio.readyState >= 1 ? go() : audio.addEventListener('loadedmetadata', go, { once: true });
  paintPlaying();
}
function tick() {
  cancelAnimationFrame(raf); if (!playing) return;
  const { start, end, onTick } = playing;
  if (audio.currentTime >= end - 0.02) return stop();
  onTick?.((audio.currentTime - start) / (end - start)); raf = requestAnimationFrame(tick);
}
function stop() { cancelAnimationFrame(raf); const p = playing; playing = null; audio.pause(); p?.onTick?.(0); paintPlaying(); }
const paintPlaying = () => document.querySelectorAll('[data-play]').forEach(b => b.classList.toggle('on', b.dataset.play === playing?.key));
const playBtn = (key, asset, start, end, bar) => h('button.ic-play', { 'data-play': key, ariaLabel: 'Play this part of the song', onclick: e => { e.stopPropagation(); play(key, asset, start, end, p => bar?.style.setProperty('--p', p * 100 + '%')); } }, icon('play'), icon('pause'));
function miniWave(asset, start, end, n = 48) {
  const a = db.assets[asset], k = a?.peaks?.length || 0, d = a?.dur || 1, from = Math.floor(start / d * k), to = Math.max(from + 4, Math.ceil(end / d * k));
  return h('span.ic-wave', null, wave(a?.peaks?.slice(from, to), n, () => 'currentColor'), h('i.ic-ph'));
}

// ---- what a card shows by default: the summary, the song moment, the hook, and a line for each developed block
const defaultPreview = blocks => {
  const out = [], lead = blocks.find(b => b.type === 'text' && b.text?.trim());
  if (lead) out.push(lead.id);
  for (const t of ['snippet', 'pitch', 'format', 'script', 'shots', 'checklist', 'image']) { const b = blocks.find(x => x.type === t); if (b) out.push(b.id); }
  return out;
};
export const previewIds = i => (Array.isArray(i.preview) ? i.preview : defaultPreview(i.blocks || []));

// =====================================================================  the card on the board
export function ideaCard(i, e, ctx) {
  const blocks = i.blocks || [], show = new Set(previewIds(i)), by = DOTS[i.by];
  e.append(h('header.ic-hd', null, h('span.ic-k', null, icon('bulb'), KIND[i.kind] || 'Idea'), by ? avatar(by.id, { size: 20 }) : ''));
  e.append(h('b.ic-ti' + (i.title ? '' : '.empty'), null, i.title || 'Untitled idea'));
  const body = h('div.ic-pv');
  for (const b of blocks.filter(b => show.has(b.id))) {
    if (b.type === 'text' && b.text) body.append(h('p.ic-tx.' + (b.style || 'body'), null, b.text));
    else if (b.type === 'snippet') { const w = miniWave(b.asset, b.start, b.end, 40); body.append(h('div.ic-sn', null, playBtn(`c${i.id}${b.id}`, b.asset, b.start, b.end, w), w, h('span', null, span(b.start, b.end), b.label ? h('em', null, ' · ' + b.label) : ''))); }
    else if (b.type === 'pitch') body.append(h('div.ic-pi', null, h('span', null, 'Hook'), h('p', null, b.hook)));
    else if (b.type === 'format') body.append(h('div.ic-chip', null, icon('columns'), `Format · ${b.stages?.length || 0} stages`));
    else if (b.type === 'script') body.append(h('div.ic-chip', null, icon('doc'), `Script · ${Math.round(b.duration || 0)} s · ${b.events?.length || 0} beats`));
    else if (b.type === 'shots') body.append(h('div.ic-chip', null, icon('video'), `Shot list · ${(b.shots || []).filter(s => s.done).length}/${b.shots?.length || 0} filmed`));
    else if (b.type === 'checklist') body.append(h('div.ic-chip', null, icon('check'), `${b.title || 'Checklist'} · ${(b.items || []).filter(x => x.done).length}/${b.items?.length || 0}`));
    else if (b.type === 'image' && db.assets[b.asset]) body.append(h('img.ic-img', { src: src(b.asset), alt: '' }));
  }
  if (!body.children.length) body.append(h('p.ic-tx.empty', null, 'Open to write the idea.'));
  e.append(body);
  const friction = blocks.find(b => b.type === 'pitch')?.friction;
  e.append(h('footer.ic-ft', null,
    (i.tags || []).slice(0, 2).map(t => h('span.ic-tag', null, t)), friction ? h('span.ic-tag.' + friction, null, FRICTION[friction]) : '',
    i.facts?.length ? h('span.ic-src', { title: 'Knowledge-base facts this idea rests on' }, `${i.facts.length} sources`) : '',
    h('button.ic-open', { onclick: ev => { ev.stopPropagation(); ctx.open(i); } }, 'Open')));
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
  const panel = h('div.nb', { role: 'dialog', ariaLabel: 'Idea' });
  const layer = h('div.nb-layer', { onpointerdown: e => { if (e.target === layer) closeIdea(); } }, panel);
  const keys = e => { if (e.key === 'Escape' && !document.querySelector('.nb-pop')) { e.stopPropagation(); if (panel.contains(document.activeElement)) document.activeElement.blur(); else closeIdea(); } };
  addEventListener('keydown', keys, true);
  nb = { i, ctx, el: layer, keys, render: () => render(), adopt: n => { clearTimeout(timer); i = n; i.blocks ||= []; nb.i = i; render(); } };
  document.body.append(layer);
  panel.addEventListener('paste', e => { if (!e.target.isContentEditable) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  panel.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key) && e.target.isContentEditable) e.preventDefault(); });
  panel.addEventListener('drop', e => { if (e.target.isContentEditable) e.preventDefault(); });

  // ---- small editable pieces bound to a field
  const edit = (obj, key, { ph = '', cls = '', multi = true, onEnter } = {}) => {
    const e = h('div.nb-ed' + (cls ? '.' + cls : ''), { contentEditable: 'true', 'data-ph': ph, spellcheck: true }, obj[key] ?? '');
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
    pitch(b) {
      const row = (label, key, ph) => h('div.nb-pr', null, h('span', null, label), edit(b, key, { ph }));
      const fr = h('select.nb-sel', { onchange: e => { b.friction = e.target.value || undefined; changed(); } }, h('option', { value: '' }, '—'), Object.entries(FRICTION).map(([k, v]) => h('option', { value: k, selected: b.friction === k }, v)));
      return h('div.nb-pitch', null, row('Hook', 'hook', 'What the first second looks and sounds like'), row('Mechanic', 'mechanic', 'What every copy repeats, and what each creator changes'),
        row('Song moment', 'moment', 'Which part of the song, and why'), row('Why it fits', 'why', 'The audience and artist reasons'), row('Seeding', 'seeding', 'Which creators, how many'),
        h('div.nb-pr', null, h('span', null, 'Effort'), h('div.nb-fr', null, fr, edit(b, 'frictionNote', { ph: 'What a creator needs' }))));
    },
    snippet(b) {
      const a = db.assets[b.asset], w = miniWave(b.asset, b.start, b.end, 90);
      return h('div.nb-snip', null, playBtn(`n${i.id}${b.id}`, b.asset, b.start, b.end, w), h('div.nb-snip-m', null, h('div.nb-snip-t', null, h('b', null, b.label || 'Song moment'), h('span', null, `${a?.name || 'Song'} · ${span(b.start, b.end)} · ${(b.end - b.start).toFixed(1)} s`)), w),
        h('span.nb-snip-n', null, num(b, 'start', { step: 0.1 }), '–', num(b, 'end', { step: 0.1 })));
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
    script(b) {
      b.events ||= []; b.duration ||= 15;
      const song = ctx.song(), from = b.songStart ?? 0, dur = b.duration;
      // the timeline: the song under the video's length, with each beat of the script laid over it
      const tl = h('div.nb-tl', null, song ? miniWave(song.id, from, from + dur, 120) : '', ...b.events.map((ev, k) => h('span.nb-ev' + (ev.sync ? '.sync' : ''), { style: `left:${Math.min(100, ev.start / dur * 100)}%;width:${Math.max(1.5, Math.min(100, (ev.end - ev.start) / dur * 100))}%`, title: `${ev.title} ${ev.start}–${ev.end} s`, onclick: () => panel.querySelector(`[data-ev="${b.id}-${k}"] .nb-ed`)?.focus() }, k + 1)));
      const ticks = h('div.nb-ticks', null, ...Array.from({ length: Math.floor(dur) + 1 }, (_, s) => s % Math.max(1, Math.round(dur / 6)) ? '' : h('span', { style: `left:${s / dur * 100}%` }, s + 's')));
      const rows = b.events.map((ev, k) => h('div.nb-evr', { 'data-ev': `${b.id}-${k}` },
        h('div.nb-evt', null, h('span.nb-sn', null, k + 1), num(ev, 'start'), '–', num(ev, 'end'), ev.sync ? h('em.nb-sync', null, 'on the beat') : ''),
        h('div.nb-evb', null, edit(ev, 'title', { cls: 'nb-bt', ph: 'Beat', multi: false }), edit(ev, 'visual', { ph: 'What we see' }),
          h('div.nb-evm', null, edit(ev, 'text', { ph: 'On-screen text', multi: false }), edit(ev, 'framing', { ph: 'Framing', multi: false }), edit(ev, 'camera', { ph: 'Camera', multi: false }), edit(ev, 'transition', { ph: 'Transition', multi: false }),
            h('label.nb-tog', null, h('input', { type: 'checkbox', checked: !!ev.sync, onchange: e => { ev.sync = e.target.checked; changed(); render(); } }), 'Sync'))),
        h('button.nb-x', { ariaLabel: 'Remove beat', onclick: () => { b.events.splice(k, 1); changed(); render(); } }, icon('x'))));
      return h('div.nb-struct', null,
        h('header', null, icon('doc'), edit(b, 'title', { cls: 'nb-bt', ph: 'Script', multi: false }), h('span.nb-meta', null, num(b, 'duration', { step: 0.5, min: 1 }), 's from song ', num(b, 'songStart', { step: 0.1 }), 's'),
          h('select.nb-sel', { onchange: e => { b.aspect = e.target.value; changed(); } }, ['9:16', '1:1', '16:9'].map(r => h('option', { selected: (b.aspect || '9:16') === r }, r))),
          song ? playBtn(`s${i.id}${b.id}`, song.id, from, from + dur, tl) : '', askBtn('byte', 'develop', b.events.length ? 'Rework with Byte' : 'Write it with Byte')),
        h('div.nb-pr', null, h('span', null, 'Objective'), edit(b, 'objective', { ph: 'What this video must make people feel or do' })),
        h('div.nb-tlw', null, tl, ticks), h('div.nb-evs', null, rows),
        h('button.nb-add', { onclick: () => { const last = b.events.at(-1); b.events.push({ start: last ? last.end : 0, end: Math.min(dur, (last ? last.end : 0) + 2), title: '', visual: '' }); changed(); render(); } }, icon('plus'), 'Add beat'));
    },
    shots(b) {
      b.shots ||= [];
      const done = b.shots.filter(s => s.done).length;
      return h('div.nb-struct', null,
        h('header', null, icon('video'), edit(b, 'title', { cls: 'nb-bt', ph: 'Shot list', multi: false }), h('span.nb-meta', null, `${done}/${b.shots.length} filmed`), askBtn('cut', 'shoot', b.shots.length ? 'Rework with Cut' : 'Plan it with Cut')),
        h('div.nb-shots', null, b.shots.map((s, k) => h('div.nb-shot' + (s.done ? '.done' : ''), null,
          h('input', { type: 'checkbox', checked: !!s.done, ariaLabel: 'Filmed', onchange: e => { s.done = e.target.checked; changed(); render(); } }),
          h('div', null, h('div.nb-shot-t', null, edit(s, 'title', { cls: 'nb-bt', ph: 'Shot', multi: false }), s.required === false ? h('em', null, 'nice to have') : ''), edit(s, 'action', { ph: 'What happens' }),
            h('div.nb-evm', null, edit(s, 'framing', { ph: 'Framing', multi: false }), edit(s, 'movement', { ph: 'Movement', multi: false }), edit(s, 'location', { ph: 'Location', multi: false }),
              h('span.nb-meta', null, num(s, 'seconds', { step: 1 }), 's ·', num(s, 'takes', { step: 1, min: 1 }), 'takes')), s.sync ? h('div.nb-cue', null, '♪ ' + s.sync) : ''),
          h('button.nb-x', { ariaLabel: 'Remove shot', onclick: () => { b.shots.splice(k, 1); changed(); render(); } }, icon('x'))))),
        h('button.nb-add', { onclick: () => { b.shots.push({ title: '', action: '', takes: 2, seconds: 6 }); changed(); render(); } }, icon('plus'), 'Add shot'));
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
      { k: 'pitch', label: 'Pitch', sub: 'Hook, mechanic, moment, why', icon: 'bulb', make: () => ({ type: 'pitch', hook: '', mechanic: '' }) },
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
  const togglePreview = b => { const s = new Set(previewIds(i)); s.has(b.id) ? s.delete(b.id) : s.add(b.id); i.preview = i.blocks.map(x => x.id).filter(id => s.has(id)); changed(); render(); };

  // ---- the sources an idea rests on, read from the knowledge base when opened
  function sources() {
    const box = h('div.nb-srcs');
    if (!i.facts?.length) return '';
    const btn = h('button.nb-srcb', { onclick: async () => {
      if (box.childElementCount) { box.replaceChildren(); return; }
      box.append(h('p.nb-none', null, 'Reading the knowledge base…'));
      const got = await Promise.all(i.facts.map(f => api('/api/kb/get?id=' + f).catch(() => null)));
      box.replaceChildren(...got.filter(Boolean).map(g => h('div.nb-src', null, h('p', null, g.fact.text), h('small', null, `${g.fact.name} · ${g.fact.topic.replace(/[._]/g, ' ')} · ${g.fact.basis}`, g.fact.url ? h('a', { href: g.fact.url, target: '_blank', rel: 'noopener noreferrer' }, ' · ' + new URL(g.fact.url).hostname.replace(/^www\./, '')) : ''))));
    } }, icon('info'), `Rests on ${i.facts.length} ${i.facts.length === 1 ? 'fact' : 'facts'} from the knowledge base`);
    return h('div', null, btn, box);
  }

  function menu(anchor) {
    document.querySelector('.nb-pop')?.remove();
    const pop = h('div.nb-pop.nb-menu', { onpointerdown: e => e.stopPropagation() },
      h('button.nb-pi', { onclick: () => { pop.remove(); i.preview = null; changed(); render(); } }, icon('eye'), h('span', null, h('b', null, 'Reset board preview'))),
      h('button.nb-pi', { onclick: () => { pop.remove(); closeIdea(); ctx.duplicate(i); } }, icon('copy'), h('span', null, h('b', null, 'Duplicate idea'))),
      h('button.nb-pi', { onclick: () => { pop.remove(); closeIdea(); ctx.focus(i); } }, icon('open'), h('span', null, h('b', null, 'Show on the board'))),
      h('hr'), h('button.nb-pi.danger', { onclick: () => { pop.remove(); if (confirm('Delete this idea from the board?')) { closeIdea(); ctx.remove(i); } } }, icon('x'), h('span', null, h('b', null, 'Delete idea'))));
    document.body.append(pop); const r = anchor.getBoundingClientRect(); pop.style.left = Math.max(8, r.right - 240) + 'px'; pop.style.top = r.bottom + 6 + 'px';
    setTimeout(() => addEventListener('pointerdown', function off(e) { if (!pop.contains(e.target)) { pop.remove(); removeEventListener('pointerdown', off); } }), 0);
  }

  function render(focusId, toEnd) {
    const scroll = panel.scrollTop, by = DOTS[i.by], shown = new Set(previewIds(i));
    const title = h('h1.nb-ti', { contentEditable: 'true', 'data-ph': 'Untitled idea' }, i.title || '');
    title.oninput = () => { i.title = title.innerText.trim(); changed(); };
    title.onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); panel.querySelector('.nb-row .nb-ed')?.focus(); } };
    const kind = h('select.nb-kind', { onchange: e => { i.kind = e.target.value; changed(); } }, Object.entries(KIND).map(([k, v]) => h('option', { value: k, selected: (i.kind || 'idea') === k }, v)));
    const blocks = h('div.nb-blocks', null, i.blocks.map(b => h('div.nb-row', { 'data-b': b.id },
      h('div.nb-gut', null, h('button.nb-grip', { ariaLabel: 'Drag to move', title: 'Drag to move', onpointerdown: e => drag(e, b) }, icon('grip')),
        h('button.nb-eye' + (shown.has(b.id) ? '.on' : ''), { ariaLabel: 'Show on the board card', title: shown.has(b.id) ? 'Shown on the board card' : 'Show on the board card', onclick: () => togglePreview(b) }, icon('eye')),
        h('button.nb-del', { ariaLabel: 'Delete block', title: 'Delete block', onclick: () => { i.blocks.splice(i.blocks.indexOf(b), 1); changed(); render(); } }, icon('x'))),
      h('div.nb-c', null, (R[b.type] || (() => h('p.nb-none', null, `A ${b.type} block`)))(b)))));
    const adder = h('button.nb-adder', { onclick: e => insertMenu(e.currentTarget, i.blocks.length) }, icon('plus'), 'Add a block, or type / in an empty line');
    panel.replaceChildren(
      h('header.nb-hd', null, h('span.nb-k', null, icon('bulb'), kind), by ? h('span.nb-by', null, avatar(by.id, { size: 18 }), `Written by ${by.name}`) : '', h('span.sp'),
        h('button.nb-icon', { ariaLabel: 'More', onclick: e => menu(e.currentTarget) }, icon('more')),
        h('button.nb-icon.nb-chat', { ariaLabel: 'Talk to Byte about this idea', title: 'Talk to Byte about this idea', onclick: () => { closeIdea(); ctx.chat('byte', i); } }, avatar('byte', { size: 24 })),
        h('button.nb-icon', { ariaLabel: 'Close', onclick: closeIdea }, icon('x'))),
      title, h('div.nb-sub-hd', null, (i.tags || []).map(t => h('span.ic-tag', null, t)), sources()),
      blocks, adder,
      h('div.nb-next', null, h('span', null, 'Develop it'), askBtn('byte', 'develop', 'Script and format'), askBtn('cut', 'shoot', 'Shot list'), askBtn('cut', 'edit', 'Edit to the song')));
    panel.scrollTop = scroll;
    if (focusId) focusLast(`[data-b="${focusId}"] .nb-ed`);
    else if (!i.title && !i.blocks.some(b => b.text)) requestAnimationFrame(() => title.focus());
  }
  render();
}

export const blankIdea = () => ({ t: 'idea', title: '', kind: 'idea', blocks: [{ id: uid(), type: 'text', style: 'lead', text: '' }], w: 300, h: 300 });
