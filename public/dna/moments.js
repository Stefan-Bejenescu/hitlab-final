// Creative Moments workstation: high-resolution zoomed timeline, directly draggable snippets,
// redesigned Selected Moment detail stage with edge-trim handles, illustrated Creative Opportunities,
// and contextual Explore with Echo powered by Music Flamingo's audio perception instrument.
import { h, icon } from '../app.js';
import { dotAvatar } from './dot-presence.js';

const PAL = [335, 34, 165, 228, 280];

export function slicePeaks(peaks, dur, start, end, bars = 56) {
  const out = [];
  const pLen = peaks?.length || 0;
  for (let i = 0; i < bars; i++) {
    if (!pLen || !dur) {
      out.push(0.25 + 0.55 * Math.abs(Math.sin((i + 1) * 0.45)));
      continue;
    }
    const f0 = Math.max(0, Math.min(1, (start + (i / bars) * (end - start)) / dur));
    const f1 = Math.max(f0, Math.min(1, (start + ((i + 1) / bars) * (end - start)) / dur));
    const i0 = Math.floor(f0 * pLen);
    const i1 = Math.max(i0 + 1, Math.ceil(f1 * pLen));
    out.push(Math.max(0.08, ...peaks.slice(i0, i1)));
  }
  return out;
}

export function renderMiniWave(peaks, dur, start, end, accentHue, bars = 46) {
  const vals = slicePeaks(peaks, dur, start, end, bars);
  const els = vals.map(v => h('i', { style: `--h:${Math.round(v * 100)}%` }));
  const wrap = h('div.cm-mw', { style: accentHue != null ? `--mc:${accentHue}` : null }, ...els);
  return {
    el: wrap,
    paintProgress(frac) {
      const f = Math.max(0, Math.min(1, frac));
      const cut = Math.round(f * els.length);
      for (let i = 0; i < els.length; i++) els[i].classList.toggle('pd', i < cut);
    },
  };
}

/** Cute pink cartoon flamingo wearing studio headphones for Music Flamingo perception instrument activity. */
export function flamingoMascotEl() {
  const wrap = document.createElement('span');
  wrap.className = 'fl-mascot';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = `<svg viewBox="0 0 64 64" width="44" height="44">
    <line x1="29" y1="45" x2="29" y2="57" stroke="#d9879b" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="35" y1="45" x2="38" y2="55" stroke="#d9879b" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M25 57h8M36 55h7" stroke="#d9879b" stroke-width="2" stroke-linecap="round"/>
    <ellipse cx="30" cy="39" rx="11" ry="8" fill="#f38ba8"/>
    <path d="M21 37c4-4 12-4 15 0" fill="none" stroke="#ffafc5" stroke-width="2" stroke-linecap="round"/>
    <path d="M35 35c5-5 5-14 0-19-2-2-4-2-5 0" fill="none" stroke="#f38ba8" stroke-width="5.2" stroke-linecap="round"/>
    <circle cx="31" cy="14" r="6" fill="#f38ba8"/>
    <path d="M26 14c-4 1-6 4-5 7 2 1 4-1 6-3z" fill="#3a3342"/>
    <circle cx="29.5" cy="13.2" r="1.1" fill="#181818"/>
    <path d="M27 9a6.5 6.5 0 0 1 11 2" fill="none" stroke="#a68bf0" stroke-width="2.3" stroke-linecap="round"/>
    <rect x="33" y="10.5" width="5" height="7" rx="2.4" fill="#c7b5ff" stroke="#53427a" stroke-width="1"/>
  </svg>`;
  return wrap;
}

const OPP_META = [
  {
    match: /transform|before|contrast/i,
    sub: 'Before → After',
    bg: 'linear-gradient(135deg,#363332 50%,#8d5b34 50%)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <circle cx="26" cy="22" r="7" fill="#777675"/><path d="M16 48c0-9 20-9 20 0v8H16z" fill="#777675"/>
      <circle cx="70" cy="22" r="7" fill="#e8af74"/><path d="M60 48c0-9 20-9 20 0v8H60z" fill="#e8af74"/>
      <circle cx="48" cy="31" r="8" fill="#fff"/><path d="M44.5 31h7M49 28l3 3-3 3" fill="none" stroke="#111" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    match: /reveal|payoff|drop|anticipat|surprise/i,
    sub: 'Anticipation → Payoff',
    bg: 'linear-gradient(135deg,#4f3b58,#694f72)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <circle cx="48" cy="32" r="19" fill="#ffffff18"/>
      <path d="M48 11l5.2 15.8L69 32l-15.8 5.2L48 53l-5.2-15.8L27 32l15.8-5.2z" fill="#ebd9f5"/>
    </svg>`,
  },
  {
    match: /transition|scene|cut|montage/i,
    sub: 'Scene → Scene',
    bg: 'linear-gradient(135deg,#2a494e,#3c676d)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <rect x="20" y="13" width="28" height="34" rx="4" transform="rotate(-8 34 30)" fill="#78a6ac" opacity=".65"/>
      <rect x="44" y="15" width="28" height="36" rx="4" transform="rotate(8 58 33)" fill="#afd5d9"/>
      <path d="M55 24l4 8-5 2 5 8" fill="none" stroke="#224145" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    match: /lip|vocal|lyric|sing/i,
    sub: 'Hook → Expression',
    bg: 'linear-gradient(135deg,#4c2b3d,#743e58)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <path d="M22 32v0M30 22v20M38 14v36M48 20v24M58 12v40M66 24v16M74 30v4" stroke="#f6bfd4" stroke-width="3.2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    match: /group|duet|partner/i,
    sub: 'Duet → Group format',
    bg: 'linear-gradient(135deg,#2a4743,#3a665f)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <circle cx="32" cy="21" r="6" fill="#bce6dc"/><path d="M20 46c3-10 21-10 24 0" fill="none" stroke="#bce6dc" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="64" cy="21" r="6" fill="#fff"/><path d="M52 46c3-10 21-10 24 0" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M41 25h14" stroke="#9be0d0" stroke-width="2" stroke-dasharray="3 3"/>
    </svg>`,
  },
  {
    match: /performance|stage|show/i,
    sub: 'Presence → Performance',
    bg: 'linear-gradient(135deg,#47364e,#64486f)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <path d="M48 11v8M31 17l5 6M65 17l-5 6" stroke="#ebd4f5" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="48" cy="30" r="8" fill="#f7e9fd"/>
      <path d="M32 52c3-11 29-11 32 0" fill="none" stroke="#f7e9fd" stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  },
  {
    match: /dance|choreo|move/i,
    sub: 'Beat → Choreography',
    bg: 'linear-gradient(135deg,#2c4637,#3d664f)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <circle cx="48" cy="18" r="6.5" fill="#bce6cb"/>
      <path d="M48 25l-10 11 10 8-7 10M48 25l12 9M48 44l10 10" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    match: /voice|over|speak|talk|narrative/i,
    sub: 'Bed → Voiceover',
    bg: 'linear-gradient(135deg,#2e3b4e,#465874)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <rect x="40" y="13" width="16" height="24" rx="8" fill="#dce7f7"/>
      <path d="M32 30c0 9 32 9 32 0M48 45v8M40 53h16" fill="none" stroke="#dce7f7" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
  },
  {
    match: /montage|reel|recap|travel|day/i,
    sub: 'Cut → Montage',
    bg: 'linear-gradient(135deg,#3f354b,#5a4c6b)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <rect x="16" y="16" width="18" height="32" rx="3" fill="#d9cef0" opacity=".45"/>
      <rect x="39" y="14" width="18" height="36" rx="3" fill="#efeaff" opacity=".88"/>
      <rect x="62" y="16" width="18" height="32" rx="3" fill="#d9cef0" opacity=".45"/>
    </svg>`,
  },
  {
    match: /pov|story|caption|lifestyle/i,
    sub: 'Moment → Story',
    bg: 'linear-gradient(135deg,#353d56,#4b597d)',
    svg: `<svg viewBox="0 0 96 64" class="cm-opp-svg" aria-hidden="true">
      <rect x="26" y="13" width="44" height="30" rx="5" fill="#d3defb" opacity=".25" stroke="#d3defb" stroke-width="2"/>
      <circle cx="48" cy="28" r="6" fill="#e5ecff"/>
      <path d="M34 50h28" stroke="#c3d2fa" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
  },
];

