// A conversation with one Dot about one board: history, live progress while it works, attachments from the board or the computer.
import { h, icon, api, db, src } from './app.js';
import { DOTS, avatar, subscribe, ask, stop, chatOpen } from './dots.js';

const clock = t => { try { return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// **bold**, *italic*, `code`, bullet lines and links, as elements: model text never becomes markup
function rich(text) {
  const out = [];
  String(text || '').split('\n').forEach((line, n) => {
    if (n) out.push('\n');
    const re = /\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*|(https?:\/\/[^\s)]+)/g; let last = 0, m;
    while ((m = re.exec(line))) {
      if (m.index > last) out.push(line.slice(last, m.index));
      out.push(m[1] ? h('strong', null, m[1]) : m[2] ? h('code.ch-code', null, m[2]) : m[3] ? h('em', null, m[3]) : h('a', { href: m[4], target: '_blank', rel: 'noopener noreferrer' }, new URL(m[4]).hostname.replace(/^www\./, '')));
      last = re.lastIndex;
    }
    if (last < line.length) out.push(line.slice(last));
  });
  return out;
}
const chip = (a, onRemove) => h('span.ch-att-pill' + (onRemove ? '.draft' : ''), null,
  a.kind === 'image' && a.url ? h('img.ch-att-img', { src: a.url, alt: '' }) : h('span.ch-att-ic', null, icon(a.kind === 'audio' ? 'disc' : a.kind === 'video' ? 'video' : a.kind === 'image' ? 'image' : 'note')),
  h('span.ch-att-lbl', null, h('b', null, a.title || 'Attachment'), a.subtitle ? h('small', null, a.subtitle) : ''),
  onRemove ? h('button.ch-att-x', { type: 'button', ariaLabel: 'Remove attachment', onclick: onRemove }, icon('x')) : '');

/**
 * The chat panel. `board` is the open board, `refs()` lists its cards for attaching, `onCard(id)` shows a card a message points to.
 */
export function chatView({ board, dot, refs, onCard, onClose, prompt, attach: preset }) {
  const m = DOTS[dot];
  let messages = [], live = null, drafts = [], gone = false;
  const head = avatar(dot, { size: 34, className: 'ch-hd-av' });
  const stopBtn = h('button.ch-stop', { type: 'button', hidden: true, onclick: () => stop(board.id, dot).catch(() => {}) }, icon('stop'), 'Stop');
  const header = h('header.ch-hd', null, head, h('div.ch-hd-tx', null, h('b', null, m.name), h('span', null, m.role)), stopBtn,
    h('button.ico.ch-x', { ariaLabel: 'Close chat', onclick: onClose }, icon('x')));
  const list = h('div.ch-ms', { role: 'log', 'aria-live': 'polite' });
  const near = () => list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const bottom = () => requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });

  function row(x, spring) {
    const mine = x.from === 'human';
    const cards = (x.cards || []).map(id => board.items.find(i => i.id === id)).filter(Boolean);
    return h('div.ch-row.' + (mine ? 'mine' : 'dot') + (spring && !still() ? '.spring-in' : ''), null,
      mine ? '' : avatar(dot, { size: 26, className: 'ch-row-av' }),
      h('div.ch-col', null,
        x.attachments?.length ? h('div.ch-msg-atts', null, x.attachments.map(a => chip(a))) : '',
        x.text ? h('div.ch-bbl' + (x.error ? '.err' : ''), null, ...rich(x.text)) : '',
        cards.length ? h('div.ch-cards', null, cards.map(c => h('button.ch-card', { type: 'button', onclick: () => onCard(c.id) }, icon(c.t === 'note' ? 'bulb' : c.t === 'edit' ? 'video' : 'note'), h('span', null, (c.title || c.text || c.n || c.t).split('\n')[0].slice(0, 60))))) : '',
        h('span.ch-tm', null, clock(x.at), x.recipe ? ` · ${x.recipe}` : '')));
  }
  function paint(spring = false) {
    const keep = near();
    const rows = messages.map((x, k) => row(x, spring && k === messages.length - 1));
    if (!rows.length) rows.push(h('div.ch-empty', null, avatar(dot, { size: 46 }), h('b', null, `Chat with ${m.name}`), h('p', null, m.hi)));
    if (live) rows.push(h('div.ch-row.dot.ch-live', null, avatar(dot, { size: 26, state: 'thinking', className: 'ch-row-av' }),
      h('div.ch-col', null, h('div.ch-think-bbl', null, h('span.ch-dots', null, h('i'), h('i'), h('i')), h('span', null, live.note || `${m.name} is thinking…`)),
        live.steps.length ? h('ul.ch-steps', null, live.steps.slice(-6).map(s => h('li' + (s.ok === false ? '.bad' : ''), null, s.text))) : '')));
    list.replaceChildren(...rows); head.setState(live ? 'thinking' : 'idle'); stopBtn.hidden = !live;
    if (keep || spring) bottom();
  }

  // composer: text, files from the computer, cards from the board
  const drafted = h('div.ch-drafts', { hidden: true });
  const paintDrafts = () => { drafted.hidden = !drafts.length; drafted.replaceChildren(...drafts.map((a, k) => chip(a, () => { drafts.splice(k, 1); paintDrafts(); }))); };
  const file = h('input', { type: 'file', multiple: true, accept: 'image/*,video/*,audio/*', hidden: true });
  async function upload(f) {
    const r = await fetch(`/api/upload?name=${encodeURIComponent(f.name)}`, { method: 'PUT', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f });
    if (!r.ok) return; const a = await r.json(); db.assets[a.id] = a;
    drafts.push({ kind: a.kind, title: a.name, asset: a.id, url: a.kind === 'image' ? src(a.id) : undefined }); paintDrafts();
  }
  file.onchange = async () => { for (const f of file.files) await upload(f).catch(() => {}); file.value = ''; };
  const menu = h('div.ch-menu', { hidden: true });
  const attach = h('button.ch-att-btn', { type: 'button', ariaLabel: 'Attach a file or a card', onclick: () => {
    if (!menu.hidden) return menu.hidden = true;
    const l = refs().slice(0, 14);
    menu.replaceChildren(h('button.ch-mi.upload', { type: 'button', onclick: () => { menu.hidden = true; file.click(); } }, icon('upload'), 'Photo, video or audio from this computer…'),
      l.length ? h('div.ch-menu-sep', null, 'From this board') : '',
      ...l.map(it => h('button.ch-mi', { type: 'button', onclick: () => { if (!drafts.some(d => d.card === it.card)) drafts.push(it); menu.hidden = true; paintDrafts(); } }, icon(it.kind === 'audio' ? 'disc' : it.kind === 'video' ? 'video' : 'note'), h('span', null, it.title), it.subtitle ? h('small', null, it.subtitle) : '')));
    menu.hidden = false;
  } }, icon('plus'));
  const input = h('textarea.ch-inp', { rows: 1, placeholder: `Message ${m.name}…`, ariaLabel: `Message ${m.name}`,
    oninput: () => { input.style.height = 'auto'; input.style.height = Math.min(140, Math.max(40, input.scrollHeight)) + 'px'; },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } },
    onpaste: async e => { const f = [...(e.clipboardData?.files || [])]; if (!f.length) return; e.preventDefault(); for (const x of f) await upload(x).catch(() => {}); } });
  const sendBtn = h('button.ch-send', { type: 'submit', ariaLabel: 'Send', style: `--color:${m.color};--ink:${m.ink}` }, icon('send'));
  const composer = h('form.ch-comp', { onsubmit: e => { e.preventDefault(); send(); } }, file, menu, drafted, h('div.ch-comp-row', null, attach, input, sendBtn));

  async function send(text = input.value.trim()) {
    const atts = drafts.slice(); if (!text && !atts.length) return;
    input.value = ''; input.style.height = '40px'; drafts = []; paintDrafts();
    try { await ask(board.id, dot, text || 'Have a look at these.', { attachments: atts }); }
    catch (e) { messages.push({ from: 'dot', text: e.message, error: true, at: Date.now() }); paint(true); }
  }

  const el = h('section.ch-modal.ch-side', { role: 'dialog', ariaLabel: `Conversation with ${m.name}`, style: `--dot-c:${m.color};--dot-i:${m.ink}`,
    ondragover: e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); e.stopPropagation(); } },
    ondrop: async e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); for (const f of e.dataTransfer.files) await upload(f).catch(() => {}); } },
    header, h('div.ch-body', null, list), composer);

  api(`/api/thread?board=${encodeURIComponent(board.id)}&dot=${dot}`).then(t => {
    if (gone) return; messages = t.messages || []; live = t.running ? { note: t.running.note, steps: [] } : null; paint(); bottom();
    if (prompt) send(prompt);
  }, () => paint());
  const off = subscribe(e => {
    if (gone || e.board !== board.id || e.dot !== dot) return;
    if (e.type === 'message') { if (!messages.some(x => x.id === e.message.id)) { messages.push(e.message); paint(true); } }
    else if (e.type === 'turn.started') { live = { note: e.note, steps: [] }; paint(); }
    else if (e.type === 'turn.progress' && live) { if (e.step) live.steps.push(e.step); if (e.note) live.note = e.note; paint(); }
    else if (e.type === 'turn.ended') { live = null; paint(); }
  });
  chatOpen(dot);
  requestAnimationFrame(() => input.focus());
  el.cleanup = () => { gone = true; off(); chatOpen(null); };
  el.send = send;
  el.attach = l => { for (const a of l) if (!drafts.some(d => d.card && d.card === a.card)) drafts.push(a); paintDrafts(); setTimeout(() => input.focus(), 50); };
  if (preset?.length) el.attach(preset);
  return el;
}
