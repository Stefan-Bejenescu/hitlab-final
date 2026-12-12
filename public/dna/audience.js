// Audience DNA: who the artist's audience is. Same page as Artist DNA (hero, tabs, tiles), two layers kept apart:
// Segments (qualitative, written by Byte from the knowledge base, each citing its facts) and Statistics (distributions
// exactly as the analytics provider reports them, each with its platform, population, provider and period).
import { h, icon } from '../app.js';

const TYPE = { core: ['Core', 'The audience now'], adjacent: ['Adjacent', 'Close to it, reachable'], potential: ['Potential', 'Worth growing into'] };
const BASIS = { sourced: 'Sourced', label: 'From the label', inferred: 'Inferred', hypothesis: 'Hypothesis' };
const fmt = n => n == null ? '–' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
const pct = v => (Math.round(v * 10) / 10) + '%';
const when = s => { const d = s && new Date(s); return d && !isNaN(d) ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const send = detail => dispatchEvent(new CustomEvent('hitlab:object', { detail }));
const segText = s => [s.summary, ...[['Who', s.demographics], ['What they care about', s.psychographics], ['Online', s.digitalBehaviour], ['Content', s.contentPreferences], ['Why they adopt a song', s.musicAdoptionDrivers?.consumers], ['Why creators use it', s.musicAdoptionDrivers?.creators]].filter(([, l]) => l?.length).map(([t, l]) => `${t}: ${l.join('; ')}`)].join('\n');

/** d: /api/dna/audience/:id, artist: /api/dna/artist/:id (for the picture and colour), or null. */
export function audienceView(d, body, artist) {
  const S = d.statistics, core = d.segments.find(s => s.type === 'core') || d.segments[0];
  const first = S.distributions.find(x => x.dimension === 'age'), top = first && first.values.reduce((a, b) => b.value > a.value ? b : a);
  const market = S.distributions.find(x => x.dimension === 'country' && x.platform === first?.platform);
  const hero = h('header.sp-hero.au-hero', null, artist?.image ? h('img.sp-bg', { src: artist.image.replace('/1000x1000-', '/1500x1500-'), alt: '', referrerPolicy: 'no-referrer' }) : '', h('div.sp-sh'),
    h('div.sp-ht', null,
      h('span.sp-k', null, 'Audience DNA'),
      h('h1', null, d.name),
      h('p.sp-pos', null, h('span.sp-stm', null, d.profile ? `${d.segments.length} audience segments, from the core fans out to the people worth reaching next.` : 'Who follows, from live analytics, and the audiences research points to.')),
      h('dl.sp-kv', null,
        core ? h('div', null, h('dt', null, d.profile ? 'Core audience' : 'Leading hypothesis'), h('dd', null, core.name), h('small', null, d.profile ? `${d.segments.length - 1} more segments` : 'To check against data')) : '',
        top ? h('div', null, h('dt', null, 'Largest age group'), h('dd', null, top.label), h('small', null, `${pct(top.value)} of ${first.population}`)) : '',
        market?.values[0] ? h('div', null, h('dt', null, 'Top market'), h('dd', null, market.values[0].label), h('small', null, `${pct(market.values[0].value)} of ${market.population}`)) : '')));
  const page = h('div.sp-page.au', null, hero);

  const T = { Segments: () => segments(d), Statistics: () => statistics(S) };
  const grid = h('div.sp-grid'), tabs = h('nav.sp-tabs', { role: 'tablist' }, Object.keys(T).map(k => h('button', { role: 'tab', 'aria-selected': false, onclick: () => show(k) }, k)));
  const show = k => { for (const t of tabs.children) t.setAttribute('aria-selected', t.textContent === k); grid.replaceChildren(...T[k]()); };
  page.append(tabs, grid); show('Segments');
  return page;
}

// ---- Segments
function segments(d) {
  const out = [];
  if (!d.profile) out.push(h('section.sp-t.sp-w6.au-cta', null,
    h('div', null, h('b', null, 'These segments are research hypotheses.'), h('p', null, 'Byte can build the full audience profile from the knowledge base and the live figures: who each segment is, what they care about, how they use each platform and what makes them pick up a song, with every claim tied to its source.')),
    h('button.au-go', { onclick: () => send({ act: 'byte', recipe: 'audience', ask: 'Build the audience profile.' }) }, icon('spark'), 'Build the audience profile')));
  else out.push(h('p.au-meta.sp-w6', null, `Written by ${d.profile.by[0].toUpperCase() + d.profile.by.slice(1)} from the knowledge base on ${when(d.profile.madeAt)}. Every segment cites the facts it rests on.`, ' ',
    h('button.au-link', { onclick: () => send({ act: 'byte', recipe: 'audience', ask: 'Rebuild the audience profile.' }) }, 'Rebuild')));
  const groups = d.profile ? ['core', 'adjacent', 'potential'].map(t => [t, d.segments.filter(s => s.type === t)]).filter(([, l]) => l.length) : [[null, d.segments]];
  for (const [t, l] of groups) {
    if (t) out.push(h('h3.au-gh.sp-w6', null, h('span.au-dot.' + t), TYPE[t][0], h('small', null, TYPE[t][1])));
    l.forEach((s, k) => out.push(segTile(s, k)));
  }
  if (d.profile?.gaps?.length) out.push(h('section.sp-t.sp-w6.au-gaps', null, h('header', null, h('h4', null, 'Not known yet')), h('ul', null, d.profile.gaps.map(g => h('li', null, g)))));
  return out;
}
const HUE = { core: [18, 32], adjacent: [262, 292], potential: [168, 196], null: [210, 230] };
function segTile(s, k) {
  const [a, b] = HUE[s.type] || HUE.null, wide = s.type === 'core';
  const tile = h(`section.sp-t.au-seg${wide ? '.sp-w6.au-core' : '.sp-w3'}`, { tabIndex: 0, draggable: true, style: `--h1:${a + k * 7};--h2:${b + k * 7}` },
    h('div.au-face', null,
      s.type ? h('span.au-ty', null, TYPE[s.type][0]) : h('span.au-ty', null, 'Hypothesis'),
      h('h4', null, s.name),
      h('p', null, s.summary)),
    h('div.au-more'));
  const more = tile.lastChild;
  const list = (t, l, ic) => l?.length ? h('div.au-ls', null, h('h5', null, icon(ic), t), h('ul', null, l.map(x => h('li', null, x)))) : '';
  const open = () => {
    const on = tile.classList.toggle('open'); tile.classList.toggle('sp-w6', on || wide); tile.classList.toggle('sp-w3', !on && !wide);
    if (!on) return more.replaceChildren();
    const D = s.musicAdoptionDrivers || {};
    more.replaceChildren(
      h('div.au-cols', null, list('Who they are', s.demographics, 'people'), list('What they care about', s.psychographics, 'bulb'), list('Online', s.digitalBehaviour, 'chart'), list('What they watch', s.contentPreferences, 'play')),
      D.consumers?.length || D.creators?.length ? h('div.au-drv', null, h('h5', null, 'What makes them pick up a song'), h('div.au-cols', null, list('As listeners', D.consumers, 'music'), list('As creators', D.creators, 'video'))) : '',
      s.evidence?.length ? h('details.au-ev', null, h('summary', null, `${s.evidence.length} source fact${s.evidence.length === 1 ? '' : 's'}`), h('ul', null, s.evidence.map(f => h('li', null, h('span', null, f.text), h('em.au-b.' + f.basis, null, BASIS[f.basis] || f.basis))))) : '',
      h('footer.au-act', null,
        h('button', { onclick: e => { e.stopPropagation(); send({ act: 'board', title: s.name, text: segText(s) }); } }, icon('plus'), 'Put on the board'),
        h('button', { onclick: e => { e.stopPropagation(); send({ act: 'byte', ask: `Suggest three content ideas for the "${s.name}" segment: ${s.summary}` }); } }, icon('spark'), 'Ideas for this segment')));
  };
  tile.addEventListener('click', e => { if (!e.target.closest('button,summary,details')) open(); });
  tile.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === tile) open(); });
  tile.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', segText(s)); e.dataTransfer.effectAllowed = 'copy'; });
  tile.addEventListener('dragend', e => { if (e.dataTransfer.dropEffect === 'none' && !tile.closest('.sp-x')?.contains(document.elementFromPoint(e.clientX, e.clientY))) send({ act: 'drop', title: s.name, text: segText(s), x: e.clientX, y: e.clientY }); });
  return tile;
}

