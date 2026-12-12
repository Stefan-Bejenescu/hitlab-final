// Label DNA: the label told as a story in chapters, on the same dark page as the Artist, Song and Audience DNA.
// Each chapter's prose is the knowledge base's own facts, in order, each sentence keeping its basis (our inferences are
// marked) and its source as a numbered note; every chapter has one visual element (the ecosystem, the route a hit takes,
// the figures, the roster, the campaigns).
import { h, icon } from '../app.js';

const send = detail => dispatchEvent(new CustomEvent('hitlab:object', { detail }));
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const firstSentence = t => (t || '').split(/(?<=[.!?])\s+(?=[A-Z])/)[0];

export function labelView(d, body) {
  const T = d.topics || {}, R = d.relations || [], rel = (p, dir) => R.filter(r => r.predicate === p && r.dir === dir);
  const notes = [], noteOf = f => { if (!f.url) return null; let n = notes.findIndex(x => x.url === f.url) + 1; if (!n) { notes.push({ url: f.url, title: f.source_title || host(f.url) }); n = notes.length; } return n; };
  const facts = (...ks) => ks.flatMap(k => T[k] || []);
  const prose = (...ks) => {
    return ks.map(k => T[k] || []).filter(l => l.length).map(l => h('p.lb-p', null, l.flatMap(f => { const n = noteOf(f); return [h('span' + (f.basis === 'inferred' || f.basis === 'hypothesis' ? '.lb-inf' : ''), { title: f.basis === 'inferred' ? 'Our reading of the sources, not stated in them' : f.basis === 'hypothesis' ? 'A guess to check' : '' }, f.text),
      n ? h('a.lb-n', { href: '#lb-src-' + n, onclick: e => { e.preventDefault(); body.querySelector('#lb-src-' + n)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, String(n)) : '', ' ']; })));
  };
  const chText = ks => facts(...ks).map(f => f.text).join(' ');
  const year = (facts('corporate_identity').map(f => f.text.match(/\b(?:in|since)\s((?:19|20)\d\d)\b/)?.[1]).find(Boolean)) || null;
  const partners = rel('PARTNERS_WITH', 'out').map(r => r.name);

  const hero = h('header.sp-hero.lb-hero', null, d.image ? h('img.sp-bg', { src: d.image, alt: '', referrerPolicy: 'no-referrer' }) : '', h('div.sp-sh'),
    h('div.sp-ht', null,
      h('span.sp-k', null, 'Label DNA'),
      d.logo ? h('img.lb-logo', { src: d.logo, alt: d.name, referrerPolicy: 'no-referrer' }) : h('h1', null, d.name),
      h('p.sp-pos', null, h('span.sp-stm', null, firstSentence(d.summary).replace(/\.$/, ''))),
      h('dl.sp-kv', null,
        year ? h('div', null, h('dt', null, 'Founded'), h('dd', null, year), h('small', null, 'Bucharest')) : '',
        h('div', null, h('dt', null, 'Roster on file'), h('dd', null, String(d.roster.length)), h('small', null, 'artists')),
        h('div', null, h('dt', null, 'Campaigns on file'), h('dd', null, String(d.campaigns.length)), h('small', null, 'researched')),
        partners.length ? h('div', null, h('dt', null, 'Partners'), h('dd.lb-sm', null, partners.slice(0, 2).join(' · ')), h('small', null, partners.slice(2).join(' · '))) : '')));

  const C = [
    ['who', 'Who they are', 'An independent that built an ecosystem', () => [...prose('corporate_identity', 'strategic_objectives', 'brand_guidelines'), quote(facts('competitive_advantages', 'corporate_identity', 'distribution_network'))], ['corporate_identity', 'strategic_objectives', 'brand_guidelines']],
    ['machine', 'The machine', 'Everything a release needs, in-house', () => [...prose('creative_resources', 'competitive_advantages', 'owned_media'), ecosystem(rel('HAS_ACCESS_TO', 'out'), rel('OWNS', 'out'))], ['creative_resources', 'competitive_advantages', 'owned_media']],
    ['route', 'How a hit travels', 'Win at home, then export', () => [route(partners), ...prose('release_strategy', 'marketing_strategy', 'distribution_network')], ['release_strategy', 'marketing_strategy', 'distribution_network']],
    ['proof', 'The proof', 'What the playbook has done', () => [figures(facts('track_record', 'market_positioning', 'owned_media', 'marketing_strategy')), ...prose('track_record', 'market_positioning', 'musical_portfolio')], ['track_record', 'market_positioning', 'musical_portfolio']],
    ['roster', 'The roster', 'The artists on file', () => [roster(d.roster)], null],
    ['campaigns', 'Campaigns on file', 'What was tried, and what it taught', () => [campaigns(d.campaigns)], null],
  ];
  const nav = h('nav.sp-tabs.lb-nav', { role: 'tablist' }, C.map(([id, t]) => h('button', { role: 'tab', 'data-k': id, onclick: () => body.querySelector('#lb-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, t)));
  const chapters = C.map(([id, t, kicker, fill, ks], k) => h('section.lb-ch', { id: 'lb-' + id }, h('header.lb-chh', null, h('span.lb-no', null, String(k + 1).padStart(2, '0')), h('div', null, h('h2', null, t), h('p', null, kicker)),
    ks ? h('button.lb-put', { ariaLabel: `Put “${t}” on the board`, 'data-tip': 'Put on the board', onclick: () => send({ act: 'board', title: `${d.name}: ${t}`, text: chText(ks) }) }, icon('plus')) : ''), ...fill()));
  const src = notes.length ? h('section.lb-ch.lb-src', null, h('h3', null, 'Sources'), h('ol', null, notes.map((n, k) => h('li', { id: 'lb-src-' + (k + 1) }, h('a', { href: n.url, target: '_blank', rel: 'noopener noreferrer' }, n.title || host(n.url)), h('span', null, host(n.url))))),
    h('p.lb-key', null, h('span.lb-inf', null, 'Underlined dotted'), ' sentences are our reading of the sources, not stated in them.')) : '';
  const page = h('div.sp-page.lbx', null, hero, nav, h('div.lb-body', null, ...chapters, src));

  // the chapter you are reading is the one lit in the bar
  requestAnimationFrame(() => {
    const sc = body.closest('.sp-x'); if (!sc) return;
    const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) for (const b of nav.children) b.setAttribute('aria-selected', b.dataset.k === e.target.id.slice(3)); }, { root: sc, rootMargin: '-30% 0px -60% 0px' });
    for (const c of chapters) io.observe(c);
  });
  return page;
}

// a sentence someone outside said about the label, set large
function quote(l) {
  const f = l.find(x => x.quote && x.quote.length > 20 && x.quote.length < 220) || l.find(x => /“|"|'[^']{6,}'/.test(x.text) && x.basis === 'sourced');
  if (!f) return '';
  const text = f.quote || (f.text.match(/[“"']([^”"']{6,})[”"']/)?.[1]) || f.text;
  return h('figure.lb-q', null, h('blockquote', null, `“${text.replace(/^[“"']|[”"']$/g, '')}”`), h('figcaption', null, f.quote ? f.text : '', f.url ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, host(f.url)) : ''));
}
const KIND = [[/studio/i, 'mic'], [/video|film/i, 'film'], [/booking|event/i, 'disc'], [/influenc|talent|creator/i, 'people'], [/youtube/i, 'yt'], [/instagram/i, 'ig'], [/\.com|site/i, 'link']];
function ecosystem(access, owns) {
  const l = [...access, ...owns]; if (!l.length) return '';
  const ic = n => (KIND.find(([r]) => r.test(n)) || [, 'note'])[1];
  const people = access.filter(r => !/global|studio|booking|video|influenc|agency/i.test(r.name));
  const units = l.filter(r => !people.includes(r));
  return h('div.lb-eco', null,
    h('div.lb-eco-h', null, h('b', null, 'In-house'), h('span', null, `${units.length} businesses and channels`)),
    h('div.lb-units', null, units.map(r => h('div.lb-unit', null, h('span.lb-ui', null, icon(ic(r.name))), h('b', null, r.name)))),
    people.length ? [h('div.lb-eco-h', null, h('b', null, 'Producers and writers'), h('span', null, 'with credits for international stars')), h('div.lb-ppl', null, people.map(r => h('span', null, r.name)))] : '');
}
function route(partners) {
  const step = (n, t, s, ic) => h('li', null, h('span.lb-rs', null, icon(ic)), h('b', null, t), h('span', null, s), h('em', null, n));
  return h('ol.lb-route', null,
    step('1', 'Make it', 'In-house writers, producers, studios and video', 'mic'),
    step('2', 'Win at home', 'Romanian radio, YouTube and TikTok, seeded by its own creators', 'trend'),
    step('3', 'Push it out', partners.length ? partners.filter(p => !/TV/i.test(p)).join(', ') + ', regional divisions' : 'International partners', 'send'),
    step('4', 'Stay', 'Careers that keep returning, not one-off hits', 'loop'));
}
// a figure from a fact, set large, with the sentence it comes from underneath
function figures(l) {
  const re = /(?:[$€£]\s?)?\d[\d.,]*\s?(?:bn|billion|m\b|M\b|million|k\b|K\b|%)\+?/;
  const seen = new Set(), out = [];
  for (const f of l) { const m = f.text.match(re); if (!m || seen.has(m[0]) || f.basis !== 'sourced') continue; seen.add(m[0]); out.push([m[0].replace(/\s+/g, ''), f.text]); if (out.length === 4) break; }
  return out.length ? h('div.lb-figs', null, out.map(([n, t]) => h('div.lb-fig', null, h('b', null, n), h('span', null, t)))) : '';
}
function roster(l) {
  return h('div.lb-roster', null, l.map(a => h('button.lb-art', { onclick: () => import('../dnaview.js').then(m => m.openArtistDna(a.id)) },
    a.image ? h('img', { src: a.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : h('span.lb-ph', null, a.name[0]),
    h('b', null, a.name), h('span', null, a.genres.join(' · ') || (a.positioning || '').split(/[,.]/)[0]))));
}
function campaigns(l) {
  if (!l.length) return h('p.sp-no', null, 'No campaigns on file yet.');
  const names = [...new Set(l.flatMap(c => c.artists))].sort(), list = h('div.lb-camps');
  const card = c => {
    const el = h('article.lb-camp', { tabIndex: 0 },
      h('header', null, c.year ? h('em', null, c.year) : '', h('span', null, c.artists.join(', ') || 'Label')),
      h('h4', null, c.name.replace(/^[^:]+:\s*/, s => c.artists.some(a => s.includes(a)) ? '' : s)),
      c.objective ? h('p.lb-obj', null, c.objective) : '',
      h('div.lb-cm'));
    const more = el.lastChild;
    el.onclick = () => { const on = el.classList.toggle('open'); more.replaceChildren(...(on ? [c.summary ? h('p', null, c.summary) : '', c.performance ? h('p', null, h('b', null, 'Result. '), c.performance) : '', c.learning ? h('p.lb-learn', null, h('b', null, 'Learned. '), c.learning) : '',
      h('button.lb-cb', { onclick: e => { e.stopPropagation(); send({ act: 'board', title: c.name, text: [c.summary, c.learning && 'Learned: ' + c.learning].filter(Boolean).join('\n') }); } }, icon('plus'), 'Put on the board')] : [])); };
    el.onkeydown = e => { if (e.key === 'Enter' && e.target === el) el.onclick(); };
    return el;
  };
  const show = who => { for (const b of bar.children) b.setAttribute('aria-pressed', b.dataset.a === who); list.replaceChildren(...l.filter(c => !who || c.artists.includes(who)).map(card)); };
  const bar = h('div.lb-filter', null, h('button', { 'data-a': '', onclick: () => show('') }, `All ${l.length}`), names.map(n => h('button', { 'data-a': n, onclick: () => show(n) }, n)));
  show('');
  return [bar, list];
}
