// The starting cards a project board opens with: Label, Artist and Audience (the Song is an audio card on the board).
// Small faces on the board; expanded, each opens a sheet with what the knowledge base knows and how it knows it.
import { h, icon, svg, api } from './app.js';
import { openWorkspace, closeAllWorkspaces } from './nav.js';
import { openArtistDna, openAudienceDna, openLabelDna } from './dnaview.js';

const got = new Map();
export const kb = path => { if (!got.has(path)) got.set(path, api('/api/kb/' + path).catch(e => { got.delete(path); throw e; })); return got.get(path); };
export const forget = () => got.clear();
export const roster = () => kb('roster');
const PATH = { artist: i => 'artist/' + encodeURIComponent(i.k), label: () => 'label', audience: i => 'audience/' + encodeURIComponent(i.k) };
export const TYPES = new Set(Object.keys(PATH));
export const SIZE = { artist: [240, 240], label: [240, 240], audience: [240, 240] };

const fmt = n => n == null ? '–' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
const nice = d => d.replace(/[._]/g, ' ').replace(/^./, c => c.toUpperCase());
const PLAT = { spotify: 'Spotify', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
const BASIS = { sourced: 'Sourced', label: 'From the label', inferred: 'Inferred', hypothesis: 'Hypothesis' };
const pill = b => h('span.k-bp.' + b, { title: { sourced: 'Quoted from a public source', inferred: 'Our reading of the sources, not stated in them', hypothesis: 'A guess to check against data', label: 'Stated by the label' }[b] || '' }, BASIS[b] || b);
const head = (tag, name) => h('div.k-dh', null, h('b', null, tag), h('span', null, name));
const fail = (e, what, err) => e.replaceChildren(h('p.s', null, `Couldn’t load the ${what}. ${err?.message || ''}`));

// ---- small cards
export function mini(i, e, open) {
  e.append(h('div.k-dl', null, h('p.s', null, 'Loading…')));
  const box = e.firstChild, more = h('button.k-ex', { ariaLabel: 'Expand', 'data-tip': 'Expand', onclick: ev => { ev.stopPropagation(); open(); } }, icon('open'));
  kb(PATH[i.t](i)).then(d => { e.classList.toggle('k-pic', (i.t === 'artist' || i.t === 'label') && !!d.image); box.replaceChildren(...{ artist: artistMini, label: labelMini, audience: audienceMini }[i.t](d)); box.append(more); }, err => fail(box, i.t, err));
}
const hero = d => d.image ? h('img.k-hero', { src: d.image, alt: '', draggable: false, referrerPolicy: 'no-referrer' }) : h('span.k-hero');
const artistMini = d => [hero(d), h('div.k-nm', null, h('span', null, 'Artist'), h('b', null, d.name))];
const labelMini = d => [hero(d), h('div.k-nm', null, h('span', null, 'Label'), d.logo ? h('img.k-logo', { src: d.logo, alt: d.name, draggable: false, referrerPolicy: 'no-referrer' }) : h('b', null, d.name))];
const segs = l => h('div.k-sg', null, l.map(s => h('span', { title: s.summary || '' }, s.name.split(':')[0])));
// the audience emblem: a rose, one petal per age group, petal area in proportion to its share; the longest is the core fan
function audienceMini(d) {
  const P = d.live?.platforms || {}, k = ['instagram', 'tiktok', 'youtube'].find(x => P[x]?.ages?.length), p = k && P[k];
  if (!p) return [head('Audience', ''), h('p.k-sm', null, d.segments.length ? `${d.segments.length} audience segments from research.` : d.unavailable || 'No live analytics yet.'), segs(d.segments.slice(0, 3))];
  const ages = p.ages.slice().sort((x, y) => parseInt(x.age) - parseInt(y.age)), top = ages.reduce((x, y) => y.share > x.share ? y : x), n = ages.length, C = 100;
  const arc = (r0, r1, a0, a1) => { const q = (r, t) => [C + r * Math.sin(t), C - r * Math.cos(t)], [x0, y0] = q(r1, a0), [x1, y1] = q(r1, a1), [x2, y2] = q(r0, a1), [x3, y3] = q(r0, a0); return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`; };
  const s = svg('svg', { viewBox: '0 0 200 200', class: 'k-rose', role: 'img', 'aria-label': `Age of ${PLAT[k]} followers. Largest group ${top.age}, ${Math.round(top.share)}%.` });
  for (const r of [32, 56, 80]) s.append(svg('circle', { cx: C, cy: C, r, class: 'k-gl' }));
  ages.forEach((g, i) => {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, r = 12 + Math.sqrt(g.share / top.share) * 70, m = (a0 + a1) / 2, R = Math.max(r, 34) + 11, core = g === top;
    const pt = svg('path', { d: arc(9, r, a0 + .05, a1 - .05), class: core ? 'k-pe k-core' : 'k-pe' }); pt.append(svg('title')); pt.firstChild.textContent = `${g.age}: ${Math.round(g.share * 10) / 10}%`; s.append(pt);
    const t = svg('text', { x: C + R * Math.sin(m), y: C - R * Math.cos(m) + 3, class: core ? 'k-al k-core' : 'k-al' }); t.textContent = g.age.replace(/-$/, '+'); s.append(t);
  });
  return [head('Audience', ''), s, h('p.k-cf', null, h('b', null, top.age), ` · ${Math.round(top.share)}% of ${PLAT[k]} followers`)];
}

// ---- expanded sheets
export const close = () => closeAllWorkspaces();
export function expand(i) {
  if (i.t === 'artist') return openArtistDna(i.k);
  if (i.t === 'audience') return openAudienceDna(i.k);
  if (i.t === 'label') return openLabelDna();
  const title = { artist: 'Artist DNA', label: 'Label DNA', audience: 'Audience DNA' }[i.t];
  openWorkspace({
    id: `${i.t}:${i.k || ''}`, kind: i.t,
    mount() {
      const body = h('div.k-xb', null, h('p.s', null, 'Loading…'));
      const card = h('section.k-xp.k-' + i.t, { role: 'dialog', ariaLabel: title, ariaModal: 'true' }, h('button.ico.k-xc', { ariaLabel: 'Close', onclick: close }, icon('x')), body);
      kb(PATH[i.t](i)).then(d => body.isConnected && body.replaceChildren(...{ artist: artistFull, label: labelFull, audience: audienceFull }[i.t](d)), err => body.isConnected && fail(body, i.t, err));
      requestAnimationFrame(() => card.querySelector('.k-xc')?.focus());
      return card;
    },
  });
}
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const factLi = f => h('li', null, h('span', null, f.text), h('span.k-fm', null, pill(f.basis), f.status === 'proposed' ? h('span.s', null, 'unconfirmed') : '', f.period ? h('span.s', null, f.period) : '',
  f.url ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer', title: f.quote ? `“${f.quote}”` : f.source_title || '' }, host(f.url)) : ''));
/** Facts grouped by top-level topic, in a preferred order, each list short with the rest behind a toggle. */
function topics(t, order = []) {
  const groups = {}; for (const [k, l] of Object.entries(t || {})) (groups[k.split('.')[0]] ||= []).push(...l);
  return Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || groups[b].length - groups[a].length).map(k => {
    const l = groups[k].sort((a, b) => (b.basis === 'sourced') - (a.basis === 'sourced')), ul = h('ul', null, l.slice(0, 6).map(factLi));
    const more = l.length > 6 ? h('button.k-more', { onclick: e => { ul.replaceChildren(...l.map(factLi)); e.target.remove(); } }, `Show all ${l.length}`) : '';
    return h('div.k-dm', null, h('h4', null, nice(k)), ul, more);
  });
}
const chips = (t, l) => l.length ? h('div.k-dm', null, h('h4', null, t), h('div.k-ch', null, l.map(x => h('span', null, x.name)))) : '';
const rel = (d, preds, dir) => d.relations.filter(r => preds.includes(r.predicate) && r.dir === dir);
const KEY = 'Each fact says how we know it: Sourced (from the page linked), Inferred (our reading, not stated), Hypothesis (to check). Unconfirmed rules are the team’s reading, not the label’s word.';
function overview(dg) {
  if (!dg) return '';
  const row = (k, l) => { const v = dg[k]; if (!v || (Array.isArray(v) && !v.length)) return ''; return h('div.k-ov', null, h('b', null, l), h('span', null, Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : x.word || x.name || x.title || '').filter(Boolean).join(' · ') : typeof v === 'string' ? v : '')); };
  return h('div.k-dm.k-ovs', null, h('h4', null, 'At a glance'), row('positioning', 'Positioning'), row('stage', 'Stage'), row('genres', 'Genres'), row('moods', 'Moods'), row('themes', 'Themes'), row('visual', 'Visual codes'), row('formats', 'Formats that worked'), row('markets', 'Markets'), row('sensitivities', 'Handle with care'));
}
function artistFull(d) {
  const rules = Object.entries(d.topics).filter(([k]) => /guardrails|creative_boundaries/.test(k)).flatMap(([, l]) => l);
  const rest = Object.fromEntries(Object.entries(d.topics).filter(([k]) => !/guardrails|creative_boundaries/.test(k)));
  return [h('header.k-xh', null, d.image ? h('img.k-ph', { src: d.image, alt: '', referrerPolicy: 'no-referrer' }) : '', h('div', null, head('Artist DNA', ''), h('h2', null, d.name), h('p', null, d.digest?.statement || d.summary || ''))),
    overview(d.digest), rules.length ? h('div.k-dm.k-rules', null, h('h4', null, 'Brand rules'), h('ul', null, rules.map(factLi))) : '',
    h('p.s.k-key', null, KEY),
    ...topics(rest, ['positioning', 'brand_positioning', 'artistic_identity', 'emotions', 'emotional_signature', 'narratives', 'thematic_identity', 'visual', 'visual_identity', 'persona', 'public_persona', 'cultural', 'cultural_identity', 'audience_relationships', 'content_identity', 'playbook', 'sound', 'career_trajectory', 'collaboration_network', 'historical_performance']),
    chips('Songs', rel(d, ['PERFORMED_BY', 'FEATURES'], 'in')), chips('Comparable artists', rel(d, ['SONICALLY_SIMILAR_TO', 'CULTURALLY_SIMILAR_TO', 'COMMERCIALLY_SIMILAR_TO', 'SHARES_AUDIENCE_WITH'], 'out')),
    chips('Collaborators', rel(d, ['COLLABORATED_WITH'], 'out').slice(0, 30)),
    d.questions?.length ? h('div.k-dm', null, h('h4', null, 'Not known yet'), h('ul', null, d.questions.slice(0, 8).map(q => h('li', null, q)))) : ''];
}
function labelFull(d) {
  return [h('header.k-xh', null, h('div', null, head('Label DNA', ''), h('h2', null, d.name), h('p', null, d.summary))),
    h('div.k-ch.k-n', null, h('span', null, `${d.counts.artists} artists`), h('span', null, `${d.counts.songs} songs`), h('span', null, `${d.counts.campaigns} campaigns researched`)),
    h('p.s.k-key', null, KEY), ...topics(d.topics),
    chips('Roster', rel(d, ['SIGNED_TO'], 'in')), chips('Owns', rel(d, ['OWNS'], 'out')), chips('Partners', rel(d, ['PARTNERS_WITH'], 'out')), chips('Resources', rel(d, ['HAS_ACCESS_TO'], 'out'))];
}
const chg = p => p == null ? h('span.k-cg') : h('span.k-cg' + (p > 0 ? '.k-up' : p < 0 ? '.k-dn' : ''), { title: 'Change over four weeks' }, (p > 0 ? '+' : '') + p + '%');
const bars = (t, l, k) => l?.length ? h('div.k-bg', null, h('h5', null, t), l.map(x => h('div.k-rw', null, h('span.k-pl', null, x[k]), h('span.k-br', null, h('i', { style: `width:${Math.min(100, x.share / Math.max(...l.map(y => y.share)) * 100)}%` })), h('b', null, Math.round(x.share * 10) / 10 + '%')))) : '';
function platform(p) {
  if (p.error) return [h('p.s', null, p.error)];
  const f = p.genders?.find(g => /female/i.test(g.gender))?.share, m = p.genders?.find(g => /^male/i.test(g.gender))?.share;
  return [h('div.k-ch.k-n', null, h('span', null, `${fmt(p.followers)} followers`), p.engagementRate != null && h('span', null, `${p.engagementRate}% engagement`), f != null && m != null && h('span', null, `${Math.round(f)}% women · ${Math.round(m)}% men`)),
    h('div.k-gr', null, bars('Age', p.ages, 'age'), bars('Countries', p.countries, 'country'), bars('Cities', p.cities, 'city')),
    p.interests?.length ? h('div.k-bg', null, h('h5', null, 'Interests'), h('div.k-ch', null, p.interests.map(x => h('span', null, x)))) : '',
    p.brands?.length ? h('div.k-bg', null, h('h5', null, 'Brands they follow'), h('div.k-ch', null, p.brands.map(x => h('span', null, x)))) : ''];
}
function audienceFull(d) {
  const L = d.live, out = [h('header.k-xh', null, h('div', null, head('Audience DNA', ''), h('h2', null, d.name), h('p', null, 'Who follows, from live analytics, and the segments research suggests, which are hypotheses to check.')))];
  if (L) {
    const r = L.reach || {};
    out.push(h('div.k-dm', null, h('h4', null, 'Reach now'), h('table.k-rt', null, h('tr', null, h('th', null, ''), h('th', null, 'Now'), h('th', null, 'Four weeks ago'), h('th', null, 'Change')),
      Object.keys(PLAT).filter(k => r[k] && !r[k].error).map(k => h('tr', null, h('td', null, PLAT[k]), h('td', null, fmt(r[k].now)), h('td', null, fmt(r[k].fourWeeksAgo)), h('td', null, chg(r[k].changePct)))))));
    const tabs = Object.keys(L.platforms).filter(k => L.platforms[k]), pane = h('div.k-pp');
    const show = k => { for (const b of bar.children) b.setAttribute('aria-pressed', b.dataset.k === k); pane.replaceChildren(...platform(L.platforms[k])); };
    const bar = h('div.k-tabs', null, tabs.map(k => h('button', { 'data-k': k, onclick: () => show(k) }, PLAT[k])));
    if (tabs.length) { out.push(h('div.k-dm', null, h('h4', null, 'Followers, by platform'), bar, pane)); show(tabs[0]); }
    out.push(h('p.k-src', null, `${d.source} · retrieved ${new Date(L.retrievedAt).toLocaleString()} · ${d.note}`));
  } else out.push(h('p.s', null, d.unavailable || 'No live analytics.'));
  out.push(h('div.k-dm', null, h('h4', null, 'Segments (hypotheses)'), h('ul.k-sl', null, d.segments.map(s => h('li', null, h('b', null, s.name.split(':')[0]), h('p', null, s.summary || ''),
    h('span.k-fm', null, pill('hypothesis'), ...s.facts.filter(f => /platform|geography/.test(f.topic)).slice(0, 2).map(f => h('span.s', null, f.text))))))));
  return out;
}
