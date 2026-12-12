// Projects: the screen before the board. A project is one song to market for one artist. Starting one asks for the
// song file and the artist from the label's knowledge base; its board opens with four cards: the song, the artist,
// the label and the audience.
import { h, icon, db, put, take, pick } from './app.js';
import { uid } from './media.js';
import * as board from './board.js';
import { roster, SIZE } from './cards.js';

const root = document.getElementById('projects'), all = () => Object.values(db.boards).sort((a, b) => b.edited - a.edited);
const when = t => { const d = (Date.now() - t) / 864e5; return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 30 ? `${Math.floor(d)} days ago` : new Date(t).toLocaleDateString(); };
let people = [];

export async function show() {
  board.leave(); root.hidden = false; document.getElementById('board').hidden = true; document.title = 'Projects · Hitlab'; if (location.hash) history.replaceState(null, '', location.pathname);
  draw(); try { people = (await roster()).artists || []; } catch { people = []; } draw();
}
export function openProject(b) {
  root.hidden = true; document.getElementById('board').hidden = false; document.title = b.name + ' · Hitlab'; history.replaceState(null, '', '#' + b.id); board.open(b);
}

function draw() {
  const l = all(), face = b => people.find(p => p.id === b.artist);
  root.replaceChildren(h('header.k-pt', null, h('span.logo', null, h('img', { src: 'logo.svg', alt: 'hitlab.' })), h('span.k-sp'), h('button.btn.b1', { onclick: start }, icon('plus'), 'New project')),
    h('div.k-pw', null, h('h1', null, 'Projects'), h('p.s', null, 'One project is one song to market. Pick one up, or start a new one.'),
      l.length ? h('div.k-pg', null, l.map(b => {
        const a = face(b), song = (b.assets || []).map(k => db.assets[k]).find(x => x?.kind === 'audio');
        return h('div.k-pc', null,
          h('button.k-po', { onclick: () => openProject(b), ariaLabel: 'Open ' + b.name }, a?.image ? h('img', { src: a.image, alt: '', referrerPolicy: 'no-referrer' }) : song?.thumb ? h('img', { src: song.thumb, alt: '' }) : h('span.k-ni', null, icon('music')),
            h('span.k-pn', null, h('b', null, b.name), h('span.s', null, [a?.name || (b.artist ? '' : 'No artist'), song?.name].filter(Boolean).join(' · ')), h('span.s', null, when(b.edited)))),
          h('div.k-pa', null, h('button.ico', { ariaLabel: 'Rename ' + b.name, 'data-tip': 'Rename', onclick: () => rename(b) }, icon('pen')), h('button.ico', { ariaLabel: 'Delete ' + b.name, 'data-tip': 'Delete', onclick: () => drop(b) }, icon('bin'))));
      })) : h('div.k-pe', null, h('p', null, 'No projects yet.'), h('button.btn.b1', { onclick: start }, 'Start the first one'))));
}
function rename(b) { const n = prompt('Project name', b.name)?.trim(); if (!n) return; b.name = n.slice(0, 80); b.edited = Date.now(); put('boards', b); draw(); }
function drop(b) { if (!confirm(`Delete “${b.name}”? Its board and cards go. The song file stays in the library.`)) return; delete db.boards[b.id]; fetch('/api/boards/' + b.id, { method: 'DELETE' }); draw(); }

// ---- a new project: the song, the artist, a name
function start() {
  let file = null, who = null; const name = h('input.k-in', { placeholder: 'Named after the song', maxLength: 80, ariaLabel: 'Project name' });
  const go = h('button.btn.b1', { disabled: true, onclick: make }, 'Start project'), ok = () => go.disabled = !(file && who);
  const songBox = h('button.k-dz', { onclick: () => { pick(f => setSong(f.find(x => x.type.startsWith('audio/')) || f[0]), 'audio/*'); } });
  const setSong = f => { if (!f) return; file = f; songBox.replaceChildren(icon('music'), h('b', null, f.name), h('span.s', null, 'Change')); songBox.classList.add('on'); if (!name.value) name.placeholder = f.name.replace(/\.[^.]+$/, ''); ok(); };
  songBox.append(icon('music'), h('b', null, 'Choose the song'), h('span.s', null, 'or drop an audio file here'));
  songBox.ondragover = e => e.preventDefault(); songBox.ondrop = e => { e.preventDefault(); e.stopPropagation(); setSong([...e.dataTransfer.files].find(x => x.type.startsWith('audio/'))); };
  const grid = h('div.k-ag2', { role: 'radiogroup', ariaLabel: 'Artist' }, people.length ? people.map(p => h('button', { role: 'radio', 'aria-checked': false, onclick: e => { who = p; for (const b of grid.children) b.setAttribute('aria-checked', b === e.currentTarget); ok(); } },
    p.image ? h('img', { src: p.image, alt: '', referrerPolicy: 'no-referrer' }) : h('span.k-ni', null, icon('mic')), h('b', null, p.name), h('span.s', null, (p.genres || []).slice(0, 2).join(' · ')))) : h('p.s', null, 'The label knowledge base isn’t available, so there are no artists to choose from.'));
  const dlg = h('div.k-xl', { onpointerdown: e => e.target === dlg && dlg.remove() }, h('section.k-xp.k-np', { role: 'dialog', ariaLabel: 'New project', ariaModal: 'true' },
    h('button.ico.k-xc', { ariaLabel: 'Close', onclick: () => dlg.remove() }, icon('x')), h('h2', null, 'New project'),
    h('h4', null, '1 · The song you want to market'), songBox, h('h4', null, '2 · The artist'), grid, h('h4', null, '3 · Name'), name, h('div.k-na', null, go)));
  dlg.onkeydown = e => e.key === 'Escape' && dlg.remove(); root.append(dlg); songBox.focus();
  function make() {
    const [g] = take([file]), n = name.value.trim() || name.placeholder, at = (k, x, y) => ({ id: uid(), t: k, k: who.id, x, y, w: SIZE[k][0], h: SIZE[k][1] });
    g.a.artist = who.name; put('assets', g.a);
    // the label signs the artist, the artist sings the song, the artist has an audience, the song is aimed at it
    const L = at('label', 0, 0), A = at('artist', 300, 90), S = { id: uid(), t: 'song', a: g.a.id, x: 60, y: 400, w: 460, h: 176 }, U = at('audience', 640, 300);
    const ln = (f, t, n) => ({ id: uid(), t: 'link', from: f.id, to: t.id, n });
    const b = { id: uid(), name: n, artist: who.id, project: 1, assets: [g.a.id], ideas: [], made: Date.now(), edited: Date.now(),
      items: [L, A, S, U, ln(L, A, 'signs'), ln(A, S, 'sings'), ln(A, U, 'fans'), ln(S, U, 'for')] };
    db.boards[b.id] = b; put('boards', b); dlg.remove();
    g.ready.then(() => { put('assets', g.a); board.redraw(g.a.id); }); openProject(b);
  }
}
