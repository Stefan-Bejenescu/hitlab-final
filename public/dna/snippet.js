// Song Snippet: draggable white preview card, compact board card appearance (Reference Image 3),
// and ~480px floating Song Snippet inspector modal (Reference Image 4).
import { h, icon, src, wave } from '../app.js';
import { time } from '../media.js';
import { slicePeaks } from './moments.js';

const fmt = sec => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const COMP_KINDS = new Map([
  ['idea', { action: 'idea', label: 'Embed in Notebook' }],
  ['text', { action: 'idea', label: 'Pair with Snippet' }],
  ['note', { action: 'idea', label: 'Embed in Idea' }],
  ['social_account', { action: 'idea', label: 'Compose in Notebook' }],
  ['reference', { action: 'idea', label: 'Pair in Notebook' }],
  ['vid', { action: 'video', label: 'Compose with Video' }],
  ['video', { action: 'video', label: 'Pair in Notebook' }],
  ['image', { action: 'video', label: 'Pair in Notebook' }],
  ['file', { action: 'video', label: 'Create Notebook rough cut' }],
  ['gallery', { action: 'editor', label: 'Attach to Gallery' }],
  ['footage', { action: 'video', label: 'Compose with Footage' }],
  ['clip', { action: 'format', label: 'Attach to Format' }],
  ['opportunity', { action: 'idea', label: 'Compose with Opportunity' }],
  ['concept', { action: 'format', label: 'Compose with Concept' }],
  ['timeline', { action: 'editor', label: 'Insert in Editor' }],
  ['editplan', { action: 'editor', label: 'Insert in Edit Plan' }],
]);

export function compatibleTargetInfo(cardEl) {
  if (!cardEl) return null;
  const kind = cardEl.dataset.kind || cardEl.dataset.t || '';
  const hit = COMP_KINDS.get(kind);
  if (!hit) return null;
  return { ...hit, id: cardEl.dataset.id, kind, title: cardEl.dataset.title || kind };
}

function buildMiniBars(peaks, dur, start, end, n = 44) {
  const vals = slicePeaks(peaks, dur, start, end, n);
  return h('div.sn-wf-bars', null, vals.map(v => h('i', { style: `--h:${Math.round(v * 100)}%` })));
}

/** Drag a snippet out of Creative Moments onto open board canvas or a compatible composition card. */
export function startSnippetDrag(downEvent, snap, layer, onDropResult) {
  if (downEvent.button) return;
  downEvent.preventDefault();
  const x0 = downEvent.clientX, y0 = downEvent.clientY;
  let ghost = null, pill = null, overCard = null;
  const highlighted = [];

  const markCompat = on => {
    for (const el of document.querySelectorAll('#board .it')) {
      const info = compatibleTargetInfo(el);
      if (on && info) {
        el.classList.add('sn-compat');
        highlighted.push(el);
      } else {
        el.classList.remove('sn-compat', 'sn-over');
      }
    }
    if (!on) highlighted.length = 0;
  };

  const cleanup = () => {
    removeEventListener('pointermove', onMove, true);
    removeEventListener('pointerup', onUp, true);
    removeEventListener('pointercancel', onCancel, true);
    removeEventListener('keydown', onKey, true);
    ghost?.remove();
    pill?.remove();
    layer?.classList.remove('so-drag');
    markCompat(false);
  };

  const onKey = k => {
    if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); cleanup(); }
  };

  const onMove = m => {
    if (!ghost && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
    if (!ghost) {
      ghost = h('div.sn-ghost', null,
        h('div.sn-g-top', null, icon('eq'), h('span', null, 'Song snippet')),
        h('div.sn-g-song', null,
          snap.art ? h('img.sn-g-art', { src: snap.art, alt: '' }) : h('span.sn-g-art.na', null, icon('disc')),
          h('div', null, h('b', null, snap.songName), snap.artist ? h('small', null, snap.artist) : '')),
        h('div.sn-g-wf', null,
          h('span.sn-g-play', null, icon('play')),
          buildMiniBars(snap.peaks, snap.dur, snap.start, snap.end, 36)),
        h('div.sn-g-tm', null, h('span', null, fmt(snap.start)), h('span', null, fmt(snap.end))),
        h('div.sn-g-ft', null, h('b', null, snap.title), h('span', null, `${Math.round(snap.duration)}s`)));
      pill = h('div.sn-drop-pill', { hidden: true });
      document.body.append(ghost, pill);
      layer?.classList.add('so-drag');
      markCompat(true);
    }

    ghost.style.left = `${m.clientX}px`;
    ghost.style.top = `${m.clientY}px`;
    const under = document.elementFromPoint(m.clientX, m.clientY)?.closest?.('#board .it');
    const comp = under ? compatibleTargetInfo(under) : null;
    if (overCard && overCard !== under) overCard.classList.remove('sn-over');
    overCard = comp ? under : null;
    if (overCard) {
      overCard.classList.add('sn-over');
      pill.hidden = false;
      pill.textContent = `${comp.label}${comp.title ? `: ${comp.title.slice(0, 26)}` : ''}`;
      pill.style.left = `${m.clientX}px`;
      pill.style.top = `${m.clientY - 76}px`;
    } else {
      pill.hidden = true;
    }
  };

  const onUp = m => {
    if (!ghost) return cleanup();
    const under = document.elementFromPoint(m.clientX, m.clientY)?.closest?.('#board .it');
    const comp = under ? compatibleTargetInfo(under) : null;
    cleanup();
    onDropResult?.({
      x: m.clientX,
      y: m.clientY,
      snap,
      target: comp,
    });
  };

  const onCancel = () => cleanup();

  addEventListener('pointermove', onMove, true);
  addEventListener('pointerup', onUp, true);
  addEventListener('pointercancel', onCancel, true);
  addEventListener('keydown', onKey, true);
}

