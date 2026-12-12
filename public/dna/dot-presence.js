// Universal event-driven Dot identity, character activity animations, centered loading,
// and workspace spatial presence. Reusable across every Dot and workspace in Hitlab.
// All activity states and spatial targets are strictly driven by real backend execution events.
import { h } from '../app.js';
import { subscribe } from '../dots.js';

export const DOT_META = {
  echo: { id: 'echo', name: 'Echo', specialty: 'Audio specialist', role: 'Audio specialist · Song intelligence & musical moments', color: '#A8D7B3', ink: '#345E40' },
  byte: { id: 'byte', name: 'Byte', specialty: 'Data specialist', role: 'Data specialist · Market research & board strategy', color: '#BCA7EA', ink: '#594276' },
  cut:  { id: 'cut',  name: 'Cut',  specialty: 'Video specialist', role: 'Video specialist · Shot craft, cadence & editing', color: '#F2AC95', ink: '#8B4938' },
};

export const resolveDotId = (dotId = 'echo') => (dotId === 'dot' ? 'byte' : dotId);

export const ACTIVITY_STATES = ['listening', 'thinking', 'researching', 'building', 'reviewing', 'waiting'];

const ACTIVITY_RULES = [
  [/retri|stored|cached|loaded|check/i, 'reviewing'],
  [/listen|flamingo|track|hear|excerpt|vocal/i, 'listening'],
  [/wait|queue|paused|hold|pending|slot/i, 'waiting'],
  [/search|precedent|compar|context|image|photo|world|lookup|web|culture|finding/i, 'researching'],
  [/verif|review|audit|conflict|inspect|test|compare|simulat/i, 'reviewing'],
  [/build|creat|posit|synthes|snippet|moment|format|script|cut|render|compos|writ|sorting/i, 'building'],
];

/** Map real backend task/instrument/stage text strictly onto one of the 6 canonical activity states. */
export function classifyActivity(msg = '', stage = '') {
  const s = `${stage} ${msg}`;
  if (/^(queued|waiting)$/i.test(stage)) return 'waiting';
  if (/retri|stored|cached|loaded/i.test(msg)) return 'reviewing';
  if (/^(flamingo|audio)$/i.test(stage)) return 'listening';
  if (/^(comparables)$/i.test(stage)) return 'researching';
  if (/^(positioning)$/i.test(stage)) return 'reviewing';
  if (/^(sound|emotion|worlds|temporal)$/i.test(stage)) return 'building';
  for (const [re, kind] of ACTIVITY_RULES) if (re.test(s)) return kind;
  return 'thinking';
}

/**
 * Shared reusable Dot character avatar with expressive body, eyes, eyelids, head tilt,
 * gaze shifts, and small activity props for `listening`, `thinking`, `researching`, `building`,
 * `reviewing`, `waiting`, or `idle`.
 */
export function dotAvatar(dotId = 'echo', { size = 36, state = 'idle', className = '', showProps = false } = {}) {
  const meta = DOT_META[resolveDotId(dotId)] || DOT_META.echo;
  const propsEl = showProps
    ? h('span.dp-props', { 'aria-hidden': 'true' },
        h('span.dp-prop-notes', null,
          h('i.l1', null, '♪'),
          h('i.l2', null, '♫'),
          h('i.r1', null, '♫'),
          h('i.r2', null, '♪'),
          h('i.r3', null, '♩')),
        h('span.dp-prop-refs', null, h('i'), h('i'), h('i')),
        h('span.dp-prop-build', null, h('i'), h('i')),
        h('span.dp-prop-review', null, h('i')))
    : '';

  const wrap = h('span.ag.dp-avatar' + (className ? '.' + className.replace(/\s+/g, '.') : ''), {
    'data-dot': meta.id,
    'data-state': state,
    style: `--s:${size}px;--color:${meta.color};--ink:${meta.ink}`,
    'aria-hidden': 'true',
  },
    h('span.body', null,
      h('span.eyes', null, h('i.eye'), h('i.eye'))),
    propsEl);
  wrap.setDotState = next => { wrap.setAttribute('data-state', next || 'idle'); };
  return wrap;
}

/** Hitlab's event stream (one connection, shared with the rest of the app). */
export const subscribeEvents = fn => subscribe(fn);

/**
 * Centered character-driven loading state (no concentric rings, no fake progress,
 * no redundant artist/song/technical metadata). Driven strictly by real backend activity events.
 */