function buildOpportunityVisual(name) {
  const m = OPP_META.find(x => x.match.test(name)) || OPP_META[2];
  const card = document.createElement('div');
  card.className = 'cm-opp-art';
  card.style.background = m.bg;
  card.innerHTML = m.svg;
  return { art: card, sub: m.sub };
}

export function creativeMomentsView({
  songAsset,
  artistName,
  songName,
  dna,
  ctrl,
  focusRegion,
  restoreState,
  onStartSnippetDrag,
  onExtractSnippet,
  onDragOpportunity,
  onEchoAction,
}) {
  const comp = dna?.audio?.computational || {};
  const temporal = dna?.temporal || {};
  const peaks = comp.waveformPeaks?.length ? comp.waveformPeaks : (songAsset.peaks || []);
  const dur = Math.max(1, Number(comp.duration || ctrl.getDuration() || songAsset.dur || 136));
  const beats = temporal.beats?.length ? temporal.beats : (comp.beats || []);
  const sections = temporal.sections?.length ? temporal.sections : [{ id: 's0', label: 'Full track', start: 0, end: dur, energy: 0.7, vocalsActive: true }];
  const recs = (temporal.recommendedSnippets || []).map((s, i) => ({ ...s, colorIdx: i, hue: PAL[i % PAL.length] }));

  const initRec = restoreState?.activeRecId
    ? recs.find(r => r.id === restoreState.activeRecId)
    : focusRegion
      ? recs.find(r => Math.abs(r.start - focusRegion.start) < 2 && Math.abs(r.end - focusRegion.end) < 2)
      : (recs[1] || recs[0]);

  let activeRecId = restoreState ? (restoreState.activeRecId ?? null) : (initRec?.id || null);
  let sel = restoreState?.sel
    ? { start: Number(restoreState.sel.start), end: Number(restoreState.sel.end) }
    : focusRegion
      ? { start: Math.max(0, Number(focusRegion.start)), end: Math.min(dur, Math.max(Number(focusRegion.start) + 1.5, Number(focusRegion.end))) }
      : initRec
        ? { start: initRec.start, end: initRec.end }
        : { start: Math.max(0, Math.floor(dur * 0.2)), end: Math.min(dur, Math.floor(dur * 0.2) + 14) };

  let customIntel = restoreState?.customIntel || null;
  let staleBoundary = !!restoreState?.staleBoundary;
  let perceptionBusy = false;
  let perceptionLabel = '';
  let perceptionStatus = '';
  let zoom = restoreState?.zoom || 1;
  let detailZoom = !!restoreState?.detailZoom;
  let viewStart = restoreState?.viewStart || 0;
  let snapBeat = restoreState?.snapBeat != null ? restoreState.snapBeat : beats.length > 0;
  let selectedCueIdx = restoreState?.selectedCueIdx ?? 0;
  let pendingProposal = restoreState?.pendingProposal || null;
  let proposalUndoPrev = null;
  const analyzedMap = new Map(restoreState?.analyzedEntries || []);

  const fmtTime = sec => {
    const s = Math.max(0, Math.round(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const fmtPrecise = sec => {
    const v = Math.max(0, Number(sec) || 0);
    const m = Math.floor(v / 60);
    const r = v % 60;
    return `${m}:${r.toFixed(1).padStart(4, '0')}`;
  };
  const snapVal = v => {
    const clamped = Math.max(0, Math.min(dur, v));
    if (!snapBeat || !beats.length) return Number(clamped.toFixed(2));
    let best = clamped, bestD = 0.4;
    for (const b of beats) {
      const d = Math.abs(b - clamped);
      if (d < bestD) { bestD = d; best = b; }
    }
    return Number(best.toFixed(2));
  };
  const viewSpan = () => dur / zoom;
  const clampView = vs => Math.max(0, Math.min(dur - viewSpan(), vs));

  const currentData = () => {
    if (customIntel) return customIntel;
    const rec = activeRecId ? recs.find(r => r.id === activeRecId) : null;
    if (rec) return rec;
    if (focusRegion && focusRegion.title) {
      return {
        title: focusRegion.title,
        contour: focusRegion.contour || 'Focused excerpt',
        start: Number(focusRegion.start),
        end: Number(focusRegion.end),
        musicalCharacter: focusRegion.musicalCharacter || 'Focused musical region ready for auditioning and composition.',
        emotionMeaning: '',
        syncCues: focusRegion.syncCues?.length ? focusRegion.syncCues : [{ time: Number(((sel.start + sel.end) / 2).toFixed(1)), type: 'Musical cue', description: 'Primary beat accent inside the selected slice.' }],
        affordances: focusRegion.affordances?.length ? focusRegion.affordances : ['Transformation', 'Visual reveal', 'Transition'],
        participationMechanism: 'Repeatable beat structure lets creators stage their own contrasting shots or performance.',
        participationFriction: { level: 'low', reason: 'Two contrasting shots. One synchronized cut.' },
        usability: { standalone: true, clearBoundaries: true, loopable: (sel.end - sel.start) >= 5 && (sel.end - sel.start) <= 18, needsContext: false, note: '' },
      };
    }
    const mid = Number(((sel.start + sel.end) / 2).toFixed(1));
    return {
      title: `Selection ${fmtTime(sel.start)}–${fmtTime(sel.end)}`,
      contour: 'Custom region',
      musicalCharacter: 'Arbitrary musical slice selected directly on the waveform. Adjust handles, audition loop points, or explore with Echo.',
      emotionMeaning: '',
      syncCues: [{ time: mid, type: 'Beat point', description: 'Mid-excerpt pulse candidate for a cut or visual reveal.' }],
      affordances: ['Transformation', 'Visual reveal', 'POV'],
      participationMechanism: 'Short, focused beat window easy to reinterpret with personal video footage.',
      participationFriction: { level: 'low', reason: `${Math.round(sel.end - sel.start)}s standalone clip.` },
      usability: { standalone: true, clearBoundaries: true, loopable: (sel.end - sel.start) >= 5 && (sel.end - sel.start) <= 18, needsContext: false, note: '' },
    };
  };

  const buildSnapshot = () => {
    const d = currentData();
    const rec = activeRecId ? recs.find(r => r.id === activeRecId) : null;
    return {
      songId: songAsset.id,
      audioHash: dna?.audioHash || '',
      title: d.title || `Selection ${fmtTime(sel.start)}`,
      artist: artistName || songAsset.artist || '',
      songName,
      art: songAsset.thumb || null,
      hue: rec?.hue ?? 145,
      peaks,
      dur,
      start: Number(sel.start.toFixed(2)),
      end: Number(sel.end.toFixed(2)),
      duration: Number((sel.end - sel.start).toFixed(2)),
      contour: d.contour || '',
      musicalCharacter: d.musicalCharacter || '',
      syncCues: (d.syncCues || []).map(q => {
        const s0 = Number(sel.start.toFixed(2));
        const e0 = Number(sel.end.toFixed(2));
        const rawT = Number(q?.time ?? s0);
        const absT = q?.sourceCueSec != null ? Number(q.sourceCueSec) : (s0 > 0.5 && rawT >= 0 && rawT <= (e0 - s0) + 0.05 && rawT < s0 - 0.1) ? s0 + rawT : rawT;
        return { ...q, time: Number(absT.toFixed(2)), relativeTime: Number((absT - s0).toFixed(2)) };
      }),
      affordances: d.affordances || [],
      participationMechanism: d.participationMechanism || '',
      participationFriction: d.participationFriction || null,
      usability: d.usability || null,
    };
  };

  // ---- 1. EXPLORE THE SONG CARD (tightened vertical padding & zoom resolution)
  const headDur = h('span.cm-edur', null, fmtTime(dur));
  const sectionsRow = h('div.cm-secs');
  const barsLayer = h('div.cm-wf-bars');
  const beatLayer = h('div.cm-beats');
  const recLayer = h('div.cm-rec-ov');
  const selBox = h('div.cm-sel');
  const handleL = h('span.cm-hd.l', { title: 'Drag start boundary' });
  const handleR = h('span.cm-hd.r', { title: 'Drag end boundary' });
  selBox.append(handleL, handleR);
  const playhead = h('i.cm-head');
  const axisRow = h('div.cm-axis');
  const wfBox = h('div.cm-wf', null, recLayer, beatLayer, barsLayer, selBox, playhead);
  const wfWrap = h('div.cm-wf-wrap', null, sectionsRow, wfBox, axisRow);

  const selRangeLabel = h('b', null, `${fmtTime(sel.start)} — ${fmtTime(sel.end)}`);
  const selDurBadge = h('strong.cm-seldur', null, `${Math.round(sel.end - sel.start)}s`);
  const restartBtn = h('button.cm-tbtn', { title: 'Jump to selection start', ariaLabel: 'Restart selection', onclick: () => ctrl.seek(sel.start) }, icon('back'));
  const playSelBtn = h('button.cm-play', { title: 'Play selection', ariaLabel: 'Play selection' }, icon('play'));
  const loopBtn = h('button.cm-pill', { 'aria-pressed': String(ctrl.isLoop()), onclick: () => {
    const next = !ctrl.isLoop();
    ctrl.setLoopRange(sel.start, sel.end, next);
    if (next && (!ctrl.isPlaying() || ctrl.getTime() < sel.start || ctrl.getTime() > sel.end)) {
      ctrl.playRegion(sel.start, sel.end, true);
    }
    paintTransport();
  } }, icon('loop'), 'Loop selection');

  const snapBtn = h('button.cm-pill.sm', { 'aria-pressed': String(snapBeat), title: 'Snap boundaries to detected beats', onclick: () => {
    snapBeat = !snapBeat;
    snapBtn.setAttribute('aria-pressed', String(snapBeat));
    snapBtn2.setAttribute('aria-pressed', String(snapBeat));
    beatLayer.hidden = !snapBeat;
  } }, 'Snap');
  const zoomRange = h('input.cm-zoom', { type: 'range', min: '1', max: '10', step: '0.25', value: String(zoom), ariaLabel: 'Timeline zoom' });
  const setZoom = z => {
    const prevMid = viewStart + viewSpan() / 2;
    zoom = Math.max(1, Math.min(10, Number(z)));
    zoomRange.value = String(zoom);
    const targetMid = sel ? (sel.start + sel.end) / 2 : prevMid;
    viewStart = clampView(targetMid - viewSpan() / 2);
    paintTimeline();
  };
  zoomRange.oninput = () => setZoom(zoomRange.value);

  const exploreCard = h('section.cm-card.cm-explore', null,
    h('header.cm-hd-row', null, h('h4', null, 'Explore the song'), headDur),
    wfWrap,
    h('div.cm-sel-bar', null, h('span', null, 'Selected region ', selRangeLabel), selDurBadge),
    h('div.cm-ctrl-row', null,
      h('div.cm-ctrl-l', null, restartBtn, playSelBtn, loopBtn),
      h('div.cm-ctrl-r', null,
        beats.length ? snapBtn : '',
        h('button.cm-zbtn', { title: 'Zoom out', ariaLabel: 'Zoom out', onclick: () => setZoom(zoom - 0.75) }, icon('minus')),
        zoomRange,
        h('button.cm-zbtn', { title: 'Zoom in', ariaLabel: 'Zoom in', onclick: () => setZoom(zoom + 0.75) }, icon('plus')))));

  const setIc = (btn, name) => {
    if (btn.dataset.ic === name) return;
    btn.dataset.ic = name;
    btn.replaceChildren(icon(name));
  };

  const toggleRegionPlayback = (s = sel.start, e = sel.end) => {
    const t = ctrl.getTime();
    const inside = t >= s - 0.15 && t <= e + 0.15;
    if (ctrl.isPlaying() && inside) {
      ctrl.pause();
      return;
    }
    const resumeAt = (t > s + 0.15 && t < e - 0.2) ? t : s;
    ctrl.playRegion(s, e, ctrl.isLoop(), resumeAt);
  };

  playSelBtn.onclick = () => toggleRegionPlayback(sel.start, sel.end);

  // ---- 2. RECOMMENDED SNIPPETS GRID (entire card is smoothly draggable!)
  const recCards = new Map();
  const recsGrid = h('div.cm-recs-grid', null, recs.map(s => {
    const mw = renderMiniWave(peaks, dur, s.start, s.end, s.hue, 44);
    const pBtn = h('button.cm-rplay', { ariaLabel: `Play ${s.title}` }, icon('play'));
    pBtn.dataset.ic = 'play';
    const grip = h('span.cm-grip', { title: 'Drag snippet onto board', ariaLabel: `Drag ${s.title} onto board` }, '⋮⋮');
    pBtn.onclick = e => {
      e.stopPropagation();
      const wasActive = activeRecId === s.id;
      const t = ctrl.getTime();
      const inside = t >= s.start - 0.15 && t <= s.end + 0.15;
      if (ctrl.isPlaying() && inside) {
        ctrl.pause();
        return;
      }
      selectRec(s, { preservePlayhead: wasActive && inside && t < s.end - 0.2 });
      toggleRegionPlayback(s.start, s.end);
    };
    const card = h('article.cm-rec', { 'data-id': s.id, style: `--mc:${s.hue}`, tabIndex: 0 },
      h('div.cm-rec-top', null,
        h('span.cm-rec-tm', null, h('i.cm-dot'), `${fmtTime(s.start)}–${fmtTime(s.end)}`),
        grip),
      h('h5', null, s.title),
      h('div.cm-rec-wv', null, pBtn, mw.el),
      h('div.cm-rec-ft', null,
        h('span', null, `${Math.round(s.end - s.start)}s`),
        h('small', null, s.affordances?.[0] || s.category)));
    card.onpointerdown = e => {
      if (e.button || e.target.closest('button')) return;
      selectRec(s);
      if (onStartSnippetDrag) onStartSnippetDrag(e, buildSnapshot());
    };
    card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRec(s); } };
    recCards.set(s.id, { card, pBtn, mw, s });
    return card;
  }));

  const recsSection = recs.length ? h('section.cm-card.cm-recs', null,
    h('header.cm-hd-row', null, h('h4', null, 'Recommended snippets'), h('span.cm-cnt', null, `${recs.length} moments`)),
    recsGrid) : '';

  // ---- 3. REDESIGNED SELECTED MOMENT WORKSPACE (no bulky sliders, detail waveform stage + Creative opportunities + Explore with Echo)
  const detailDot = h('i.cm-dot', { style: '--mc:34' });
  const detailTitle = h('h4', null, '');
  const detailContour = h('p.cm-contour', null, '');
  const detailDur = h('strong', null, '0s');
  const detailRange = h('span', null, '');
  const stageMarkersHost = h('div.cm-st-markers');
  const stageBarsHost = h('div.cm-st-bars');
  const stageTrimL = h('span.cm-st-hd.l', { title: 'Drag left handle to trim start' });
  const stageTrimR = h('span.cm-st-hd.r', { title: 'Drag right handle to trim end' });
  const stagePlayhead = h('i.cm-st-head');
  const stageWfBox = h('div.cm-st-wf', null, stageMarkersHost, stageBarsHost, stageTrimL, stageTrimR, stagePlayhead);
  const stageAxisRow = h('div.cm-st-axis');
  const stagePlayBtn = h('button.cm-st-play', { ariaLabel: 'Play excerpt' }, icon('play'));
  const loopBtn2 = h('button.cm-st-loop', { 'aria-pressed': String(ctrl.isLoop()), onclick: () => {
    const next = !ctrl.isLoop();
    ctrl.setLoopRange(sel.start, sel.end, next);
    if (next && (!ctrl.isPlaying() || ctrl.getTime() < sel.start || ctrl.getTime() > sel.end)) {
      ctrl.playRegion(sel.start, sel.end, true);
    }
    paintTransport();
  } }, icon('loop'), 'Loop');
  const snapBtn2 = h('button.cm-st-opt', { 'aria-pressed': String(snapBeat), onclick: () => {
    snapBeat = !snapBeat;
    snapBtn.setAttribute('aria-pressed', String(snapBeat));
    snapBtn2.setAttribute('aria-pressed', String(snapBeat));
    beatLayer.hidden = !snapBeat;
  } }, icon('wave'), 'Snap');
  const zoomBtn2 = h('button.cm-st-opt', { 'aria-pressed': String(detailZoom), title: 'Toggle magnified waveform detail', onclick: () => {
    detailZoom = !detailZoom;
    zoomBtn2.setAttribute('aria-pressed', String(detailZoom));
    setZoom(detailZoom ? Math.max(2.5, Math.min(6, dur / Math.max(12, sel.end - sel.start) * 0.7)) : 1);
    paintDetail();
  } }, icon('find'), 'Zoom');

  stagePlayBtn.onclick = () => toggleRegionPlayback(sel.start, sel.end);

  const staleNote = h('div.cm-stale', { hidden: true });
  const proposalBar = h('div.cm-proposal-bar', { hidden: true });
  const cueInspectorRow = h('div.cm-cue-info', { hidden: true });
  const detailChar = h('p.cm-dchar', null, '');
  const usabilityRow = h('div.cm-usability');
  const oppsWrap = h('div.cm-opps');

  // Explore with Echo + live Headphone Flamingo Perception Instrument card
  const echoSub = h('span.cm-echo-sub', null, '');
  const echoStatusBox = h('div.cm-fl-activity', { hidden: true });
  const echoQuickRow = h('div.cm-echo-pills');

  const echoCard = h('div.cm-echo', null,
    h('div.cm-echo-top', null,
      dotAvatar('echo', { size: 30, state: 'idle', className: 'cm-echo-av' }),
      h('div.cm-echo-titles', null, h('b', null, 'Explore with Echo'), echoSub),
      h('button.cm-echo-chat', {
        type: 'button',
        title: 'Discuss this excerpt with Echo',
        ariaLabel: 'Discuss this excerpt with Echo',
        onclick: () => openEchoConversation(),
      }, icon('note'))),
    echoQuickRow,
    echoStatusBox);

  const footDrag = h('button.cm-drag-foot', {
    type: 'button',
    title: 'Drag current selection onto canvas or compatible card',
    onpointerdown: e => { if (onStartSnippetDrag) onStartSnippetDrag(e, buildSnapshot()); },
  }, h('span', null, '⋮⋮'), 'Drag onto canvas');

  const extractBtn = h('button.cm-extract', {
    type: 'button',
    onclick: () => onExtractSnippet?.(buildSnapshot(), extractBtn),
  }, icon('plus'), 'Extract snippet');

  const headGrip = h('span.cm-grip', {
    title: 'Drag selected snippet onto canvas',
    onpointerdown: e => { if (onStartSnippetDrag) onStartSnippetDrag(e, buildSnapshot()); },
  }, '⋮⋮');

  const detailCard = h('section.cm-card.cm-detail', { 'data-dot-target': 'temporal' },
    h('div.cm-det-eyebrow-row', null,
      h('span.cm-eyebrow', null, detailDot, 'Selected moment'),
      headGrip),
    h('div.cm-det-hd', null,
      h('div', null, detailTitle, detailContour),
      h('div.cm-det-tm', null, detailDur, detailRange)),
    proposalBar,
    h('div.cm-stage', null,
      stageWfBox,
      stageAxisRow,
      cueInspectorRow,
      h('div.cm-st-ctrls', null,
        h('div.cm-st-cl', null, stagePlayBtn, loopBtn2),
        h('div.cm-st-cr', null, beats.length ? snapBtn2 : '', zoomBtn2))),
    staleNote,
    detailChar,
    usabilityRow,
    oppsWrap,
    echoCard,
    h('footer.cm-det-ft', null, footDrag, extractBtn));

  // Publish active excerpt context globally so spatial Echo can act on it even if opened from main board bar
  const publishActiveContext = () => {
    const snap = buildSnapshot();
    window.__hitlabActiveExcerpt = {
      ...snap,
      onApplyCutCue(cue) {
        const cur = currentData();
        const existing = [...(cur.syncCues || [])];
        if (!existing.some(x => Math.abs(x.time - cue.time) < 0.8)) existing.unshift(cue);
        customIntel = { ...cur, start: sel.start, end: sel.end, syncCues: existing.slice(0, 4) };
        paintDetail();
      },
      onApplyLoopCheck({ loopable, note }) {
        const cur = currentData();
        customIntel = {
          ...cur,
          start: sel.start,
          end: sel.end,
          usability: { ...(cur.usability || {}), loopable: !!loopable, note: note || cur.usability?.note || '' },
        };
        if (loopable) ctrl.playRegion(sel.start, sel.end, true);
        paintDetail();
        paintTransport();
      },
      onApplyAnswer(intel) {
        customIntel = intel;
        staleBoundary = false;
        analyzedMap.set(`${sel.start.toFixed(1)}_${sel.end.toFixed(1)}`, intel);
        paintDetail();
      },
    };
  };

  function openEchoConversation(initialPrompt = '') {
    publishActiveContext();
    onEchoAction?.('open', { ...buildSnapshot(), initialPrompt });
  }

    const storageKey = `hitlab:echo-applied:${songAsset.id}`;
    const saveAppliedProp = (record) => {
      try {
        const list = JSON.parse(localStorage.getItem(storageKey) || '[]').filter(x => x.id !== record.id);
        list.push(record);
        localStorage.setItem(storageKey, JSON.stringify(list.slice(-12)));
      } catch {}
    };
    const removeAppliedProp = (propId) => {
      try {
        const list = JSON.parse(localStorage.getItem(storageKey) || '[]').filter(x => x.id !== propId);
        localStorage.setItem(storageKey, JSON.stringify(list));
      } catch {}
    };

    function applyProposalLocally(prop, { previewOnly = false, undo = false, silent = false } = {}) {
    if (!prop) return;
    if (undo && proposalUndoPrev) {
      sel = proposalUndoPrev.sel;
      customIntel = proposalUndoPrev.customIntel;
      pendingProposal = null;
      proposalUndoPrev = null;
      removeAppliedProp(prop.id);
      paintTimeline();
      paintDetail();
      paintTransport();
      return;
    }
    if (previewOnly) {
      pendingProposal = { ...prop, previewOnly: true };
      if (prop.kind === 'add_marker' && prop.marker) {
        ctrl.playRegion(Math.max(sel.start, prop.marker.time - 1.8), Math.min(dur, prop.marker.time + 4.5), false);
      } else if (prop.kind === 'edit_selection' && prop.start != null && prop.end != null) {
        ctrl.playRegion(prop.start, prop.end, true);
      }
      paintDetail();
      return;
    }
    proposalUndoPrev = { sel: { ...sel }, customIntel: customIntel ? { ...customIntel } : null };
    const cur = currentData();
    if (prop.kind === 'add_marker' && prop.marker) {
      // Replace any older generic cue within 0.4s rather than silently dropping the applied Echo marker
      const cues = [...(cur.syncCues || [])].filter(x => Math.abs(x.time - prop.marker.time) >= 0.4);
      cues.push(prop.marker);
      cues.sort((a, b) => a.time - b.time);
      customIntel = { ...cur, start: sel.start, end: sel.end, syncCues: cues.slice(0, 5) };
      selectedCueIdx = cues.findIndex(c => Math.abs(c.time - prop.marker.time) < 0.25);
      if (selectedCueIdx < 0) selectedCueIdx = 0;
    } else if (prop.kind === 'edit_selection' && prop.start != null && prop.end != null) {
      sel = { start: Number(prop.start.toFixed(2)), end: Number(prop.end.toFixed(2)) };
      customIntel = { ...cur, start: sel.start, end: sel.end, usability: { ...(cur.usability || {}), loopable: true } };
      activeRecId = null;
      ctrl.setLoopRange(sel.start, sel.end, ctrl.isLoop());
    }
    if (!silent) saveAppliedProp({ ...prop, targetRecId: activeRecId, targetStart: sel.start, targetEnd: sel.end });
    pendingProposal = null;
    staleBoundary = false;
    paintTimeline();
    paintRecSelection();
    paintDetail();
    paintTransport();
  }

  async function runEchoInvestigation(questionText, mode) {
    if (perceptionBusy) return;
    perceptionBusy = true;
    perceptionStatus = '';
    const len = Math.max(1, sel.end - sel.start);
    perceptionLabel = `Source region · ${fmtTime(sel.start)}–${fmtTime(sel.end)}`;
    renderPerceptionActivity();

    const prev = customIntel || (activeRecId ? recs.find(r => r.id === activeRecId) : null);
    const qMap = {
      cut: `Identify the single sharpest secondary synchronization point or visual reveal timestamp strictly inside ${sel.start.toFixed(1)}s to ${sel.end.toFixed(1)}s (${len.toFixed(1)}s window).`,
      loop: `Listen closely to the start (${sel.start.toFixed(1)}s) and end (${sel.end.toFixed(1)}s) of this excerpt: can this segment loop seamlessly in short-form video, and where is the cleanest turnaround beat?`,
      format: `Suggest a concrete, reproducible creator content format grounded in this ${len.toFixed(1)}s slice (${sel.start.toFixed(1)}s–${sel.end.toFixed(1)}s), with shot structure and participation friction.`,
    };
    const question = qMap[mode] || questionText;
    onEchoAction?.('start', { ...buildSnapshot(), mode, question });

    try {
      // Echo answers in a turn of its own (it listens with song_analysis and can cut the snippet onto the board)
      dispatchEvent(new CustomEvent('hitlab:ask-echo', { detail: { question, start: sel.start, end: sel.end } }));
      perceptionStatus = 'Asked Echo. The answer comes in Echo’s chat; any snippet it cuts lands on the board.';
      onEchoAction?.('done', { ...buildSnapshot(), mode, summary: perceptionStatus });
    } catch (err) {
      perceptionStatus = err?.message || 'Echo perception check unavailable.';
    } finally {
      perceptionBusy = false;
      renderPerceptionActivity();
      paintDetail();
      paintTransport();
    }
  }

  function renderPerceptionActivity() {
    if (!perceptionBusy && !perceptionStatus) {
      echoStatusBox.hidden = true;
      echoStatusBox.replaceChildren();
      return;
    }
    echoStatusBox.hidden = false;
    if (perceptionBusy) {
      echoStatusBox.className = 'cm-fl-activity active';
      echoStatusBox.replaceChildren(
        flamingoMascotEl(),
        h('div.cm-fl-info', null,
          h('b', null, 'Music Flamingo'),
          h('span', null, 'Audio perception instrument'),
          h('small', null, perceptionLabel)),
        h('div.cm-fl-wave', null, Array.from({ length: 18 }, (_, i) => h('i', { style: `--d:${(i % 5) * 0.11}s` }))));
    } else {
      echoStatusBox.className = 'cm-fl-activity done';
      echoStatusBox.replaceChildren(
        h('span.cm-fl-done-tag', null, 'Echo updated'),
        h('p', null, perceptionStatus));
    }
  }

  // ---- Boundary & Selection Synchronizers ----
  const checkBoundaryDrift = () => {
    const rec = activeRecId ? recs.find(r => r.id === activeRecId) : null;
    const baseline = customIntel || rec;
    if (!baseline) { staleBoundary = false; return; }
    staleBoundary = Math.abs(baseline.start - sel.start) > 1.0 || Math.abs(baseline.end - sel.end) > 1.0;
  };

  const applySelection = (newStart, newEnd, { keepRec = false } = {}) => {
    const s0 = Math.max(0, Math.min(dur - 1.5, Number(newStart)));
    const e0 = Math.max(s0 + 1.5, Math.min(dur, Number(newEnd)));
    sel = { start: Number(s0.toFixed(2)), end: Number(e0.toFixed(2)) };
    selectedCueIdx = 0;
    if (!keepRec) {
      const match = recs.find(r => Math.abs(r.start - sel.start) < 0.8 && Math.abs(r.end - sel.end) < 0.8);
      if (match) {
        activeRecId = match.id;
        customIntel = null;
      } else {
        const k = `${sel.start.toFixed(1)}_${sel.end.toFixed(1)}`;
        if (analyzedMap.has(k)) customIntel = analyzedMap.get(k);
        else checkBoundaryDrift();
      }
    } else {
      customIntel = null;
      staleBoundary = false;
    }
    ctrl.setLoopRange(sel.start, sel.end, ctrl.isLoop());
    if (!ctrl.isPlaying() && !keepRec) ctrl.seek(sel.start);
    publishActiveContext();
    paintTimeline();
    paintRecSelection();
    paintDetail();
    paintTransport();
  };

  function rehydrateSavedProposals() {
    try {
      const savedProps = JSON.parse(localStorage.getItem(storageKey) || '[]');
      for (const p of savedProps) {
        if (!p) continue;
        if (p.kind === 'add_marker' && p.marker && p.marker.time >= sel.start - 1 && p.marker.time <= sel.end + 1) {
          applyProposalLocally(p, { previewOnly: false, silent: true });
        }
      }
    } catch {}
  }

  function selectRec(s, { preservePlayhead = false } = {}) {
    activeRecId = s.id;
    customIntel = null;
    staleBoundary = false;
    applySelection(s.start, s.end, { keepRec: true });
    rehydrateSavedProposals();
    if (zoom > 1) {
      const span = viewSpan();
      if (s.start < viewStart || s.end > viewStart + span) {
        viewStart = clampView((s.start + s.end) / 2 - span / 2);
        paintTimeline();
      }
    }
    if (!preservePlayhead) {
      if (ctrl.isPlaying()) ctrl.playRegion(s.start, s.end, ctrl.isLoop(), s.start);
      else ctrl.seek(s.start);
    }
  }

  function paintTimeline() {
    const v0 = viewStart, span = viewSpan(), v1 = v0 + span;
    const toPct = sec => ((sec - v0) / span) * 100;

    sectionsRow.replaceChildren(...sections
      .filter(s => s.end > v0 && s.start < v1)
      .map(s => {
        const l = Math.max(0, toPct(s.start)), r = Math.min(100, toPct(s.end));
        return h('button.cm-sec', {
          type: 'button',
          style: `left:${l.toFixed(2)}%;width:${Math.max(1.5, r - l).toFixed(2)}%`,
          title: `${s.label} (${fmtTime(s.start)}–${fmtTime(s.end)})`,
          onclick: () => {
            activeRecId = null;
            applySelection(s.start, Math.min(s.end, s.start + 16));
            ctrl.seek(s.start);
          },
        }, s.label);
      }));

    recLayer.replaceChildren(...recs
      .filter(s => s.end > v0 && s.start < v1)
      .map(s => {
        const l = Math.max(0, toPct(s.start)), r = Math.min(100, toPct(s.end));
        return h('div.cm-ov' + (activeRecId === s.id ? '.on' : ''), {
          style: `left:${l.toFixed(2)}%;width:${Math.max(0.8, r - l).toFixed(2)}%;--mc:${s.hue}`,
          title: `${s.title} (${fmtTime(s.start)}–${fmtTime(s.end)})`,
        });
      }));

    beatLayer.hidden = !snapBeat;
    const visBeats = beats.filter(b => b >= v0 && b <= v1);
    const step = visBeats.length > 90 ? 4 : visBeats.length > 48 ? 2 : 1;
    beatLayer.replaceChildren(...visBeats.filter((_, idx) => idx % step === 0).map(b =>
      h('i', { style: `left:${toPct(b).toFixed(2)}%` })));

    // Consistent accent hue across Explore timeline selection & active snippet card
    const activeHue = (activeRecId && recs.find(r => r.id === activeRecId)?.hue) || 34;
    exploreCard.style.setProperty('--mc', String(activeHue));

    // Dynamic zoom resolution: scales bar density upward with zoom factor (up to 3.5x)
    const N = Math.round(140 * Math.min(3.5, Math.max(1, zoom * 0.85)));
    const slice = slicePeaks(peaks, dur, v0, v1, N);
    barsLayer.replaceChildren(...slice.map((v, i) => {
      const tBar = v0 + ((i + 0.5) / N) * span;
      const inSel = tBar >= sel.start && tBar <= sel.end;
      return h('i', { class: inSel ? 'in' : '', style: `--h:${Math.round(v * 100)}%` });
    }));

    const sl = toPct(sel.start), sr = toPct(sel.end);
    const visLeft = Math.max(0, sl), visRight = Math.min(100, sr);
    selBox.hidden = sr <= 0 || sl >= 100;
    selBox.style.left = `${visLeft.toFixed(2)}%`;
    selBox.style.width = `${Math.max(0.6, visRight - visLeft).toFixed(2)}%`;

    const ticks = 6;
    axisRow.replaceChildren(...Array.from({ length: ticks }, (_, i) => h('span', null, fmtTime(v0 + (i / (ticks - 1)) * span))));
    selRangeLabel.textContent = `${fmtTime(sel.start)} — ${fmtTime(sel.end)}`;
    selDurBadge.textContent = `${Math.round(sel.end - sel.start)}s`;
    paintPlayhead();
  }

  function paintPlayhead() {
    const t = ctrl.getTime(), v0 = viewStart, span = viewSpan(), v1 = v0 + span;
    if (t < v0 || t > v1) { playhead.hidden = true; return; }
    playhead.hidden = false;
    playhead.style.left = `${((t - v0) / span) * 100}%`;
  }

  function paintRecSelection() {
    const t = ctrl.getTime(), playing = ctrl.isPlaying();
    for (const [id, entry] of recCards) {
      const { card, pBtn, mw, s } = entry;
      card.classList.toggle('on', id === activeRecId);
      const inside = t >= s.start - 0.15 && t <= s.end + 0.15;
      setIc(pBtn, playing && inside ? 'pause' : 'play');
      mw.paintProgress(inside && s.end > s.start ? (t - s.start) / (s.end - s.start) : 0);
    }
  }

  function paintTransport() {
    const t = ctrl.getTime();
    const inside = t >= sel.start - 0.3 && t <= sel.end + 0.3;
    const playingInside = ctrl.isPlaying() && inside;
    setIc(playSelBtn, playingInside ? 'pause' : 'play');
    setIc(stagePlayBtn, playingInside ? 'pause' : 'play');
    loopBtn.setAttribute('aria-pressed', String(ctrl.isLoop()));
    loopBtn2.setAttribute('aria-pressed', String(ctrl.isLoop()));
  }

  function paintDetail() {
    const d = currentData();
    const len = Math.max(0.5, sel.end - sel.start);
    const activeHue = (activeRecId && recs.find(r => r.id === activeRecId)?.hue) || 34;
    detailDot.style.setProperty('--mc', String(activeHue));
    detailCard.style.setProperty('--mc', String(activeHue));

    detailTitle.textContent = d.title || 'Selected region';
    detailContour.textContent = d.contour || '';
    detailDur.textContent = `${Math.round(len)}s`;
    detailRange.textContent = `${fmtTime(sel.start)} — ${fmtTime(sel.end)}`;
    echoSub.textContent = `Currently understands this ${Math.round(len)}-second excerpt`;

    staleNote.hidden = !staleBoundary;
    if (staleBoundary) {
      staleNote.replaceChildren(
        h('span', null, 'Boundaries modified since last excerpt analysis.'),
        h('button', { type: 'button', onclick: () => runEchoInvestigation('Update analysis for modified region', 'cut') }, 'Refresh with Echo'));
    }

    // Detail waveform bars inside [sel.start, sel.end]
    const nBars = detailZoom ? 180 : 120;
    const vals = slicePeaks(peaks, dur, sel.start, sel.end, nBars);
    stageBarsHost.replaceChildren(...vals.map(v => h('i', { style: `--h:${Math.round(v * 100)}%` })));

    // Sync cue markers + floating pill labels (deduplicated within 1.2s so markers never stack)
    const rawCues = (d.syncCues && d.syncCues.length ? d.syncCues : [{ time: (sel.start + sel.end) / 2, type: 'Musical arrival', description: 'Sync visual change with this pulse.', musicalBasis: 'Balanced midpoint rhythmic cue' }])
      .map(c => ({ ...c, time: Math.max(sel.start, Math.min(sel.end, Number(c.time ?? (sel.start + sel.end) / 2))) }));
    const cues = [];
    for (const c of rawCues) if (!cues.some(x => Math.abs(x.time - c.time) < 1.2)) cues.push(c);
    if (selectedCueIdx >= cues.length) selectedCueIdx = 0;

    // Proposed marker overlay if previewing an Echo proposal
    const showPreviewPin = pendingProposal?.kind === 'add_marker' && pendingProposal.marker;
    const previewPct = showPreviewPin ? ((Math.max(sel.start, Math.min(sel.end, pendingProposal.marker.time)) - sel.start) / len) * 100 : null;

    stageMarkersHost.replaceChildren(
      ...cues.slice(0, 4).map((cue, idx) => {
        const pct = ((cue.time - sel.start) / len) * 100;
        const edgeCls = pct < 18 ? 'l' : pct > 82 ? 'r' : '';
        const active = idx === selectedCueIdx;
        return h('button.cm-st-cue' + (idx > 0 ? '.sec' : '') + (active ? '.active' : ''), {
          type: 'button',
          style: `left:${pct.toFixed(1)}%`,
          title: `${cue.type} (${fmtPrecise(cue.time)}): ${cue.description}`,
          onclick: ev => {
            ev.stopPropagation();
            selectedCueIdx = idx;
            ctrl.playRegion(Math.max(sel.start, cue.time - 1.5), sel.end, ctrl.isLoop());
            paintDetail();
          },
        }, h('span.cm-cue-badge' + (edgeCls ? '.' + edgeCls : ''), null, cue.type || 'Cue'), h('i.cm-cue-stem'));
      }),
      showPreviewPin
        ? h('span.cm-st-cue.preview', { style: `left:${previewPct.toFixed(1)}%` },
            h('span.cm-cue-badge', null, `${pendingProposal.marker.type} · ${fmtPrecise(pendingProposal.marker.time)}`),
            h('i.cm-cue-stem'))
        : '');

    const selCue = cues[selectedCueIdx];
    if (selCue) {
      cueInspectorRow.hidden = false;
      cueInspectorRow.replaceChildren(
        h('span.cm-cue-pos', null, `${fmtPrecise(selCue.time)} (+${Math.max(0, selCue.time - sel.start).toFixed(2)}s) · ${selCue.type}`),
        h('span.cm-cue-desc', null, selCue.description || selCue.musicalBasis || ''),
        h('button.cm-cue-aud', {
          type: 'button',
          onclick: () => ctrl.playRegion(Math.max(sel.start, selCue.time - 1.4), sel.end, ctrl.isLoop()),
        }, icon('play'), 'Audition'));
    } else {
      cueInspectorRow.hidden = true;
    }

    if (pendingProposal) {
      proposalBar.hidden = false;
      proposalBar.replaceChildren(
        h('div.cm-prop-txt', null, h('b', null, `Echo proposal: ${pendingProposal.label}`), h('span', null, pendingProposal.summary)),
        h('div.cm-prop-btns', null,
          h('button.cm-p-acc', { type: 'button', onclick: () => applyProposalLocally(pendingProposal, { previewOnly: false }) }, 'Apply change'),
          h('button.cm-p-dis', { type: 'button', onclick: () => { pendingProposal = null; paintDetail(); } }, 'Dismiss')));
    } else {
      proposalBar.hidden = true;
    }

    // Dynamic contextual quick prompts for Explore with Echo
    const hasVocals = dna?.foundational?.vocalStatus && dna.foundational.vocalStatus !== 'instrumental';
    const quickPills = [
      d.usability?.loopable ? 'Tighten loop to exact downbeats' : 'Could this excerpt loop cleanly?',
      cues.length >= 2 ? 'Compare these cut points for pacing' : 'Find the sharpest visual reveal cut point',
      hasVocals ? 'What vocal hook or POV format fits best?' : 'Suggest a montage or visual transition structure',
    ];
    echoQuickRow.replaceChildren(...quickPills.map(qTxt =>
      h('button.cm-epill', {
        type: 'button',
        onclick: () => openEchoConversation(qTxt),
      }, qTxt)));

    const axisSteps = 7;
    stageAxisRow.replaceChildren(...Array.from({ length: axisSteps }, (_, i) => h('span', null, fmtTime(sel.start + (i / (axisSteps - 1)) * len))));

    detailChar.textContent = d.musicalCharacter || '';

    const u = d.usability || {};
    const flags = [
      u.standalone && 'Standalone excerpt',
      u.clearBoundaries && 'Clear start & end',
      u.loopable && 'Naturally loopable',
      u.needsContext && 'Needs lead-in context',
    ].filter(Boolean);
    usabilityRow.replaceChildren(...flags.map(f => h('span.cm-uflag', null, icon('check'), f)));

    // Creative opportunities: up to 3 illustrated draggable tiles + Why recreate + Production requirements + 5-segment effort bar
    const aff = (d.affordances?.length ? d.affordances : ['Transformation', 'Visual reveal', 'Transition']).slice(0, 3);
    const fr = d.participationFriction || { level: 'low', reason: 'Two contrasting shots. One synchronized cut.' };
    const frBars = fr.level === 'high' ? 5 : fr.level === 'medium' ? 3 : 1;
    const frText = fr.level === 'high' ? 'High effort' : fr.level === 'medium' ? 'Medium effort' : 'Low effort';

    const oppCards = aff.map(fmtName => {
      const vis = buildOpportunityVisual(fmtName);
      const card = h('article.cm-opp-card', {
        title: `Drag "${fmtName}" onto canvas or Idea notebook`,
        tabIndex: 0,
      }, vis.art, h('div.cm-opp-txt', null, h('b', null, fmtName), h('small', null, vis.sub)));
      card.onpointerdown = e => {
        if (e.button) return;
        onDragOpportunity?.(e, {
          name: fmtName,
          sub: vis.sub,
          songName,
          artist: artistName,
          start: sel.start,
          end: sel.end,
          why: d.participationMechanism || d.emotionMeaning || '',
          mechanism: fr.reason || '',
          snippet: buildSnapshot(),
        });
      };
      return card;
    });

    oppsWrap.replaceChildren(
      h('div.cm-hd-row', null, h('h5', null, 'Creative opportunities'), h('span.cm-cnt', null, `${aff.length} direction${aff.length === 1 ? '' : 's'}`)),
      h('div.cm-opp-cards', { style: `grid-template-columns:repeat(${Math.min(3, aff.length)},minmax(0,1fr))` }, oppCards),
      h('div.cm-rationale', null,
        h('div', null, h('small', null, 'Why people might recreate it'), h('p', null, d.participationMechanism || d.emotionMeaning || 'Clear rhythmic beat invites personal reinterpretation.')),
        h('div', null,
          h('small', null, 'Production requirements'),
          h('p', null, fr.reason || 'Two contrasting shots aligned to the sync point.'),
          h('div.cm-effort', { 'data-lv': fr.level },
            Array.from({ length: 5 }, (_, k) => h('i', { class: k < frBars ? 'on' : '' })),
            h('span', null, frText)))));

    paintStageHead();
  }

  function paintStageHead() {
    const t = ctrl.getTime(), len = sel.end - sel.start;
    stagePlayhead.style.left = (t >= sel.start && t <= sel.end && len > 0)
      ? `${(((t - sel.start) / len) * 100).toFixed(2)}%`
      : '-99px';
  }

  // ---- Direct Trimming & Scrubbing on Upper Waveform ----
  const fracFromBox = (boxEl, e) => {
    const r = boxEl.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };
  const secAtEvent = e => viewStart + fracFromBox(wfBox, e) * viewSpan();

  wfBox.onpointerdown = e => {
    if (e.button) return;
    const edge = e.target.closest('.cm-hd');
    if (edge) {
      e.stopPropagation();
      const isLeft = edge.classList.contains('l');
      wfBox.setPointerCapture(e.pointerId);
      wfBox.onpointermove = m => {
        const s = snapVal(secAtEvent(m));
        activeRecId = null;
        if (isLeft) applySelection(Math.min(sel.end - 1.5, s), sel.end);
        else applySelection(sel.start, Math.max(sel.start + 1.5, s));
      };
      wfBox.onpointerup = wfBox.onpointercancel = () => { wfBox.onpointermove = wfBox.onpointerup = wfBox.onpointercancel = null; };
      return;
    }

    const startX = e.clientX, anchorT = secAtEvent(e);
    let dragging = false;
    wfBox.setPointerCapture(e.pointerId);
    wfBox.onpointermove = m => {
      if (!dragging && Math.abs(m.clientX - startX) > 6) dragging = true;
      if (!dragging) return;
      const curT = secAtEvent(m), lo = snapVal(Math.min(anchorT, curT)), hi = snapVal(Math.max(anchorT, curT));
      if (hi - lo >= 1.2) { activeRecId = null; applySelection(lo, hi); }
    };
    wfBox.onpointerup = m => {
      wfBox.onpointermove = wfBox.onpointerup = wfBox.onpointercancel = null;
      if (!dragging) ctrl.seek(Math.max(0, Math.min(dur, secAtEvent(m))));
    };
    wfBox.onpointercancel = () => { wfBox.onpointermove = wfBox.onpointerup = wfBox.onpointercancel = null; };
  };

  // ---- Direct Precision Edge Trimming & Seeking inside Selected Moment Stage ----
  stageWfBox.onpointerdown = e => {
    if (e.button || e.target.closest('.cm-st-cue')) return;
    const edge = e.target.closest('.cm-st-hd');
    if (edge) {
      e.stopPropagation();
      const isLeft = edge.classList.contains('l');
      const rect = stageWfBox.getBoundingClientRect();
      const baseStart = sel.start, baseEnd = sel.end, baseLen = Math.max(2, baseEnd - baseStart);
      // Extend drag scale slightly beyond box edges (~10s reach) for comfortable precision trimming
      stageWfBox.setPointerCapture(e.pointerId);
      stageWfBox.onpointermove = m => {
        const dxFrac = (m.clientX - e.clientX) / rect.width;
        const deltaSec = dxFrac * Math.max(baseLen, 16);
        activeRecId = null;
        if (isLeft) applySelection(snapVal(Math.max(0, Math.min(baseEnd - 1.5, baseStart + deltaSec))), baseEnd);
        else applySelection(baseStart, snapVal(Math.min(dur, Math.max(baseStart + 1.5, baseEnd + deltaSec))));
      };
      stageWfBox.onpointerup = stageWfBox.onpointercancel = () => {
        stageWfBox.onpointermove = stageWfBox.onpointerup = stageWfBox.onpointercancel = null;
      };
      return;
    }
    const f = fracFromBox(stageWfBox, e);
    ctrl.seek(sel.start + f * (sel.end - sel.start));
  };

  const unsub = ctrl.subscribe(() => {
    paintPlayhead();
    paintRecSelection();
    paintTransport();
    paintStageHead();
  });

  // Rehydrate Echo proposals previously applied for this song across modal closes, snippet switches, and page reloads
  rehydrateSavedProposals();

  publishActiveContext();
  paintTimeline();
  paintRecSelection();
  paintDetail();
  paintTransport();

  const rootEl = h('div.cm-wrap', null, exploreCard, recsSection, detailCard);
  rootEl.getState = () => ({
    sel: { ...sel },
    activeRecId,
    zoom,
    detailZoom,
    viewStart,
    snapBeat,
    customIntel: customIntel ? { ...customIntel } : null,
    staleBoundary,
    selectedCueIdx,
    pendingProposal,
    analyzedEntries: [...analyzedMap.entries()],
  });
  rootEl.applyProposal = applyProposalLocally;
  rootEl.cleanup = () => {
    unsub();
    if (window.__hitlabActiveExcerpt?.songId === songAsset.id) delete window.__hitlabActiveExcerpt;
  };
  return rootEl;
}