/** Compact white editorial Song Snippet card for board items (t: 'part'). */
export function renderSnippetBoardCard(i, e, a, { playBtn, span, where, toggle, fresh, save, openInspector, waveFn }) {
  const [s, z] = span(i), d = Math.max(0.5, z - s);
  const artistName = i.artist || a?.artist || '';
  const songTitle = i.songName || a?.name || 'Song';
  const snipTitle = i.n || 'Song snippet';
  const peaks = i.pk || slicePeaks(a?.peaks, a?.dur || d, s, z, 48);
  const art = a?.thumb ? h('img.sn-b-art', { src: a.thumb, alt: '' }) : h('span.sn-b-art.na', null, icon('disc'));
  const menuBtn = h('button.ex.sn-more', { title: 'Inspect snippet', ariaLabel: 'Inspect snippet', onclick: ev => { ev.stopPropagation(); openInspector(); } }, '•••');

  const w = h('div.wr.sn-b-wf', { role: 'slider', ariaLabel: 'Snippet position', 'aria-valuemin': 0, 'aria-valuemax': 100 },
    waveFn(peaks, 44, () => '#b89678'),
    h('i.ph'),
    h('i.gh'));

  const at = m => { const b = w.getBoundingClientRect(); return Math.max(0, Math.min(1, (m.clientX - b.left) / b.width)); };
  w.onpointermove = m => {
    const k = at(m);
    w.style.setProperty('--g', k * 100 + '%');
    w.lastChild.dataset.t = fmt(s + k * d);
    w.lastChild.classList.toggle('rt', k > .8);
  };
  w.onpointerdown = m => {
    if (m.button) return;
    m.stopPropagation();
    const k = at(m);
    toggle(i, s + k * d);
  };

  e.classList.add('sn-card');
  e.append(
    h('div.sn-b-top', null, h('span.sn-b-k', null, icon('eq'), 'Song snippet'), menuBtn),
    h('div.sn-b-song', null, art, h('div.sn-b-meta', null, h('strong', null, songTitle), artistName ? h('span', null, artistName) : '')),
    h('div.sn-b-box', null,
      h('div.sn-b-row', null, playBtn(i), w),
      h('div.sn-b-tms', null, h('span.ct', null, h('b', null, fmt(s))), h('span', null, fmt(z)))),
    h('div.sn-b-ft', null, h('b', null, snipTitle), h('span.sn-b-dur', null, `${Math.round(d)}s`)));
}

