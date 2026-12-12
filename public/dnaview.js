// The expanded Artist DNA and Song DNA pages: dark, full pages in the app's workspace layer (the views live in dna/).
// What they send back (a tile dragged to the board, a snippet cut from the song, a question for Echo or Byte) arrives
// as window events that the board handles.
import { h, icon, api } from './app.js';
import { openWorkspace, closeAllWorkspaces } from './nav.js';
import { artistView } from './dna/artist.js';
import { songDnaView } from './dna/song.js';
import { audienceView } from './dna/audience.js';
import { labelView } from './dna/label.js';

const got = new Map(), dna = p => { if (!got.has(p)) got.set(p, api('/api/dna/' + p).catch(e => { got.delete(p); throw e; })); return got.get(p); };
const live = async k => { // the audience's live figures for the artist page header, when Soundcharts is set up
  const u = await api('/api/kb/audience/' + encodeURIComponent(k)).catch(() => null), P = u?.live?.platforms || {};
  const pk = ['instagram', 'tiktok', 'youtube'].find(x => P[x]?.ages?.length), p = pk && P[pk], top = p && p.ages.reduce((x, y) => y.share > x.share ? y : x);
  return u?.live && { reach: u.live.reach, period: u.live.period, core: top && { age: top.age, share: Math.round(top.share), platform: { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' }[pk] }, countries: (p?.countries || []).slice(0, 4).map(c => `${c.country} ${Math.round(c.share)}%`) };
};
const page = (label, fill) => {
  const box = h('section.sp-x', { role: 'dialog', ariaLabel: label, ariaModal: 'true' }, h('button.sp-close', { ariaLabel: 'Close', onclick: () => closeAllWorkspaces() }, icon('x')), h('p.sp-load', null, 'Loading…'));
  fill(box, msg => { const l = box.querySelector('.sp-load'); if (l) l.textContent = msg; });
  requestAnimationFrame(() => box.querySelector('.sp-close')?.focus());
  return box;
};

export function openArtistDna(entity) {
  openWorkspace({ id: 'artist:' + entity, kind: 'artist', mount: () => page('Artist DNA', (box, fail) => {
    Promise.all([dna('artist/' + encodeURIComponent(entity)), live(entity)]).then(([d, l]) => { if (box.isConnected) box.querySelector('.sp-load')?.replaceWith(artistView(d, box, l)); }, e => fail(`Couldn’t load the artist. ${e.message || ''}`));
  }) });
}

/** a: the song's asset (with id, name, dur, peaks); artist: the board's artist entity, for comparisons and colours. */
export function openSongDna(a, artist, { onOpenEcho } = {}) {
  const session = { ctrl: null, destroy() { try { this.ctrl?.destroy(); } catch {} } };
  let view = null;
  openWorkspace({ id: 'song:' + a.id, kind: 'song', onDispose: () => session.destroy(), captureState: () => view?.getState?.() || null,
    mount: (restoreState) => page('Song DNA', (box) => {
      const show = d => { if (!box.isConnected) return; view = songDnaView({ ...a, artist: d?.name || a.artist }, box, { artistId: artist, artistData: d, session, restoreState, onOpenEcho }); box.querySelector('.sp-load')?.replaceWith(view); };
      (artist ? dna('artist/' + encodeURIComponent(artist)).catch(() => null) : Promise.resolve(null)).then(show);
    }) });
}

export function openAudienceDna(entity) {
  openWorkspace({ id: 'audience:' + entity, kind: 'audience', mount: () => page('Audience DNA', (box, fail) => {
    Promise.all([api('/api/dna/audience/' + encodeURIComponent(entity)), dna('artist/' + encodeURIComponent(entity)).catch(() => null)]).then(([d, a]) => {
      if (!box.isConnected) return; box.querySelector('.sp-load')?.replaceWith(audienceView(d, box, a));
    }, e => fail(`Couldn’t load the audience. ${e.message || ''}`));
  }) });
}

export function openLabelDna() {
  openWorkspace({ id: 'label:', kind: 'label', mount: () => page('Label DNA', (box, fail) => {
    api('/api/dna/label').then(d => { if (box.isConnected) box.querySelector('.sp-load')?.replaceWith(labelView(d, box)); }, e => fail(`Couldn’t load the label. ${e.message || ''}`));
  }) });
}
