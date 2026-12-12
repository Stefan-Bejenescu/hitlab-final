// The wiki: what the team understands, as articles to read. A light, editorial page in the workspace layer: the articles
// on the left (this project's first, then audiences, culture and the label's lessons), one article to read on the right,
// with its connections and, folded away, the evidence it rests on. The research agenda lives here too: the open questions,
// what prompted each, and a way to hand one to Byte.
import { h, icon, api } from './app.js';
import { openWorkspace, closeAllWorkspaces } from './nav.js';
import { subscribe, avatar, DOTS } from './dots.js';

const SCOPE = { culture: 'Culture', audience: 'Audiences', artist: 'Artist', song: 'Song', label: 'Label lessons' };
const ago = t => { if (!t) return ''; const d = (Date.now() - Date.parse(t)) / 864e5; return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 30 ? `${Math.floor(d)} days ago` : new Date(t).toLocaleDateString(); };
const ask = (text, recipe) => dispatchEvent(new CustomEvent('hitlab:object', { detail: { act: 'byte', ask: text || 'Go ahead.', recipe, keep: !!text } }));

// ---- prose: paragraphs, ## headings, - lists, **bold**, *italics*, [[links]]. Built as nodes, never as HTML.
function inline(s, go, known) {
  const out = [], re = /\[\[([a-z0-9-]+)(?:\|([^\]]+))?\]\]|\*\*([^*]+)\*\*|\*([^*]+)\*/g; let k = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > k) out.push(s.slice(k, m.index));
    if (m[1]) { const slug = m[1], words = m[2] || slug.replace(/-/g, ' '); out.push(known.has(slug) ? h('a.wk-ln', { href: '#', onclick: e => { e.preventDefault(); go(slug); } }, words) : h('span.wk-gap', { title: 'Not written yet' }, words)); }
    else if (m[3]) out.push(h('strong', null, m[3]));
    else out.push(h('em', null, m[4]));
    k = re.lastIndex;
  }
  if (k < s.length) out.push(s.slice(k));
  return out;
}
function prose(body, go, known) {
  const box = h('div.wk-prose');
  for (const part of body.replace(/\r/g, '').split(/\n{2,}/)) {
    const t = part.trim(); if (!t) continue;
    const hd = /^(#{2,4})\s+(.*)$/.exec(t);
    if (hd && !t.includes('\n')) { box.append(h(hd[1].length === 2 ? 'h2' : 'h3', null, ...inline(hd[2], go, known))); continue; }
    const lines = t.split('\n');
    if (lines.every(l => /^\s*[-*]\s+/.test(l))) { box.append(h('ul', null, ...lines.map(l => h('li', null, ...inline(l.replace(/^\s*[-*]\s+/, ''), go, known))))); continue; }
    if (/^>\s?/.test(t)) { box.append(h('blockquote', null, ...inline(t.replace(/^>\s?/gm, ''), go, known))); continue; }
    box.append(h('p', null, ...inline(lines.join(' '), go, known)));
  }
  return box;
}

/** ctx: { about: entity ids of this project (artist, song), slug: an article to open first, agenda: open the agenda } */
export function openWiki(ctx = {}) {
  let data = null, current = ctx.agenda ? null : ctx.slug || null, view = ctx.agenda ? 'agenda' : 'articles', filter = '';
  let about = new Set(ctx.about || []);
  const list = h('nav.wk-list'), main = h('div.wk-main'), count = h('p.wk-count');
  const search = h('input.wk-q', { type: 'search', placeholder: 'Search what we understand', oninput: e => { filter = e.target.value.trim().toLowerCase(); paintList(); } });
  const tabs = h('div.wk-tabs', null,
    h('button', { 'data-v': 'articles', onclick: () => { view = 'articles'; paint(); } }, 'Articles'),
    h('button', { 'data-v': 'agenda', onclick: () => { view = 'agenda'; current = null; paint(); } }, 'Research agenda'));
  const box = h('section.wk', { role: 'dialog', ariaLabel: 'Wiki', ariaModal: 'true' },
    h('button.wk-x', { ariaLabel: 'Close', onclick: () => closeAllWorkspaces() }, icon('x')),
    h('aside.wk-side', null, h('h1', null, 'What we understand'), count, search, tabs, list), main);

  const known = () => new Set((data?.articles || []).map(a => a.slug));
  const go = slug => { current = slug; view = 'articles'; paint(); main.scrollTop = 0; };

  function group(a) {
    if (a.about?.some(e => about.has(e))) return 'This project';
    return SCOPE[a.scope] || 'Other';
  }
  function paintList() {
    list.replaceChildren();
    const arts = (data?.articles || []).filter(a => !filter || (a.title + ' ' + a.summary).toLowerCase().includes(filter));
    if (!arts.length) { list.append(h('p.wk-none', null, data?.articles?.length ? 'Nothing matches.' : 'No articles yet.')); return; }
    const order = ['This project', 'Audiences', 'Culture', 'Artist', 'Song', 'Label lessons', 'Other'], groups = new Map();
    for (const a of arts) { const g = group(a); (groups.get(g) || groups.set(g, []).get(g)).push(a); }
    for (const g of order) {
      const l = groups.get(g); if (!l) continue;
      list.append(h('h2', null, g), ...l.map(a => h('button.wk-it' + (a.slug === current && view === 'articles' ? '.on' : ''), { onclick: () => go(a.slug) }, h('b', null, a.title), h('span', null, a.summary))));
    }
  }
  function paint() {
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
    const s = data?.stats; count.textContent = s ? `${s.articles} article${s.articles === 1 ? '' : 's'} · ${s.open} open question${s.open === 1 ? '' : 's'}` : '';
    paintList();
    if (view === 'agenda') return paintAgenda();
    if (!current) current = (data?.articles || []).find(a => a.about?.some(e => about.has(e)))?.slug || data?.articles?.[0]?.slug || null;
    if (!current) return paintEmpty();
    main.replaceChildren(h('p.wk-load', null, 'Opening…'));
    const slug = current;
    api('/api/wiki/a/' + slug).then(a => { if (slug === current && view === 'articles') paintArticle(a); }, () => { main.replaceChildren(h('p.wk-load', null, 'This article is gone.')); });
  }
  function paintEmpty() {
    main.replaceChildren(h('div.wk-empty', null,
      h('h2', null, 'Nothing written yet'),
      h('p', null, 'Byte writes the wiki as it researches: the audiences and their culture, the communities they live in and how they make content, what the artist means to them, how the song feels. It starts from what is already known and measured, then follows what it finds.'),
      h('button.wk-go', { onclick: () => { closeAllWorkspaces(); ask('', 'deepen'); } }, avatar('byte', { size: 22 }), 'Start research')));
  }
  function by(id) { const d = DOTS[id]; return d ? d.name : id === 'person' ? 'the team' : id || 'someone'; }
  function paintArticle(a) {
    const k = known(), ev = a.evidence || {};
    const sources = h('details.wk-ev', null, h('summary', null, ev.facts ? `Evidence: ${ev.facts} fact${ev.facts === 1 ? '' : 's'} from ${ev.sources} source${ev.sources === 1 ? '' : 's'}` : 'No filed evidence: this is interpretation'),
      ...(ev.items || []).map(f => h('div.wk-f', null, h('p', null, f.text, f.basis !== 'sourced' ? h('em', null, ` (${f.basis})`) : ''), f.quote ? h('q', null, f.quote) : '', f.url ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, f.source || new URL(f.url).hostname) : '')));
    const conn = [...(a.links || []).map(l => ['to', l]), ...(a.backlinks || []).filter(b => !(a.links || []).some(l => l.slug === b.slug)).map(l => ['from', l])];
    main.replaceChildren(h('article.wk-a', null,
      h('p.wk-kick', null, SCOPE[a.scope] || a.scope, a.about?.length ? ` · ${a.about.map(e => e.split(':').pop().replace(/[-/]/g, ' ')).join(', ')}` : ''),
      h('h1', null, a.title),
      h('p.wk-sum', null, a.summary),
      prose(a.body, go, k),
      a.wanted?.length ? h('p.wk-want', null, 'Not written yet: ', ...a.wanted.flatMap((w, i) => [i ? ', ' : '', h('span.wk-gap', null, w.replace(/-/g, ' '))])) : '',
      conn.length ? h('section.wk-conn', null, h('h2', null, 'Connected'), ...conn.map(([dir, l]) => h('a.wk-c', { href: '#', onclick: e => { e.preventDefault(); go(l.slug); } }, h('b', null, l.title), h('span', null, l.summary)))) : '',
      h('footer.wk-ft', null, sources,
        h('p.wk-meta', null, `Revision ${a.revision}, by ${by(a.updated_by)}, ${ago(a.updated_at)}`, a.history?.length > 1 ? ` · first written by ${by(a.made_by)}` : ''),
        h('button.wk-ask', { onclick: () => { closeAllWorkspaces(); ask(`Research further for the wiki article "${a.title}" ([[${a.slug}]]): deepen it, challenge it and connect it.`, 'research'); } }, avatar('byte', { size: 20 }), 'Research this further'))));
  }
  function paintAgenda() {
    const open = data?.agenda || [], done = data?.closed || [], wanted = data?.wanted || [];
    main.replaceChildren(h('div.wk-ag', null,
      h('p.wk-kick', null, 'Research agenda'),
      h('h1', null, 'What we want to understand next'),
      h('p.wk-sum', null, 'Questions the Dots raised while researching and creating, with what made them ask. Byte works through them when it deepens understanding.'),
      h('button.wk-go', { onclick: () => { closeAllWorkspaces(); ask('', 'deepen'); } }, avatar('byte', { size: 22 }), 'Deepen understanding'),
      open.length ? h('ol.wk-qs', null, ...open.map(q => h('li', null, h('p.wk-qq', null, q.question), q.why ? h('p.wk-qw', null, q.why) : '',
        h('div.wk-qf', null, h('span', null, `${by(q.made_by)} · ${ago(q.made_at)}`), h('button.wk-qa', { onclick: () => { closeAllWorkspaces(); ask(`${q.question}\n(This is open research question #${q.id}: close it when answered.)`, 'research'); } }, 'Research this'))))) : h('p.wk-none', null, 'No open questions.'),
      wanted.length ? h('section.wk-wanted', null, h('h2', null, 'Linked but not written'), h('p', null, wanted.map(w => w.replace(/-/g, ' ')).join(' · '))) : '',
      done.length ? h('section.wk-done', null, h('h2', null, 'Recently answered'), ...done.map(q => h('div.wk-d', null, h('p.wk-qq', null, q.question), h('p.wk-qw', null, q.outcome || ''), q.articles?.length ? h('p.wk-qf', null, ...q.articles.flatMap((s, i) => [i ? ' · ' : '', h('a.wk-ln', { href: '#', onclick: e => { e.preventDefault(); go(s); } }, s.replace(/-/g, ' '))])) : ''))) : ''));
  }
  const load = () => api('/api/wiki' + (ctx.board ? '?board=' + encodeURIComponent(ctx.board) : '')).then(d => { data = d; if (d.about) about = new Set(d.about); paint(); });
  let un = null;
  openWorkspace({ id: 'wiki', kind: 'wiki', onDispose: () => un?.(), mount: () => {
    main.append(h('p.wk-load', null, 'Loading…'));
    load().catch(e => main.replaceChildren(h('p.wk-load', null, `Couldn’t load the wiki. ${e.message || ''}`)));
    un = subscribe(e => { if (e.type === 'wiki.changed') load(); });
    requestAnimationFrame(() => search.focus());
    return box;
  } });
}