export function centeredDotLoader({ dotId = 'echo', message = 'Listening…', stage = 'loading', onCancel } = {}) {
  const initialActivity = classifyActivity(message, stage);
  const avatar = dotAvatar(dotId, { size: 64, state: initialActivity, className: 'dp-center-av', showProps: true });
  const msgEl = h('p.dp-msg', null, message);
  const waves = h('div.dp-eq', { 'aria-hidden': 'true' },
    Array.from({ length: 9 }, (_, i) => h('i', { style: `--i:${i};--h:${[38, 62, 86, 52, 94, 70, 82, 48, 34][i]}%` })));
  const cancelBtn = onCancel
    ? h('button.dp-cancel', { type: 'button', onclick: onCancel }, 'Pause')
    : '';

  const el = h('section.dp-center', { 'aria-live': 'polite', 'data-activity': initialActivity },
    h('div.dp-stage', null, avatar, waves),
    msgEl,
    cancelBtn);

  el.update = ({ message: m, stage: st, activity } = {}) => {
    const kind = activity || classifyActivity(m || '', st || '');
    el.setAttribute('data-activity', kind);
    avatar.setDotState(kind);
    if (m) msgEl.textContent = m;
  };
  el.setError = errText => {
    el.setAttribute('data-activity', 'waiting');
    avatar.setDotState('waiting');
    msgEl.textContent = errText || 'Paused before finishing.';
    if (cancelBtn) cancelBtn.hidden = true;
  };
  return el;
}

/**
 * Spatial floating Dot presence anchored inside an expanded card or workspace.
 * Glides toward `[data-dot-target="..."]` as real components appear or update,
 * displays active character animation + concise note, and yields on human interaction.
 */
export function attachWorkspacePresence(containerEl, { dotId = 'echo' } = {}) {
  const avatar = dotAvatar(dotId, { size: 32, state: 'idle', className: 'dp-cur-av', showProps: true });
  const bubble = h('span.dp-bubble', null, '');
  const cursor = h('div.dp-cursor', { hidden: true, 'aria-hidden': 'true' }, avatar, bubble);
  containerEl.append(cursor);

  let activeTarget = null;
  let activeHighlightEl = null;
  let humanBusyEl = null;

  const clearHighlight = () => {
    if (activeHighlightEl) { activeHighlightEl.classList.remove('dp-target-active'); activeHighlightEl = null; }
  };

  const onHumanTouch = e => {
    const t = e.target?.closest?.('[data-dot-target]');
    humanBusyEl = t || null;
    if (humanBusyEl && humanBusyEl === activeHighlightEl) {
      clearHighlight();
      cursor.classList.add('dp-yielded');
    }
  };
  const onHumanRelease = () => { humanBusyEl = null; cursor.classList.remove('dp-yielded'); };
  containerEl.addEventListener('pointerdown', onHumanTouch, { passive: true });
  containerEl.addEventListener('pointerup', onHumanRelease, { passive: true });

  const moveToTarget = (targetName, message, stage = '') => {
    const kind = classifyActivity(message, stage);
    avatar.setDotState(kind);
    bubble.textContent = message || '';
    activeTarget = targetName;

    if (!targetName || targetName === 'center') {
      clearHighlight();
      cursor.hidden = true;
      return;
    }

    const anchor = containerEl.querySelector(`[data-dot-target="${CSS.escape(targetName)}"]`);
    if (!anchor || anchor === humanBusyEl) {
      clearHighlight();
      cursor.hidden = true;
      return;
    }

    clearHighlight();
    activeHighlightEl = anchor;
    anchor.classList.add('dp-target-active');

    const cRect = containerEl.getBoundingClientRect();
    const aRect = anchor.getBoundingClientRect();
    const x = Math.max(16, Math.min(containerEl.clientWidth - 340, aRect.right - cRect.left + containerEl.scrollLeft - 320));
    const y = Math.max(10, aRect.top - cRect.top + containerEl.scrollTop + 10);

    cursor.hidden = false;
    cursor.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  };

  const hide = () => {
    activeTarget = null;
    clearHighlight();
    cursor.hidden = true;
  };

  const destroy = () => {
    hide();
    containerEl.removeEventListener('pointerdown', onHumanTouch);
    containerEl.removeEventListener('pointerup', onHumanRelease);
    cursor.remove();
  };

  return {
    el: cursor,
    moveTo: moveToTarget,
    getTarget: () => activeTarget,
    hide,
    destroy,
  };
}
