// Reusable single-workspace navigation stack.
// Guarantees that only ONE expanded workspace (e.g. Song DNA OR Centered Dot Chat) is visible at once,
// smoothly saving and restoring exact scroll, playback, selection, and editing state across transitions.
import { h } from './app.js';

const stack = [];
let overlay = null;
let keyInstalled = false;

function installKeyHandler() {
  if (keyInstalled) return;
  keyInstalled = true;
  addEventListener('keydown', e => {
    if (!stack.length || e.key !== 'Escape' || e.defaultPrevented) return;
    // Only pop workspace when no active drag, floating toolbar, or popover claimed Escape
    e.stopPropagation();
    popWorkspace();
  }, false);
}

function ensureOverlay() {
  installKeyHandler();
  if (overlay && overlay.isConnected) return overlay;
  overlay = h('div.wn-layer.k-xl', {
    onpointerdown: e => { if (e.target === overlay) popWorkspace(); },
  });
  document.body.append(overlay);
  return overlay;
}

function swapCard(nextCard, direction = 'forward') {
  const host = ensureOverlay();
  const prev = host.firstElementChild;
  if (prev) {
    prev.classList.add(direction === 'back' ? 'wn-exit-down' : 'wn-exit-up');
    const prevRef = prev;
    setTimeout(() => { if (prevRef.parentNode === host) prevRef.remove(); }, 180);
  }
  nextCard.classList.add(direction === 'back' ? 'wn-enter-back' : 'wn-enter');
  host.append(nextCard);
  requestAnimationFrame(() => nextCard.classList.add('wn-ready'));
}

/**
 * Push and display a workspace (`spec = { id, kind, captureState?, mount(restoredState, returnPayload), onDispose? }`).
 * Replaces the active workspace cleanly while preserving earlier stack entries for exact restoration on pop.
 */
export function openWorkspace(spec, { resetStack = true } = {}) {
  const top = stack[stack.length - 1];
  if (top) {
    try { top.savedState = top.captureState?.() ?? null; } catch {}
    try { top.onBeforeHide?.(); } catch {}
    if (resetStack) {
      while (stack.length) {
        const old = stack.pop();
        try { old.onDispose?.(); } catch {}
      }
    }
  }
  const entry = { ...spec, savedState: null };
  stack.push(entry);
  const el = entry.mount(null, null);
  entry.el = el;
  swapCard(el, 'forward');
  return entry;
}

export function pushWorkspace(spec) {
  return openWorkspace(spec, { resetStack: false });
}

/**
 * Close current workspace and restore the previous stacked workspace to its exact captured state.
 */
export function popWorkspace(returnPayload = null) {
  if (!stack.length) return false;
  const leaving = stack.pop();
  try { leaving.onBeforeHide?.(); } catch {}
  try { leaving.onDispose?.(); } catch {}

  const prev = stack[stack.length - 1];
  if (!prev) {
    closeAllWorkspaces();
    return false;
  }
  const el = prev.mount(prev.savedState, returnPayload);
  prev.el = el;
  swapCard(el, 'back');
  return true;
}

export function closeAllWorkspaces() {
  while (stack.length) {
    const e = stack.pop();
    try { e.onBeforeHide?.(); } catch {}
    try { e.onDispose?.(); } catch {}
  }
  if (overlay) {
    overlay.classList.add('wn-closing');
    const ref = overlay;
    overlay = null;
    setTimeout(() => ref.remove(), 160);
  }
}

export function currentWorkspace() {
  return stack[stack.length - 1] || null;
}