// ---- Statistics: one platform at a time, never added together
function statistics(S) {
  if (!S.available) return [h('section.sp-t.sp-w6', null, h('header', null, h('h4', null, 'Live statistics')), h('p.sp-no', null, S.unavailable))];
  const reach = S.metrics.filter(m => m.unit === 'people');
  const out = [h('section.sp-t.sp-w6.au-reach', null, h('header', null, h('h4', null, 'Reach'), h('span.au-src', null, `${reach[0]?.provider} · ${reach[0]?.period}`)),
    h('div.au-rg', null, reach.map(m => h('div.au-rc', null, h('span', null, m.platform), h('b', null, fmt(m.value)), h('small', null, m.population.replace(/^\S+ /, '')),
      m.changePct != null ? h('em.' + (m.changePct > 0 ? 'up' : m.changePct < 0 ? 'dn' : 'eq'), null, (m.changePct > 0 ? '+' : '') + m.changePct + '% in 4 weeks') : ''))),
    h('p.au-note', null, 'Each platform counts its own people. One person can follow on several, so these are never added up.'))];
  const plats = [...new Set(S.distributions.map(x => x.platform))]; if (!plats.length) return out;
  const pane = h('div.au-pane'), seg = h('div.au-sw', { role: 'tablist' }, plats.map(p => h('button', { role: 'tab', onclick: () => pick(p) }, p)));
  const pick = p => { for (const b of seg.children) b.setAttribute('aria-selected', b.textContent === p); pane.replaceChildren(...platformTiles(S, p)); };
  out.push(h('div.au-ph.sp-w6', null, h('h3', null, 'Followers, by platform'), seg), pane); pick(plats[0]);
  out.push(h('p.au-meta.sp-w6', null, S.notice));
  return out;
}
function platformTiles(S, p) {
  const D = k => S.distributions.find(x => x.platform === p && x.dimension === k), eng = S.metrics.find(m => m.platform === p && m.name === 'Engagement rate');
  const prov = x => h('footer.au-pv', null, `${x.population} · ${x.provider} · ${x.period}`);
  const bars = (t, x, n = 8) => x ? h('section.sp-t.sp-w3.au-dist', null, h('header', null, h('h4', null, t)),
    h('ol', null, x.values.slice(0, n).map(v => h('li', null, h('span', null, v.label), h('i', null, h('b', { style: `width:${v.value / Math.max(...x.values.map(y => y.value)) * 100}%` })), h('em', null, pct(v.value))))), prov(x)) : '';
  const age = D('age'), g = D('gender'), I = D('interests'), B = D('brands');
  const ages = age && h('section.sp-t.sp-w3.au-age', null, h('header', null, h('h4', null, 'Age'), eng ? h('span.au-src', null, `${eng.value}% engagement`) : ''),
    h('div.au-cols-v', null, age.values.slice().sort((a, b) => parseInt(a.label) - parseInt(b.label)).map(v => h('div', { title: `${v.label}: ${pct(v.value)}` }, h('em', null, pct(v.value)), h('i', null, h('b', { style: `height:${v.value / Math.max(...age.values.map(y => y.value)) * 100}%` })), h('span', null, v.label)))),
    g ? h('div.au-gen', null, h('div.au-gb', null, g.values.map((v, k) => h('b', { class: 'g' + k, style: `flex:${v.value}` }))), h('div.au-gl', null, g.values.map((v, k) => h('span', { class: 'g' + k }, `${v.label} ${pct(v.value)}`)))) : '', prov(age));
  const chips = (t, x, note) => x ? h('section.sp-t.sp-w3.au-chips', null, h('header', null, h('h4', null, t), h('span.au-src', null, note)), h('div', null, x.values.map(v => h('span', null, v.label))), prov(x)) : '';
  return [ages, bars('Countries', D('country')), bars('Cities', D('city')), h('div.sp-w3.au-stack', null, chips('Interests', I, 'Ranked'), chips('Brands they follow', B, 'Ranked'))].filter(Boolean);
}
