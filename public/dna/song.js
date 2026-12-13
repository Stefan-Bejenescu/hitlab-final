// Song DNA: shared SoundCloud-style hero waveform player, sticky progress bar, two tabs (Identity | Creative moments),
// Identity tab (Sound & Positioning + Emotion & Narrative + Creative & Cultural Worlds),
// and Creative Moments audio workstation with live Snippet drag extraction & composition.
import { h, icon, src } from '../app.js';
import { time } from '../media.js';
import { palette, pic, clip, obj, stopPreview, playPreview, closePop } from './artist.js';
import { attachWorkspacePresence, centeredDotLoader, subscribeEvents } from './dot-presence.js';
import { creativeMomentsView, renderMiniWave } from './moments.js';
import { startSnippetDrag } from './snippet.js';

const PAL = [14, 345, 280, 172, 145, 215];
const WORLD_PAL = [28, 338, 232, 168];
const hue = n => [...String(n)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

function canonicalTitle(rawName, artistName) {
  const t = String(rawName || 'Untitled').trim();
  if (!artistName) return t;
  const esc = artistName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return t.replace(new RegExp(`^${esc}\\s*[-–—:|]\\s*`, 'i'), '').trim() || t;
}

function setBtnIcon(btn, name, label) {
  if (btn.dataset.ic !== name) {
    btn.dataset.ic = name;
    btn.replaceChildren(icon(name));
  }
  if (label != null && btn.ariaLabel !== label) btn.ariaLabel = label;
}

function createAudioController(a) {
  const au = new Audio(src(a.id));
  au.preload = 'metadata';
  let dur = a.dur || 0;
  let peaks = a.peaks || [];
  let loopOn = false;
  let activeRegion = null;
  let pendingSeek = null;
  let raf = 0;
  const subs = new Set();

  const notify = () => { for (const fn of subs) try { fn(); } catch {} };

  const enforceBounds = () => {
    if (!activeRegion) return;
    if (au.currentTime >= activeRegion.end - 0.04) {
      if (loopOn) {
        au.currentTime = activeRegion.start;
        if (au.paused) au.play().catch(() => {});
      } else {
        au.pause();
        au.currentTime = activeRegion.start;
        activeRegion = null;
        notify();
      }
    }
  };

  const loopTick = () => {
    enforceBounds();
    notify();
    if (!au.paused) raf = requestAnimationFrame(loopTick);
  };

  au.onplay = () => {
    stopPreview();
    if (pendingSeek != null && au.readyState >= 1) {
      au.currentTime = pendingSeek;
      pendingSeek = null;
    }
    loopTick();
  };
  au.onpause = () => { cancelAnimationFrame(raf); notify(); };
  au.onended = () => {
    if (loopOn && activeRegion) { au.currentTime = activeRegion.start; au.play().catch(() => {}); return; }
    if (activeRegion) { au.currentTime = activeRegion.start; activeRegion = null; }
    cancelAnimationFrame(raf);
    notify();
  };
  au.ontimeupdate = () => { enforceBounds(); notify(); };
  au.onloadedmetadata = () => {
    if (au.duration && isFinite(au.duration)) dur = au.duration;
    if (pendingSeek != null) {
      au.currentTime = Math.max(0, Math.min(dur || 9999, pendingSeek));
      pendingSeek = null;
    }
    notify();
  };

  const applySeek = sec => {
    const D = (au.duration && isFinite(au.duration)) ? au.duration : dur;
    const t = Math.max(0, Math.min(D || 9999, Number(sec) || 0));
    if (au.readyState >= 1) {
      au.currentTime = t;
      pendingSeek = null;
    } else {
      pendingSeek = t;
    }
  };

  return {
    au,
    getTime: () => (pendingSeek != null && au.paused) ? pendingSeek : (au.currentTime || 0),
    getDuration: () => (au.duration && isFinite(au.duration)) ? au.duration : dur,
    getPeaks: () => peaks,
    setAnalysisData(d) {
      if (d?.audio?.computational?.duration) dur = d.audio.computational.duration;
      if (d?.audio?.computational?.waveformPeaks?.length) peaks = d.audio.computational.waveformPeaks;
      notify();
    },
    isPlaying: () => !au.paused,
    isLoop: () => loopOn,
    setLoopRange(s, e, on = loopOn) {
      loopOn = !!on;
      activeRegion = (s != null && e != null && e > s) ? { start: s, end: e } : null;
      notify();
    },
    clearRegion() {
      activeRegion = null;
      loopOn = false;
      notify();
    },
    seek(sec) {
      if (activeRegion && (sec < activeRegion.start || sec > activeRegion.end)) activeRegion = null;
      applySeek(sec);
      notify();
    },
    play() {
      au.play().catch(() => {});
      notify();
    },
    pause() { au.pause(); },
    toggle() {
      if (!au.paused) { au.pause(); return; }
      activeRegion = null;
      au.play().catch(() => {});
      notify();
    },
    playRegion(s, e, loop = loopOn, startAt = s) {
      loopOn = !!loop;
      activeRegion = (s != null && e != null && e > s) ? { start: Number(s), end: Number(e) } : null;
      const clampedStart = activeRegion
        ? Math.max(activeRegion.start, Math.min(activeRegion.end - 0.15, Number(startAt) || activeRegion.start))
        : Math.max(0, Number(startAt) || 0);
      applySeek(clampedStart);
      au.play().catch(() => {});
      notify();
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    destroy() { cancelAnimationFrame(raf); au.pause(); subs.clear(); },
  };
}

function compactWave(ctrl, fallbackDur) {
  const N = 128;
  const gh = h('span.sd-gh', { hidden: true }), tip = h('em', null, '0:00');
  gh.append(tip);
  const w = h('div.sd-wave', { role: 'slider', ariaLabel: 'Song timeline', 'aria-valuemin': 0, 'aria-valuemax': 100 }, gh);
  let bars = [];

  const buildBars = peaks => {
    const pLen = peaks?.length || 0;
    bars = [];
    for (let i = 0; i < N; i++) {
      const k0 = Math.floor(i * pLen / N), k1 = Math.max(k0 + 1, Math.floor((i + 1) * pLen / N));
      const v = pLen ? Math.max(0.1, ...peaks.slice(k0, k1)) : (0.25 + Math.abs(Math.sin(i * 0.43)) * 0.65);
      bars.push(h('i', { style: `--h:${Math.round(v * 100)}%` }));
    }
    w.replaceChildren(...bars, gh);
    paintAt();
  };

  const paintAt = () => {
    const D = ctrl.getDuration() || fallbackDur;
    const p = D ? Math.max(0, Math.min(1, ctrl.getTime() / D)) : 0;
    const cut = Math.round(p * N);
    for (let i = 0; i < N; i++) bars[i]?.classList.toggle('pd', i < cut);
    w.setAttribute('aria-valuenow', Math.round(p * 100));
  };

  buildBars(ctrl.getPeaks());
  const frac = e => { const r = w.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  let scrubbing = false;
  w.onpointermove = e => {
    const f = frac(e), D = ctrl.getDuration() || fallbackDur;
    gh.hidden = false; gh.style.left = f * 100 + '%';
    tip.textContent = D ? time(f * D) : '0:00';
    if (scrubbing && D) ctrl.seek(f * D);
  };
  w.onpointerleave = () => { if (!scrubbing) gh.hidden = true; };
  w.onpointerdown = e => {
    if (e.button) return; scrubbing = true; w.setPointerCapture(e.pointerId);
    const f = frac(e), D = ctrl.getDuration() || fallbackDur;
    if (D) ctrl.seek(f * D);
  };
  w.onpointerup = w.onpointercancel = () => { scrubbing = false; };
  return { el: w, rebuild: () => buildBars(ctrl.getPeaks()), paintAt };
}

function sendObject(act, o, at) {
  dispatchEvent(new CustomEvent('hitlab:object', { detail: { act, ...o, ...at } }));
}

export function songDnaView(a, box, { artistId, artistData, explore, initialTab, focusRegion, session, restoreState, returnPayload, onOpenEcho } = {}) {
  const ctrl = session?.ctrl || createAudioController(a);
  if (session) session.ctrl = ctrl;
  const dur = a.dur || 0;
  const art = a.thumb || (a.cover && src(a.cover)) || null;
  const artistName = artistData?.name || a.artist || '';
  const songName = canonicalTitle(a.name, artistName);
  const prefix = artistName ? `${artistName} · ${songName}` : songName;

  const wf = compactWave(ctrl, dur);
  const now = h('b', null, '0:00');
  const totTime = h('span', null, ' / ' + time(dur));
  const playBtn = h('button.sd-play', { ariaLabel: 'Play ' + songName, onclick: () => ctrl.toggle() }, icon('play'));
  const miniBtn = h('button.sd-mini-play', { ariaLabel: 'Play ' + songName, onclick: e => { e.stopPropagation(); ctrl.toggle(); } }, icon('play'));
  const miniTm = h('span.sd-mini-tm', null, '0:00 / ' + time(dur));
  let miniWave = renderMiniWave(ctrl.getPeaks(), dur || 136, 0, dur || 136, null, 46);
  const miniWaveHost = h('div.sd-mini-wv', {
    onclick: e => {
      e.stopPropagation();
      const rect = miniWaveHost.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      ctrl.seek(frac * (ctrl.getDuration() || dur));
    },
  }, miniWave.el);

  const artEl = art ? h('img.sd-art', { src: art, alt: songName }) : h('span.sd-art.na', null, icon('disc'));
  const miniArt = art ? h('img', { src: art, alt: '' }) : h('span.sd-mini-em', null, icon('disc'));

  const bar = h('div.sp-bar.sd-bar', { 'aria-hidden': 'true' },
    miniArt,
    h('div.sd-mini-id', null, h('b', null, songName), artistName ? h('span', null, artistName) : ''),
    miniBtn,
    miniWaveHost,
    miniTm);

  const hero = h('header.sp-hero.sd-hero', null,
    art ? h('img.sp-bg', { src: art, alt: '' }) : '',
    h('div.sp-sh'),
    h('div.sp-ht.sd-ht', null,
      h('div.sd-top', null,
        artEl,
        h('div.sd-titles', null,
          h('span.sp-k', null, 'Song DNA'),
          h('h1', null, songName),
          artistName ? h('p.sd-artist', null, artistName) : '')),
      h('div.sd-player', null,
        playBtn,
        h('div.sd-track', null,
          wf.el,
          h('div.sd-meta', null,
            h('span.sd-tm', null, now, totTime),
            explore ? h('button.sd-link', { onclick: () => { ctrl.pause(); explore(); } }, 'Listening room') : '')))));

  // Navigation pills matching Artist DNA (.sp-tabs)
  let activeTab = restoreState?.activeTab || (initialTab === 'Creative moments' ? 'Creative moments' : 'Identity');
  const tabsNav = h('nav.sp-tabs.sd-tabs', { role: 'tablist', ariaLabel: 'Song DNA sections' });
  const grid = h('div.sp-grid');
  const page = h('div.sp-page.sd-page', null, bar, hero, tabsNav, grid);
  const presence = attachWorkspacePresence(box, { dotId: 'echo' });

  if (art) palette(art).then(p => {
    const acc = p?.accent || a.color?.song;
    if (!acc) return;
    page.style.setProperty('--acc', acc);
    box.style.setProperty('--acc', acc);
  });
  else if (a.color?.song) {
    page.style.setProperty('--acc', a.color.song);
    box.style.setProperty('--acc', a.color.song);
  }

  requestAnimationFrame(() => {
    const on = () => {
      const f = Math.min(1, Math.max(0, (box.scrollTop - hero.offsetHeight + 110) / 80));
      bar.style.opacity = f; bar.style.pointerEvents = f > 0.5 ? 'auto' : 'none';
    };
    box.addEventListener('scroll', on, { passive: true });
    on();
    bar.onclick = e => { if (!e.target.closest('button,.sd-mini-wv')) box.scrollTo({ top: 0, behavior: 'smooth' }); };
  });

  // Sync Hero + Sticky bar continuously
  const syncChrome = () => {
    const D = ctrl.getDuration() || dur, t = ctrl.getTime(), p = D ? t / D : 0;
    const ic = ctrl.isPlaying() ? 'pause' : 'play';
    const lbl = (ctrl.isPlaying() ? 'Pause ' : 'Play ') + songName;
    setBtnIcon(playBtn, ic, lbl);
    setBtnIcon(miniBtn, ic, lbl);
    wf.paintAt();
    miniWave.paintProgress(p);
    now.textContent = time(t);
    totTime.textContent = ' / ' + time(D);
    miniTm.textContent = `${time(t)} / ${time(D)}`;
    bar.style.setProperty('--p', (p * 100).toFixed(1) + '%');
  };
  const unsubChrome = ctrl.subscribe(syncChrome);
  syncChrome();

  // Evidence popover
  let currentDna = restoreState?.currentDna || null;
  let momentsEl = null;
  let jobState = restoreState?.jobState || { status: currentDna?.status === 'ready' ? 'ready' : 'loading', stage: 'loading', target: 'center', message: `Listening to ${songName}…` };
  let centerLoader = null;
  const infoPop = h('div.sp-pop.sd-ev-pop', { role: 'tooltip' }, h('span', null, 'Audio analysis in progress…'));
  const infoBtn = h('button.sp-info', { ariaLabel: 'Research methodology and re-analyse', onclick: e => e.stopPropagation() }, 'i');
  const infoWrap = h('span.sp-why.sd-why', null, infoBtn, infoPop);

  const updateInspector = (d, loading = false) => {
    if (loading) return infoPop.replaceChildren(h('b', null, 'Analyzing audio'), h('span', null, 'Running Music Flamingo, Whisper, CLAP, and DSP passes on the uploaded track…'));
    if (!d || d.status !== 'ready') return infoPop.replaceChildren(h('b', null, 'Analysis unavailable'), h('span', null, d?.reason || 'Audio file missing.'));
    const m = d.methodology || {}, f = d.foundational || {};
    const langs = (f.languages || []).join(', ');
    const winCount = (d.audio?.windows || []).length;
    const conflicts = (f.conflicts || []).length ? `Conflicts: ${f.conflicts.map(x => x.detail).join(' | ')}` : '';
    infoPop.replaceChildren(
      h('b', null, 'Audio-grounded Song DNA'),
      h('span', null, `Models: ${m.perceptualModel}`),
      f.vocalStatus ? h('span', null, `Foundational check: ${f.vocalStatus} vocals${langs ? ` (${langs})` : ''} across ${Math.round((f.vocalActivityRatio || 0) * 100)}% of windows`) : '',
      h('span', null, `Measurements: ${m.computationalEngine}${winCount ? ` (${winCount} windows)` : ''}`),
      conflicts ? h('span', null, conflicts) : '',
      (d.unknowns || []).length ? h('span', null, `Open gaps: ${d.unknowns[0]}`) : '',
      h('span', null, `Analyzed ${new Date(d.analyzedAt).toLocaleString()}`));
  };

  // Helper to attach Jump-to-timestamp action inside obj() popovers
  const seekExtra = (start, end, label = 'Hear in song') => (start != null && !isNaN(start))
    ? () => h('div.sd-pop-seek', null,
        h('button.so-b', { onclick: e => { e.stopPropagation(); ctrl.playRegion(start, end > start ? end : start + 12, false); } },
          icon('play'), `${label} · ${time(start)}${end > start ? '–' + time(end) : ''}`))
    : null;

  function renderIdentityTab(d) {
    if (!d || (!d.signature?.label && d.status !== 'ready')) {
      if (jobState.status === 'failed' || jobState.status === 'cancelled' || d?.status === 'unavailable') {
        const msg = d?.reason || jobState.error || jobState.message || 'Song DNA could not be analyzed yet.';
        return [h('section.sp-t.sp-w6.sp-still', null,
          h('header', null, h('h4', null, 'Sound & positioning'), infoWrap),
          h('p.sp-no', null, msg))];
      }
      centerLoader = centeredDotLoader({
        dotId: 'echo',
        stage: jobState.stage,
        message: jobState.message || 'Listening closely to the track…',
        onCancel: () => fetch(`/api/dna/song-cancel/${encodeURIComponent(a.id)}`, { method: 'POST' }),
      });
      return [centerLoader];
    }
    centerLoader = null;

    // 1. Sound & positioning (full width)
    const g = d.genres || [];
    const genreBox = (x, i) => obj(
      h('div.so-gb', { style: `--g:${PAL[(i % 5) + 1]}` }, h('b', null, x.name)),
      { name: x.name, kind: 'Genre', why: x.why, note: `${prefix} · genre: ${x.name}. ${x.why}`, ask: `For ${prefix}: which creators and short-form formats fit ${x.name}?` }
    );
    const sigBox = obj(
      h('div.so-sg', { style: `--g:${PAL[0]}` }, h('small', null, 'Signature sound'), h('b', null, d.signature.label), h('p', null, d.signature.tagline)),
      { name: d.signature.label, kind: 'Signature sound', why: d.signature.description, note: `${prefix} · signature sound: ${d.signature.label}. ${d.signature.description}`, ask: `For ${prefix}: how should we position "${d.signature.label}" in short-form content?` }
    );

    // Total visible tiles = 1 Signature + N genres:
    // n=1 -> 1col | n=2 -> 2 tiles side by side | n=3 (2 genres) -> top row (sig + g[0]), full-width bottom row (g[1])! | n=4+ -> 2x2 top + bottom full width
    const heroCls = g.length === 0 ? 'sd-n1' : g.length === 1 ? 'sd-n2' : g.length === 2 ? 'sd-n3' : 'sd-n4';
    const genresEl = g.length === 2
      ? h('div.so-hero.sd-ggrid.sd-n3', null, sigBox, genreBox(g[0], 0), h('div.so-gw', null, genreBox(g[1], 1)))
      : h('div.so-hero.sd-ggrid.' + heroCls, null,
          sigBox,
          g.slice(0, 2).map((x, i) => genreBox(x, i)),
          g.length > 2 ? h('div.so-gw', null, g.slice(2).map((x, i) => genreBox(x, i + 2))) : '');

    const ch = d.characteristics || {};
    const charItem = (cls, label, c) => obj(
      h('div.sd-ch-item.' + cls, null, h('small', null, label), h('b', null, c?.label || '—')),
      { name: `${label}: ${c?.label || ''}`, kind: 'Audio characteristic', why: c?.detail || c?.label || '',
        note: `${prefix} · ${label.toLowerCase()}: ${c?.label}. ${c?.detail || ''}`,
        ask: `For ${prefix}: given ${label.toLowerCase()} is "${c?.label}", what video pacing and creator formats fit best?` }
    );
    const charsEl = h('div.sd-chars', null,
      charItem('half', 'Pace & energy', ch.pace),
      charItem('half', 'Vocal character', ch.vocals),
      charItem('full', 'Production', ch.production));

    const ctxEl = c => {
      const o = {
        name: c.name, kind: 'Listening context', badge: c.evidence === 'audio-observed' ? 'observed' : 'suggested', why: c.why,
        sections: [['Audio basis', c.basis || c.why]],
        research: true, note: `${prefix} · listening context: ${c.name}. ${c.why}`,
        ask: `Research "${c.name}" as a listening context for ${prefix}: ${c.why} What formats and hooks work there?`,
      };
      const frame = h('div.sd-cxi', { style: `--g:${hue(c.name)}` });
      if (c.photoUrl) {
        frame.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: c.photoUrl, loading: 'lazy' }));
        o.img = c.photoUrl;
        if (c.photoCredit || c.photoPage) o.credit = { url: c.photoUrl, credit: c.photoCredit, page: c.photoPage };
      } else {
        pic(c.photo || c.name).then(p => { if (!p) return; frame.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
      }
      return obj(h('div.sd-cx', null, frame, h('b', null, c.name)), o);
    };
    const ctxList = d.contexts || [];

    const compDims = [['sound', 'Sound'], ['mood', 'Mood'], ['positioning', 'Positioning']].filter(([k]) => d.comparable?.[k]?.length);
    const compGrid = h('div.sd-comps');
    const seg = h('div.so-seg', { role: 'tablist', ariaLabel: 'Comparison dimension' });
    const compRow = (c, dimLabel) => {
      const o = {
        name: `${c.title} — ${c.artist}`, kind: `Comparable (${dimLabel})`, why: c.similarity || c.reason,
        sections: [
          ['Difference', c.difference],
          ['Precedent to study', c.precedent],
          ['Basis', c.basis === 'audio-informed' ? 'Audio-informed comparison' : c.basis === 'metadata-verified' ? 'Metadata verified' : 'Qualitative research'],
        ].filter(s => s[1]),
        songs: [[c.artist, c.title, c.reason]], songsTitle: 'Listen & compare',
        research: true, note: `${prefix} · comparable release (${dimLabel.toLowerCase()}): "${c.title}" by ${c.artist} (${c.reason}). ${c.precedent || ''}`,
        ask: `Investigate "${c.title}" by ${c.artist} as a ${dimLabel.toLowerCase()} precedent for ${prefix}: which short-form formats, excerpts and UGC mechanisms worked for it?`,
      };
      const cv = h('div.sd-cv', { style: `--g:${hue(c.title)}` }), btn = h('button.so-play', { ariaLabel: 'Play ' + c.title }, icon('play'));
      const attachPreview = p => {
        if (!p) return;
        if (p.cover && !cv.querySelector('img')) { cv.prepend(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.cover, loading: 'lazy' })); o.img = p.cover; }
        if (p.preview && !btn.isConnected) {
          btn.onclick = e => { e.stopPropagation(); ctrl.pause(); playPreview(cv, btn, p, p.title); };
          cv.append(btn);
          o.songs = [[c.artist, p.title, c.reason, () => Promise.resolve(p)]];
        }
      };
      if (c.cover || c.preview) attachPreview(c);
      else clip(c.artist, c.title).then(attachPreview);

      return obj(h('div.sd-comp', null, cv, h('div.sd-comp-tx', null, h('b', null, c.title), h('span', null, c.artist), h('small', null, c.reason))), o);
    };
    const showComp = key => {
      closePop();
      for (const b of seg.children) b.setAttribute('aria-selected', String(b.dataset.k === key));
      const label = { sound: 'Sound', mood: 'Mood', positioning: 'Positioning' }[key];
      compGrid.replaceChildren(...(d.comparable?.[key] || []).map(c => compRow(c, label)));
    };
    seg.append(...compDims.map(([k, lbl]) => h('button', { role: 'tab', 'data-k': k, onclick: e => { e.stopPropagation(); showComp(k); } }, lbl)));
    if (compDims.length) showComp(compDims[0][0]);

    const fit = d.artistPositioning;
    const fitEl = fit ? obj(
      h('div.so-ln.sd-fit', null,
        artistData?.image ? h('img.sd-av', { src: artistData.image, alt: artistName, referrerPolicy: 'no-referrer' }) : h('span.sd-av.na', null, icon('mic')),
        h('div', null, h('small', null, 'Artist positioning'), h('b', null, fit.headline))),
      { name: fit.headline, kind: 'Artist positioning', why: fit.summary || fit.headline,
        note: `${prefix} · artist positioning: ${fit.headline}. ${fit.summary || ''}`,
        ask: `Given "${fit.headline}" (${fit.summary}), how should ${artistName || 'the artist'} frame this release for existing fans vs new listeners?` }
    ) : '';

    const soundCard = h('section.sp-t.sp-w6.sp-still.sd-reveal', { 'data-dot-target': 'sound' },
      h('header', null, h('h4', null, 'Sound & positioning'), infoWrap),
      h('div.so.sd-so', null,
        h('div.so-row', null,
          h('div.so-s', null, h('h5', null, 'Sound and genres'), genresEl, charsEl),
          ctxList.length ? h('div.so-s', null, h('h5', null, 'Listening contexts'), h('div.sd-cxs' + (ctxList.length === 1 ? '.n1' : ctxList.length === 3 ? '.n3' : ''), null, ctxList.map(ctxEl))) : h('div')),
        compDims.length ? h('div.so-ln', null, h('div.sd-comp-hd', null, h('h5', null, 'Comparable releases'), seg), compGrid) : '',
        fitEl));

    // 2. Emotion & narrative (bottom-left column matching Reference Image 1)
    const en = d.emotionAndNarrative;
    const emoCard = (() => {
      if (!en) {
        const msg = d.status === 'ready' ? 'Re-analyse audio to populate song-specific Emotion & narrative research.' : 'Exploring lyrical meaning & emotional expression…';
        return h('section.sp-t.sp-still.id-t.id-emo', { 'data-dot-target': 'emotion' }, h('header', null, h('h4', null, 'Emotion & narrative')), h('p.sp-no', null, msg));
      }
      const dom = en.dominantEmotions || [];
      const sec = en.secondaryEmotions || [];
      const sep = () => h('i.id-dot', { 'aria-hidden': 'true' });

      const domWord = e => obj(
        h('span.id-w', { style: '--s:1' }, e.word),
        {
          name: e.word, kind: 'Dominant emotion · song expression', why: e.meaning, wide: true,
          sections: [['Vocals', e.vocalEvidence], ['Production', e.productionEvidence], ['Distinction', en.songVsListenerNote]].filter(x => x[1]),
          extra: seekExtra(e.timestampStart, e.timestampEnd, 'Hear emotion cue'),
          note: `${prefix} · emotion: ${e.word}. ${e.meaning}`,
          ask: `For ${prefix}: how can short-form videos express "${e.word}" (${e.meaning}) cleanly?`,
        }
      );
      const secWord = e => obj(
        h('span.id-w', { style: '--s:0.45' }, e.word),
        { name: e.word, kind: 'Secondary emotion', why: e.meaning, note: `${prefix} · secondary emotion: ${e.word}. ${e.meaning}` }
      );

      const wordsBlock = dom.length ? h('div.id-em.sd-em', null,
        h('div.id-lead', null, dom.flatMap((e, i) => i ? [sep(), domWord(e)] : [domWord(e)])),
        sec.length ? h('div.id-rest', null, sec.flatMap((e, i) => i ? [sep(), secWord(e)] : [secWord(e)])) : '') : '';

      const theme = en.centralTheme;
      const themeEl = theme?.statement ? obj(
        h('div.sd-theme', null,
          h('h5.id-h', null, 'Central theme'),
          h('p', null, theme.statement)),
        {
          name: 'Central theme', kind: 'Narrative & perspective', why: theme.statement, wide: true,
          sections: [
            ['Perspective', theme.perspective],
            ['Language & accessibility', theme.languageAccessibility],
            ['Lyric evidence', (theme.lyricEvidence || []).join(' · ')],
          ].filter(x => x[1]),
          note: `${prefix} · central theme: ${theme.statement} ${theme.languageAccessibility || ''}`,
          ask: `How should creators adapt the lyrical theme "${theme.statement}" across language barriers?`,
        }
      ) : '';

      const contrast = en.emotionalContrast;
      const contrastEl = (contrast?.hasContrast && contrast.label) ? obj(
        h('div.sd-contrast', null,
          h('small', null, 'Emotional contrast'),
          h('b', null, contrast.label),
          h('span', null, contrast.territory || `${contrast.musicalMood} × ${contrast.lyricalMood}`)),
        {
          name: contrast.label, kind: 'Emotional contrast · Creative territory',
          why: contrast.territory || `${contrast.musicalMood} against ${contrast.lyricalMood}`,
          sections: [['Musical atmosphere', contrast.musicalMood], ['Lyrical sentiment', contrast.lyricalMood]].filter(x => x[1]),
          note: `${prefix} · emotional contrast (${contrast.label}): ${contrast.territory}`,
        }
      ) : '';

      const exps = en.experiences || [];
      const expEl = (ex, i) => {
        const im = h('div.id-ni', { style: `--g:${PAL[(i + 2) % 6]}` });
        const o = {
          name: ex.title, kind: `Relatable experience · ${ex.basis === 'audio-observed' ? 'Audio-grounded' : 'Creative hypothesis'}`,
          why: ex.description, wide: true,
          sections: [['Creator execution', ex.mechanism], ['Distinction', en.songVsListenerNote]].filter(x => x[1]),
          extra: seekExtra(ex.timestampStart, ex.timestampEnd, 'Hear matching region'),
          note: `${prefix} · relatable experience: ${ex.title}. ${ex.description} ${ex.mechanism || ''}`,
          ask: `Turn the relatable experience "${ex.title}" for ${prefix} into a repeatable short-form creator brief.`,
        };
        if (ex.photoUrl) {
          im.append(h('img', { alt: '', referrerPolicy: 'no-referrer', src: ex.photoUrl, loading: 'lazy' }));
          o.img = ex.photoUrl;
          if (ex.photoCredit || ex.photoPage) o.credit = { url: ex.photoUrl, credit: ex.photoCredit, page: ex.photoPage };
        } else if (ex.photo) {
          pic(ex.photo).then(p => { if (!p) return; im.append(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
        }
        return obj(h('div.id-n', null, im, h('b', null, ex.title)), o);
      };

      return h('section.sp-t.sp-still.id-t.id-emo.sd-reveal', { 'data-dot-target': 'emotion' },
        h('header', null, h('h4', null, 'Emotion & narrative')),
        wordsBlock,
        contrastEl,
        themeEl,
        exps.length ? [h('h5.id-h', null, 'Relatable experiences'), h('div.id-ns', { style: `--n:${Math.min(3, exps.length)}` }, exps.map(expEl))] : '');
    })();

    // 3. Creative & cultural worlds (bottom-right column matching Reference Image 1)
    const cwList = d.creativeWorlds || [];
    const cwCard = (() => {
      if (!cwList.length) {
        const msg = d.status === 'ready' ? 'Re-analyse audio to map coherent creative & cultural territories.' : 'Mapping coherent creative & cultural worlds…';
        return h('section.sp-t.sp-still.id-t.id-cul', { 'data-dot-target': 'worlds' }, h('header', null, h('h4', null, 'Creative & cultural worlds')), h('p.sp-no', null, msg));
      }
      const worldTile = (w, i) => {
        const gHue = WORLD_PAL[i % WORLD_PAL.length];
        const im = h('div.sd-cw-im', { style: `--g:${gHue}` });
        const o = {
          name: w.name,
          kind: `Creative world · ${w.basis === 'externally-supported' ? 'Externally supported' : 'Inferred territory'}`,
          why: w.description,
          wide: true,
          research: true,
          sections: [
            ['Visual & aesthetic direction', w.aesthetic],
            ['Cultural codes', (w.culturalCodes || []).join(' · ')],
            ['Environments', (w.environments || []).join(' · ')],
            ['Communities', (w.communities || []).join(' · ')],
            ['Audiovisual formats', (w.audiovisualApps || []).join(' · ')],
            ['Musical cues', (w.musicalCues || []).join(' · ')],
            ['Evidence & basis', w.externalEvidence?.length ? w.externalEvidence.join(' ') : 'Internally reasoned creative territory; validate community fit before heavy spend.'],
          ].filter(x => x[1]),
          note: `${prefix} · creative world (${w.basis}): ${w.name} (${w.subtitle}). ${w.description}`,
          ask: `Investigate the "${w.name}" creative world for ${prefix}: ${w.description} Suggest concrete creator archetypes, aesthetics and external references.`,
        };
        if (w.photoUrl) {
          im.append(h('img', { alt: '', referrerPolicy: 'no-referrer', src: w.photoUrl, loading: 'lazy' }));
          o.img = w.photoUrl;
          if (w.photoCredit || w.photoPage) o.credit = { url: w.photoUrl, credit: w.photoCredit, page: w.photoPage };
        } else {
          pic(w.photo || w.name).then(p => { if (!p) return; im.append(h('img', { alt: '', referrerPolicy: 'no-referrer', src: p.url, loading: 'lazy' })); o.img = p.url; o.credit = p; });
        }
        return obj(
          h('div.sd-world', { style: `--g:${gHue}` },
            im,
            h('div.sd-cw-meta', null, h('b', null, w.name), h('small', null, w.subtitle || (w.culturalCodes || []).slice(0, 3).join(' · ')))),
          o
        );
      };
      return h('section.sp-t.sp-still.id-t.id-cul.sd-reveal', { 'data-dot-target': 'worlds' },
        h('header', null, h('h4', null, 'Creative & cultural worlds')),
        h('div.sd-worlds', { 'data-n': String(Math.min(4, cwList.length)) }, cwList.slice(0, 4).map(worldTile)));
    })();

    return [soundCard, h('div.id-row.id-r1', null, emoCard, cwCard)];
  }

  function renderCreativeMomentsTab(d) {
    momentsEl?.cleanup?.();
    if (!d || (!d.temporal?.recommendedSnippets?.length && d.status !== 'ready')) {
      if (jobState.status === 'failed' || jobState.status === 'cancelled' || d?.status === 'unavailable') {
        return [h('section.sp-t.sp-w6.sp-still', null, h('p.sp-no', null, d?.reason || jobState.message || 'Song DNA unavailable.'))];
      }
      centerLoader = centeredDotLoader({
        dotId: 'echo',
        stage: jobState.stage,
        message: jobState.message || 'Finding creative moments and cut points…',
        onCancel: () => fetch(`/api/dna/song-cancel/${encodeURIComponent(a.id)}`, { method: 'POST' }),
      });
      return [centerLoader];
    }
    centerLoader = null;
    const layer = box.closest('.k-xl');
    momentsEl = creativeMomentsView({
      songAsset: a,
      artistName,
      songName,
      dna: d,
      ctrl,
      focusRegion,
      restoreState: restoreState?.momentsState || null,
      onStartSnippetDrag(ev, snap) {
        startSnippetDrag(ev, snap, layer, ({ x, y, snap: s, target }) => {
          sendObject(target ? 'snippet-compose' : 'snippet-drop', { snippet: s, target, x, y, text: s.title });
        });
      },
      onExtractSnippet(snap, btnEl) {
        sendObject('snippet-extract', { snippet: snap, text: snap.title });
        if (btnEl) {
          const was = btnEl.textContent;
          btnEl.textContent = 'Added to board';
          setTimeout(() => btnEl.replaceChildren(icon('plus'), was || 'Extract snippet'), 1400);
        }
      },
      onDragOpportunity(ev, opp) {
        if (ev.button) return;
        const x0 = ev.clientX, y0 = ev.clientY;
        let ghost = null;
        const cleanup = () => {
          removeEventListener('pointermove', onMove, true);
          removeEventListener('pointerup', onUp, true);
          removeEventListener('pointercancel', onUp, true);
          ghost?.remove();
          layer?.classList.remove('so-drag');
        };
        const onMove = m => {
          if (!ghost && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
          if (!ghost) {
            ghost = h('div.so-ghost', null, h('span', null, `${opp.name} · ${opp.songName}`));
            document.body.append(ghost);
            layer?.classList.add('so-drag');
          }
          ghost.style.left = `${m.clientX}px`;
          ghost.style.top = `${m.clientY}px`;
        };
        const onUp = m => {
          const dropped = !!ghost;
          cleanup();
          if (dropped && m.type === 'pointerup') {
            sendObject('drop', {
              text: `${opp.name} (${opp.sub}) · ${time(opp.start)}–${time(opp.end)}\n${opp.why}`.trim(),
              ask: `For ${prefix} (${time(opp.start)}–${time(opp.end)}): develop "${opp.name}" (${opp.sub}) into a creator format and shot list.`,
              research: true,
            }, { x: m.clientX, y: m.clientY });
          }
        };
        addEventListener('pointermove', onMove, true);
        addEventListener('pointerup', onUp, true);
        addEventListener('pointercancel', onUp, true);
      },
      onEchoAction(stage, payload) {
        if (stage === 'open' && onOpenEcho) {
          onOpenEcho({
            ...payload,
            duration: ctrl.getDuration() || dur,
            songTitle: songName,
            applyProposal: (prop, opts) => momentsEl?.applyProposal?.(prop, opts),
          });
          return;
        }
        dispatchEvent(new CustomEvent('hitlab:echo-excerpt', { detail: { stage, ...payload } }));
      },
    });
    if (returnPayload?.id && momentsEl?.applyProposal) {
      momentsEl.applyProposal(returnPayload, { previewOnly: false });
    } else if (returnPayload?.previewProposal && momentsEl?.applyProposal) {
      momentsEl.applyProposal(returnPayload.previewProposal, { previewOnly: true });
    }
    return [momentsEl];
  }

  const paintTab = () => {
    closePop();
    for (const b of tabsNav.children) b.setAttribute('aria-selected', String(b.dataset.tab === activeTab));
    if (activeTab !== 'Creative moments') { momentsEl?.cleanup?.(); momentsEl = null; }
    const nodes = activeTab === 'Creative moments'
      ? renderCreativeMomentsTab(currentDna)
      : renderIdentityTab(currentDna);
    grid.replaceChildren(...nodes);
  };

  tabsNav.append(...['Identity', 'Creative moments'].map(name =>
    h('button', { role: 'tab', 'data-tab': name, onclick: () => { activeTab = name; paintTab(); } }, name)));

  const syncAudioFrom = res => {
    if (!res?.audio?.computational) return;
    ctrl.setAnalysisData(res);
    wf.rebuild();
    const newMini = renderMiniWave(ctrl.getPeaks(), ctrl.getDuration() || dur || 136, 0, ctrl.getDuration() || dur || 136, null, 46);
    miniWaveHost.replaceChildren(newMini.el);
    miniWave = newMini;
    syncChrome();
  };

  const applyProgressEvent = ev => {
    if (!ev || ev.songId !== a.id) return;
    jobState = {
      status: ev.status || 'running',
      stage: ev.stage || 'loading',
      target: ev.target || 'center',
      message: ev.message || jobState.message,
      error: ev.error,
    };
    const prevReady = !!currentDna?.signature?.label;
    if (ev.partial) {
      currentDna = { ...(currentDna || {}), ...ev.partial, songId: a.id };
      if (ev.partial.audio?.computational) syncAudioFrom(currentDna);
    }
    if (ev.status === 'ready') {
      currentDna = { ...(currentDna || {}), status: 'ready' };
      presence.hide();
      updateInspector(currentDna, false);
      paintTab();
      syncChrome();
      return;
    }
    if (ev.status === 'failed' || ev.status === 'cancelled') {
      presence.hide();
      if (centerLoader && !prevReady) centerLoader.setError(ev.error || ev.message);
      else paintTab();
      updateInspector(currentDna, false);
      return;
    }

    const hasHeroSections = !!currentDna?.signature?.label;
    if (!hasHeroSections && centerLoader) {
      centerLoader.update({ message: jobState.message, stage: jobState.stage });
      return;
    }
    paintTab();
    requestAnimationFrame(() => {
      if (page.isConnected) presence.moveTo(jobState.target, jobState.message, jobState.stage);
    });
  };

  const unsubSse = subscribeEvents(ev => {
    if (!page.isConnected) return;
    if (['songdna.started', 'songdna.stage', 'songdna.completed', 'songdna.failed'].includes(ev.type)) {
      applyProgressEvent(ev.data);
    }
    if (ev.asset !== a.id) return;
    if (ev.type === 'song.progress') applyProgressEvent({ songId: a.id, status: 'running', stage: 'analysis', message: ev.step + '…' });
    else if (ev.type === 'song.done') load();
    else if (ev.type === 'song.failed') applyProgressEvent({ songId: a.id, status: 'failed', error: ev.error });
  });

  // The Song DNA is what the song pipeline (server/song) measured and heard. A song that has not been through it yet starts it here.
  const load = async () => {
    updateInspector(currentDna, true);
    const st = await fetch(`/api/songs/${encodeURIComponent(a.id)}`).then(r => r.ok ? r.json() : null, () => null);
    if (!page.isConnected) return;
    if (st?.state === 'running') return applyProgressEvent({ songId: a.id, status: 'running', stage: 'analysis', message: (st.step || 'Listening') + '…' });
    const d = await fetch(`/api/dna/song/${encodeURIComponent(a.id)}`).then(r => r.ok ? r.json() : null, () => null);
    if (!page.isConnected) return;
    if (d) return applyProgressEvent({ songId: a.id, status: 'ready', partial: d });
    const go = await fetch(`/api/songs/${encodeURIComponent(a.id)}/listen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ board: session?.board ?? new URLSearchParams(location.search).get("board") ?? undefined }) }).then(r => r.json(), () => null);
    if (go?.error) applyProgressEvent({ songId: a.id, status: 'failed', error: go.error });
    else applyProgressEvent({ songId: a.id, status: 'running', stage: 'analysis', message: 'Measuring and listening to the song. This takes a few minutes…' });
  };

  paintTab();
  if (currentDna?.status === 'ready') {
    updateInspector(currentDna, false);
    if (restoreState?.scrollTop) requestAnimationFrame(() => { box.scrollTop = restoreState.scrollTop; });
  } else {
    load(false);
  }

  page.getState = () => ({
    activeTab,
    scrollTop: box.scrollTop,
    currentDna,
    jobState,
    momentsState: momentsEl?.getState?.() || null,
  });

  const observer = new MutationObserver(() => {
    if (!page.isConnected) {
      momentsEl?.cleanup?.();
      unsubSse();
      presence.destroy();
      unsubChrome();
      if (!session) ctrl.destroy();
      stopPreview();
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return page;
}