/** Compact ~480px white floating inspector when double-clicking a Song Snippet card (Reference Image 4). */
export function openSnippetInspector(item, songAsset, {
  artistName,
  onSaveBoundaries,
  onExploreSongDna,
  onFocusSource,
}) {
  const existingLayer = document.querySelector('.sn-insp-layer');
  existingLayer?.remove();

  const dur = Math.max(1, songAsset?.dur || item.e || 136);
  let start = Number(item.s ?? 0);
  let end = Number(item.e ?? Math.min(dur, start + 14));
  let edited = false;

  const peaks = songAsset?.peaks || [];
  const songTitle = item.songName || songAsset?.name || 'Untitled';
  const art = songAsset?.thumb || null;
  const meta = item.sn || {};
  const syncCues = meta.syncCues || [];
  const affordances = meta.affordances || [];
  const contour = meta.contour || '';
  const character = meta.musicalCharacter || 'Non-destructive musical excerpt anchored to the canonical recording.';

  const au = new Audio(src(item.a || songAsset?.id));
  let looping = !!item.lp;
  let raf = 0;

  // Context window shows subtle dimmed audio slightly before & after [start, end]
  const ctxPad = () => Math.max(2, (end - start) * 0.22);
  const wStart = () => Math.max(0, start - ctxPad());
  const wEnd = () => Math.min(dur, end + ctxPad());

  const close = () => {
    cancelAnimationFrame(raf);
    au.pause();
    removeEventListener('keydown', onKey, true);
    layer.remove();
  };
  const onKey = k => {
    if (k.key === 'Escape') { k.stopPropagation(); close(); }
    if (k.key === ' ' && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement?.tagName || '')) {
      k.preventDefault();
      togglePlay();
    }
  };
  addEventListener('keydown', onKey, true);

  const durOut = h('span.sn-i-dur', null, `${Math.round(end - start)}s`);
  const inOutEl = h('span', null, fmt(start));
  const outOutEl = h('span', null, fmt(end));
  const fmtCue = (c) => {
    const rawT = Number(c?.time);
    const dur = Math.max(0.5, end - start);
    const absT = c?.sourceCueSec != null
      ? Number(c.sourceCueSec)
      : (start > 0.5 && rawT >= 0 && rawT <= dur + 0.05 && rawT < start - 0.1)
        ? start + rawT
        : rawT;
    const relT = Number((absT - start).toFixed(2));
    return { absT: Number(absT.toFixed(2)), relT };
  };
  const firstCue = syncCues[0] ? fmtCue(syncCues[0]) : null;
  const cueEl = h('span.sn-i-cue-lbl', null, firstCue
    ? `${syncCues[0].type || 'Reveal cue'} · +${firstCue.relT.toFixed(2)}s (${fmt(firstCue.absT)})`
    : `${Number(end - start).toFixed(1)}s selection`);
  const barsHost = h('div.sn-i-bars');
  const activeRegion = h('div.sn-i-region');
  const hIn = h('span.sn-i-hd.l', { title: 'Drag In point' });
  const hOut = h('span.sn-i-hd.r', { title: 'Drag Out point' });
  const cuePin = h('i.sn-i-pin', { hidden: true });
  const playhead = h('i.sn-i-playhead');
  const wfWrap = h('div.sn-i-wf', null, barsHost, activeRegion, hIn, hOut, cuePin, playhead);
  let showHandles = false;
  hIn.hidden = true;
  hOut.hidden = true;
  const trimBtn = h('button.sn-i-x', {
    title: 'Trim snippet boundaries',
    ariaLabel: 'Toggle trim handles',
    onclick: () => {
      showHandles = !showHandles;
      hIn.hidden = !showHandles;
      hOut.hidden = !showHandles;
    },
  }, icon('sliders'));
  const playBtn = h('button.sn-i-play', { ariaLabel: 'Play snippet' }, icon('play'));
  const loopBtn = h('button.sn-i-ctrl', { 'aria-pressed': String(looping), title: 'Loop snippet', onclick: () => {
    looping = !looping;
    loopBtn.setAttribute('aria-pressed', String(looping));
    item.lp = looping ? 1 : 0;
    onSaveBoundaries?.(start, end, { loop: item.lp, edited });
  } }, icon('loop'));
  const resetBtn = h('button.sn-i-ctrl', { title: 'Jump to In point', onclick: () => { au.currentTime = start; paintHead(); } }, icon('back'));
  const staleMsg = h('p.sn-i-stale', { hidden: true }, 'Boundaries trimmed — reopen in Song DNA to refresh snippet research for this range.');

  const togglePlay = () => {
    if (!au.paused) return au.pause();
    if (au.currentTime < start || au.currentTime >= end - 0.1) au.currentTime = start;
    au.play().catch(() => {});
  };
  playBtn.onclick = togglePlay;

  const paintWave = () => {
    const a0 = wStart(), a1 = wEnd(), spanW = Math.max(0.5, a1 - a0);
    const N = 72;
    const vals = slicePeaks(peaks, dur, a0, a1, N);
    barsHost.replaceChildren(...vals.map((v, idx) => {
      const t = a0 + ((idx + 0.5) / N) * spanW;
      const inB = t >= start && t <= end;
      return h('i', { class: inB ? 'in' : 'dim', style: `--h:${Math.round(v * 100)}%` });
    }));
    const pL = ((start - a0) / spanW) * 100, pR = ((end - a0) / spanW) * 100;
    activeRegion.style.left = `${pL.toFixed(2)}%`;
    activeRegion.style.width = `${Math.max(1, pR - pL).toFixed(2)}%`;
    hIn.style.left = `${pL.toFixed(2)}%`;
    hOut.style.left = `${pR.toFixed(2)}%`;

    const c = syncCues[0];
    if (c) {
      const { absT, relT } = fmtCue(c);
      if (absT >= start - 0.02 && absT <= end + 0.02) {
        cuePin.hidden = false;
        cuePin.style.left = `${(((absT - a0) / spanW) * 100).toFixed(2)}%`;
        cueEl.textContent = `${c.type || 'Reveal cue'} · +${relT.toFixed(2)}s (${fmt(absT)})`;
      } else {
        cuePin.hidden = true;
        cueEl.textContent = edited ? `${c.type || 'Cue'} (${fmt(absT)}) outside trimmed excerpt` : `${Number(end - start).toFixed(1)}s selection`;
      }
    } else {
      cuePin.hidden = true;
      cueEl.textContent = `${Number(end - start).toFixed(1)}s selection`;
    }
    inOutEl.textContent = fmt(start);
    outOutEl.textContent = fmt(end);
    durOut.textContent = `${Math.round(end - start)}s`;
    staleMsg.hidden = !edited;
    paintHead();
  };

  const paintHead = () => {
    const a0 = wStart(), a1 = wEnd(), spanW = Math.max(0.5, a1 - a0), t = au.currentTime || start;
    playhead.style.left = (t >= a0 && t <= a1) ? `${(((t - a0) / spanW) * 100).toFixed(2)}%` : '-99px';
  };

  const tick = () => {
    if (au.currentTime >= end - 0.04) {
      if (looping) { au.currentTime = start; if (au.paused) au.play().catch(() => {}); }
      else { au.pause(); au.currentTime = start; }
    }
    paintHead();
    if (!au.paused) raf = requestAnimationFrame(tick);
  };
  au.onplay = () => { playBtn.replaceChildren(icon('pause')); tick(); };
  au.onpause = () => { playBtn.replaceChildren(icon('play')); cancelAnimationFrame(raf); paintHead(); };

  wfWrap.onpointerdown = e => {
    if (e.button) return;
    const isL = e.target === hIn, isR = e.target === hOut;
    const rect = wfWrap.getBoundingClientRect();
    const toSec = ev => wStart() + Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)) * Math.max(0.5, wEnd() - wStart());
    if (isL || isR) {
      e.stopPropagation();
      wfWrap.setPointerCapture(e.pointerId);
      wfWrap.onpointermove = m => {
        const t = Number(toSec(m).toFixed(1));
        if (isL) start = Math.max(0, Math.min(end - 1.5, t));
        else end = Math.min(dur, Math.max(start + 1.5, t));
        edited = true;
        paintWave();
      };
      wfWrap.onpointerup = wfWrap.onpointercancel = () => {
        wfWrap.onpointermove = wfWrap.onpointerup = wfWrap.onpointercancel = null;
        onSaveBoundaries?.(Number(start.toFixed(1)), Number(end.toFixed(1)), { edited: true });
      };
      return;
    }
    const clickT = Math.max(start, Math.min(end, toSec(e)));
    au.currentTime = clickT;
    paintHead();
  };

  const box = h('section.sn-insp', { role: 'dialog', ariaLabel: 'Song snippet inspector', ariaModal: 'true' },
    h('header.sn-i-top', null,
      h('span.sn-b-k', null, icon('eq'), 'Song snippet'),
      h('div', { style: 'display:flex;gap:4px;align-items:center' },
        trimBtn,
        h('button.sn-i-x', { ariaLabel: 'Close inspector', onclick: close }, icon('x')))),
    h('div.sn-i-head', null,
      art ? h('img.sn-i-art', { src: art, alt: '' }) : h('span.sn-i-art.na', null, icon('disc')),
      h('div.sn-i-titles', null,
        h('h3', null, item.n || 'Song snippet'),
        h('p', null, [songTitle, artistName].filter(Boolean).join(' · '))),
      durOut),
    h('div.sn-i-stage', null,
      wfWrap,
      h('div.sn-i-tms', null, inOutEl, cueEl, outOutEl),
      h('div.sn-i-ctrls', null, resetBtn, playBtn, loopBtn)),
    staleMsg,
    h('div.sn-i-char', null,
      h('div.sn-i-crow', null, h('span', null, 'Musical character'), contour ? h('em', null, contour) : ''),
      h('p', null, character),
      affordances.length ? h('div.sn-i-tags', null, affordances.slice(0, 4).map(t => h('span', null, t))) : ''),
    h('footer.sn-i-ft', null,
      h('button.sn-i-link', { onclick: () => { const curStart = start, curEnd = end, curTitle = item.n; close(); onExploreSongDna?.({ start: curStart, end: curEnd, title: curTitle }); } }, '↗ Explore in Song DNA'),
      h('button.sn-i-link', { onclick: () => { close(); onFocusSource?.(); } }, 'Source recording')));

  const layer = h('div.sn-insp-layer', { onpointerdown: e => { if (e.target === layer) close(); } }, box);
  document.body.append(layer);
  paintWave();
  return layer;
}
