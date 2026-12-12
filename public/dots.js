// The Dots: Echo (audio), Byte (data and strategy) and Cut (video). Their faces, their seats in the top bar,
// and the live event stream that says what each one is doing.
import { h, api } from './app.js';

export const DOTS = {
  echo: { id: 'echo', name: 'Echo', role: 'Audio specialist', color: '#A8D7B3', ink: '#345E40', hi: 'I listen. Ask me what the song does, where the hook is, or to cut a snippet.' },
  byte: { id: 'byte', name: 'Byte', role: 'Research and strategy', color: '#BCA7EA', ink: '#594276', hi: 'I research the audiences, their culture and the song. Ask me to dig into something, or for ideas.' },
  cut: { id: 'cut', name: 'Cut', role: 'Video specialist', color: '#F2AC95', ink: '#8B4938', hi: 'I make the videos. Ask me for a shot list, to look at footage, or to edit.' },
};
export const dotId = id => (id === 'dot' ? 'byte' : DOTS[id] ? id : 'byte');

export function avatar(id, { size = 32, state = 'idle', className = '' } = {}) {
  const m = DOTS[dotId(id)];
  const e = h('span.ag.dp-avatar' + (className ? '.' + className : ''), { 'data-dot': m.id, 'data-state': state, style: `--s:${size}px;--color:${m.color};--ink:${m.ink}`, 'aria-hidden': 'true' },
    h('span.body', null, h('span.eyes', null, h('i.eye'), h('i.eye'))));
  e.setState = s => e.setAttribute('data-state', s || 'idle');
  return e;
}

// ---- one event stream for the page
const subs = new Set(); let es = null;
function connect() {
  if (es) return; es = new EventSource('/api/events');
  es.onmessage = m => { let e; try { e = JSON.parse(m.data); } catch { return; } for (const f of subs) try { f(e); } catch (err) { console.error(err); } };
  es.onerror = () => { es.close(); es = null; setTimeout(connect, 1500); };
}
export function subscribe(f) { subs.add(f); connect(); return () => subs.delete(f); }

// ---- what each Dot is doing, and what it said that you have not read yet
export const state = Object.fromEntries(Object.keys(DOTS).map(k => [k, { busy: 0, note: '', unread: 0 }]));
const seatEls = {};
export function seats(onClick) {
  const box = h('span.dots', { role: 'group', ariaLabel: 'The Dots' });
  for (const m of Object.values(DOTS)) {
    const av = avatar(m.id, { size: 30 }), badge = h('span.dot-badge'), note = h('span.dot-note');
    const b = h('button.dot-seat', { 'data-dot': m.id, title: `${m.name} · ${m.role}`, ariaLabel: `Talk to ${m.name}, ${m.role}`, onclick: () => onClick(m.id) }, av, badge, note);
    seatEls[m.id] = { b, av, badge, note }; box.append(b);
  }
  paintSeats(); return box;
}
function paintSeats() {
  for (const [id, s] of Object.entries(state)) {
    const e = seatEls[id]; if (!e || !e.b.isConnected) continue;
    e.av.setState(s.busy ? 'thinking' : 'idle'); e.b.classList.toggle('busy', !!s.busy);
    e.badge.textContent = s.unread || ''; e.b.classList.toggle('has', s.unread > 0);
    e.note.textContent = s.busy ? s.note : '';
  }
}
export function read(id) { state[id].unread = 0; paintSeats(); }
let open = null; // the Dot whose chat is on screen counts nothing as unread
export const chatOpen = id => { open = id; if (id) read(id); };
subscribe(e => {
  const id = e.dot && dotId(e.dot), s = id && state[id]; if (!s) return;
  if (e.type === 'turn.started') { s.busy++; s.note = e.note || 'Thinking…'; }
  else if (e.type === 'turn.progress') s.note = e.note || s.note;
  else if (e.type === 'turn.ended') { s.busy = Math.max(0, s.busy - 1); if (!s.busy) s.note = ''; }
  else if (e.type === 'message' && e.message?.from === 'dot' && open !== id) s.unread++;
  paintSeats();
});

/** Ask a Dot something on a board. The sidebar's instruments and the chat both come through here. */
export const ask = (board, dot, text, extra = {}) => api('/api/ask', { board, dot: dotId(dot), text, ...extra });
export const stop = (board, dot) => api('/api/stop', { board, dot: dotId(dot) });
