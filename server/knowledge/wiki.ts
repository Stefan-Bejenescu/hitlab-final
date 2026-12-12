// The semantic wiki: the second half of Hitlab's knowledge, beside the structured base in db.ts.
//
//   structured base (db.ts)   what is so and measurable: facts with sources, metrics, entities, relations, campaigns.
//   wiki (here)               what it means: natural-language articles that synthesise research into understanding —
//                             interpretations, cultural observations, examples, history, hypotheses — linked to each other.
//
// There is no fixed ontology. An article is a slug, a title, a short summary and a body of prose. Articles say what they are
// about with a scope (culture, audience, artist, song, label) and, when they concern something in the structured base, the
// entities they are about; that is how artist-, song- and audience-specific understanding stays apart from reusable culture.
// Links are written in the prose as [[slug]] or [[slug|words]]; a link to an article nobody has written yet is a gap.
// Evidence stays traceable without crowding the prose: {f123} markers in the body (or an explicit list) tie a passage to facts
// in the structured base; readers get clean prose and can ask for the evidence when they need to verify something.
// Every write keeps the previous revision. Inquiries are the research agenda: open questions with the observation that
// prompted them, which research picks up, answers into articles, and from which follow-up inquiries grow.
import { kb, now } from "./db.ts";
import { embed, embeddingsOn } from "./embed.ts";

type Row = Record<string, any>;
const one = (sql: string, ...a: any[]) => kb().prepare(sql).get(...a) as Row | undefined;
const all = (sql: string, ...a: any[]) => kb().prepare(sql).all(...a) as Row[];

export const SCOPES = ["culture", "audience", "artist", "song", "label"] as const;
export type Scope = (typeof SCOPES)[number];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS article(
  slug TEXT PRIMARY KEY, title TEXT NOT NULL, scope TEXT NOT NULL, summary TEXT NOT NULL, body TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1, made_by TEXT, made_at TEXT, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS article_rev(
  slug TEXT NOT NULL, revision INTEGER NOT NULL, title TEXT, summary TEXT, body TEXT, by TEXT, at TEXT, note TEXT,
  PRIMARY KEY(slug, revision));
CREATE TABLE IF NOT EXISTS article_about(slug TEXT NOT NULL, entity TEXT NOT NULL, PRIMARY KEY(slug, entity));
CREATE INDEX IF NOT EXISTS article_about_entity ON article_about(entity);
CREATE TABLE IF NOT EXISTS article_link(src TEXT NOT NULL, dst TEXT NOT NULL, PRIMARY KEY(src, dst));
CREATE INDEX IF NOT EXISTS article_link_dst ON article_link(dst);
CREATE TABLE IF NOT EXISTS article_evidence(slug TEXT NOT NULL, fact INTEGER NOT NULL, PRIMARY KEY(slug, fact));
CREATE TABLE IF NOT EXISTS article_vec(slug TEXT PRIMARY KEY, model TEXT NOT NULL, vec BLOB NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS article_fts USING fts5(slug UNINDEXED, title, summary, body, tokenize = 'unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS inquiry(
  id INTEGER PRIMARY KEY, question TEXT NOT NULL, why TEXT, scope TEXT, about TEXT, status TEXT NOT NULL DEFAULT 'open',
  parent INTEGER, made_by TEXT, made_at TEXT, closed_at TEXT, outcome TEXT, articles TEXT, UNIQUE(question));
`;
let ready = false;
function w() { const d = kb(); if (!ready) { d.exec(SCHEMA); ready = true; } return d; }

export const slugify = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const LINK = /\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g, MARK = /\s?\{f(\d+)\}/g;
export const linksIn = (body: string) => [...new Set([...body.matchAll(LINK)].map((m) => slugify(m[1])))];
const marksIn = (body: string) => [...new Set([...body.matchAll(MARK)].map((m) => Number(m[1])))];
/** The prose as a reader sees it: evidence markers out, links as their words. */
export const clean = (body: string, keepLinks = true) => body.replace(MARK, "").replace(LINK, (_m, s, t) => (keepLinks ? `[[${slugify(s)}${t ? `|${t}` : ""}]]` : t ?? s));

export interface Article { slug: string; title: string; scope: Scope; summary: string; body: string; revision: number; about: string[]; made_by?: string; updated_by?: string; updated_at?: string }

export function article(slug: string): Article | null {
  const a = one("SELECT * FROM article WHERE slug=?", slugify(slug)); if (!a) return null;
  return { ...(a as any), about: all("SELECT entity FROM article_about WHERE slug=?", a.slug).map((r) => r.entity) };
}

export interface Write { slug?: string; title: string; scope: Scope; summary: string; body: string; about?: string[]; evidence?: number[]; note?: string; base_revision?: number }
/** Creates or revises an article. Revising needs the revision the writer read, so nobody overwrites what they have not seen. */
export function writeArticle(x: Write, by: string): { slug: string; revision: number; created: boolean; wanted: string[] } {
  const d = w(), slug = slugify(x.slug || x.title); if (!slug) throw new Error("The article needs a title.");
  if (!SCOPES.includes(x.scope)) throw new Error(`scope must be one of ${SCOPES.join(", ")}.`);
  const about = [...new Set(x.about ?? [])], unknown = about.filter((e) => !one("SELECT 1 FROM entity WHERE id=?", e));
  if (unknown.length) throw new Error(`These entities do not exist: ${unknown.join(", ")}. kb_search finds entity ids; leave about empty for general culture.`);
  const facts = [...new Set([...(x.evidence ?? []), ...marksIn(x.body)])], missing = facts.filter((f) => !one("SELECT 1 FROM fact WHERE id=?", f));
  if (missing.length) throw new Error(`These fact ids do not exist: ${missing.map((f) => "f" + f).join(", ")}. Cite only facts you read.`);
  // Live market data (Soundcharts, Chartmetric) is read, never stored: articles may say what it shows, not quote its figures.
  for (const para of x.body.split(/\n{2,}/)) if (/soundcharts|chartmetric/i.test(para) && /\d[\d.,]*\s?%|\d[\d.,]*\s?(k|m|million|thousand)\b|\b\d{4,}\b(?!\s*(?:–|-)?\s*\d{0,4}\b)/i.test(para.replace(/\b(19|20)\d\d\b/g, "")))
    throw new Error("Live figures from Soundcharts or Chartmetric cannot be stored in the wiki. Describe what they show in words (\"TikTok followers are mostly young Romanians\"), without the numbers, and say it was read live on a date.");
  const had = one("SELECT * FROM article WHERE slug=?", slug), t = now();
  if (had && x.base_revision !== had.revision) throw new Error(`"${had.title}" already exists at revision ${had.revision}${x.base_revision ? ` (you read ${x.base_revision})` : ""}. wiki_read it, then revise it with base_revision ${had.revision}, keeping what still holds.`);
  const revision = had ? had.revision + 1 : 1;
  if (had) d.prepare("UPDATE article SET title=?, scope=?, summary=?, body=?, revision=?, updated_by=?, updated_at=? WHERE slug=?").run(x.title, x.scope, x.summary, x.body, revision, by, t, slug);
  else d.prepare("INSERT INTO article(slug,title,scope,summary,body,revision,made_by,made_at,updated_by,updated_at) VALUES(?,?,?,?,?,1,?,?,?,?)").run(slug, x.title, x.scope, x.summary, x.body, by, t, by, t);
  d.prepare("INSERT INTO article_rev(slug,revision,title,summary,body,by,at,note) VALUES(?,?,?,?,?,?,?,?)").run(slug, revision, x.title, x.summary, x.body, by, t, x.note ?? null);
  d.prepare("DELETE FROM article_about WHERE slug=?").run(slug); for (const e of about) d.prepare("INSERT INTO article_about VALUES(?,?)").run(slug, e);
  const links = linksIn(x.body).filter((l) => l !== slug);
  d.prepare("DELETE FROM article_link WHERE src=?").run(slug); for (const l of links) d.prepare("INSERT OR IGNORE INTO article_link VALUES(?,?)").run(slug, l);
  for (const f of facts) d.prepare("INSERT OR IGNORE INTO article_evidence VALUES(?,?)").run(slug, f);
  d.prepare("DELETE FROM article_fts WHERE slug=?").run(slug);
  d.prepare("INSERT INTO article_fts(slug,title,summary,body) VALUES(?,?,?,?)").run(slug, x.title, x.summary, clean(x.body, false));
  embedArticle(slug).catch(() => {});
  return { slug, revision, created: !had, wanted: links.filter((l) => !one("SELECT 1 FROM article WHERE slug=?", l)) };
}

/** Adds a passage to the end of an article without rewriting it: for a Dot that learned one thing. */
export function appendToArticle(slug: string, passage: string, by: string, note?: string) {
  const a = article(slug); if (!a) throw new Error(`There is no article ${slug}. wiki_search for it, or write it.`);
  return writeArticle({ ...a, body: `${a.body.trim()}\n\n${passage.trim()}`, base_revision: a.revision, note: note ?? "added a passage" }, by);
}

// ---- reading
const ftsQuery = (q: string) => {
  const stop = new Set(["the", "and", "for", "with", "that", "this", "what", "who", "how", "are", "is", "of", "to", "in", "on", "a", "an", "do", "does", "about", "their", "they"]);
  return [...new Set((q.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((x) => !stop.has(x)))].slice(0, 16).map((x) => `"${x}"*`).join(" OR ");
};
export interface Found { slug: string; title: string; scope: string; summary: string; score: number; about: string[] }
/** Articles ranked by full text, merged with vector neighbours when an embedding server is set. */
export async function searchWiki(query: string, o: { scope?: string; about?: string; limit?: number } = {}): Promise<Found[]> {
  w(); const limit = Math.min(30, o.limit ?? 8), q = ftsQuery(query); if (!q) return [];
  const where = ["article_fts MATCH ?"], args: any[] = [q];
  if (o.scope) { where.push("a.scope=?"); args.push(o.scope); }
  if (o.about) { where.push("a.slug IN (SELECT slug FROM article_about WHERE entity=?)"); args.push(o.about); }
  const rows = all(`SELECT a.slug, a.title, a.scope, a.summary, bm25(article_fts, 0, 3.0, 2.0, 1.0) score FROM article_fts JOIN article a ON a.slug=article_fts.slug WHERE ${where.join(" AND ")} ORDER BY score LIMIT ?`, ...args, limit * 2);
  const rank = new Map<string, number>(); rows.forEach((r, i) => rank.set(r.slug, 1 / (60 + i)));
  for (const [i, s] of (await nearest(query, limit * 2)).entries()) {
    const a = one("SELECT slug, title, scope, summary FROM article WHERE slug=?", s); if (!a) continue;
    if ((o.scope && a.scope !== o.scope) || (o.about && !one("SELECT 1 FROM article_about WHERE slug=? AND entity=?", s, o.about))) continue;
    rank.set(s, (rank.get(s) ?? 0) + 1 / (60 + i)); if (!rows.some((r) => r.slug === s)) rows.push(a);
  }
  return rows.map((r) => ({ slug: r.slug, title: r.title, scope: r.scope, summary: r.summary, score: rank.get(r.slug) ?? 0, about: all("SELECT entity FROM article_about WHERE slug=?", r.slug).map((x) => x.entity) }))
    .sort((a, b) => b.score - a.score).slice(0, limit);
}

/** One article with its neighbourhood: what it links to, what links to it, and how much evidence it rests on. */
export function readArticle(slug: string) {
  const a = article(slug); if (!a) return null;
  const out = all("SELECT l.dst slug, a.title, a.summary FROM article_link l LEFT JOIN article a ON a.slug=l.dst WHERE l.src=?", a.slug);
  const back = all("SELECT a.slug, a.title, a.summary FROM article_link l JOIN article a ON a.slug=l.src WHERE l.dst=?", a.slug);
  const ev = one("SELECT count(*) n, count(DISTINCT f.source) s FROM article_evidence x JOIN fact f ON f.id=x.fact WHERE x.slug=?", a.slug)!;
  return { ...a, links: out.filter((l) => l.title), wanted: out.filter((l) => !l.title).map((l) => l.slug), backlinks: back, evidence: { facts: ev.n, sources: ev.s } };
}

/** The facts and sources behind an article (or one passage of it), for verifying a claim. */
export function evidence(slug: string, near?: string) {
  const a = article(slug); if (!a) return null;
  let ids = all("SELECT fact FROM article_evidence WHERE slug=?", a.slug).map((r) => r.fact as number);
  if (near) { const k = a.body.toLowerCase().indexOf(near.toLowerCase()); if (k >= 0) { const para = a.body.slice(a.body.lastIndexOf("\n\n", k) + 1, (a.body.indexOf("\n\n", k) + 1 || a.body.length + 1) - 1); const m = marksIn(para); if (m.length) ids = m; } }
  if (!ids.length) return [];
  return all(`SELECT f.id, f.text, f.basis, f.quote, f.period, s.url, s.title source, e.name entity FROM fact f JOIN entity e ON e.id=f.entity LEFT JOIN source s ON s.id=f.source WHERE f.id IN (${ids.map(() => "?").join(",")})`, ...ids);
}

export const history = (slug: string) => all("SELECT revision, by, at, note FROM article_rev WHERE slug=? ORDER BY revision DESC", slugify(slug));

/** The map of what is understood about a project: the articles about its artist, song and label first, then the culture and
 *  audience articles they lead to, then the rest of the wiki's recent culture. Titles and summaries only, never bodies. */
export function wikiMap(o: { artist?: string; song?: string; limit?: number } = {}) {
  w(); const limit = o.limit ?? 18, seen = new Set<string>(), pick: Row[] = [];
  const add = (rows: Row[], why: string) => { for (const r of rows) { if (seen.has(r.slug) || pick.length >= limit) continue; seen.add(r.slug); pick.push({ ...r, why }); } };
  const about = (e?: string) => (e ? all("SELECT a.slug, a.title, a.scope, a.summary, a.updated_at FROM article a JOIN article_about x ON x.slug=a.slug WHERE x.entity=? ORDER BY a.updated_at DESC", e) : []);
  add(about(o.song), "song"); add(about(o.artist), "artist");
  add(all("SELECT slug, title, scope, summary, updated_at FROM article WHERE scope='label' ORDER BY updated_at DESC LIMIT 3"), "label");
  const near = [...seen];
  if (near.length) add(all(`SELECT DISTINCT a.slug, a.title, a.scope, a.summary, a.updated_at FROM article_link l JOIN article a ON a.slug=l.dst WHERE l.src IN (${near.map(() => "?").join(",")}) ORDER BY a.updated_at DESC`, ...near), "linked");
  add(all("SELECT slug, title, scope, summary, updated_at FROM article WHERE scope IN ('audience','culture') ORDER BY updated_at DESC LIMIT 12"), "culture");
  const total = one("SELECT count(*) n FROM article")!.n as number;
  const wanted = all("SELECT l.dst slug, count(*) n FROM article_link l LEFT JOIN article a ON a.slug=l.dst WHERE a.slug IS NULL GROUP BY l.dst ORDER BY n DESC LIMIT 8").map((r) => r.slug as string);
  return { articles: pick, total, wanted };
}

// ---- inquiries: the research agenda
export function addInquiry(x: { question: string; why?: string; scope?: string; about?: string[]; parent?: number }, by: string) {
  const d = w(), q = x.question.replace(/\s+/g, " ").trim();
  const had = one("SELECT id, status FROM inquiry WHERE question=?", q); if (had) return { id: had.id as number, added: false, status: had.status as string };
  const r = d.prepare("INSERT INTO inquiry(question,why,scope,about,parent,made_by,made_at) VALUES(?,?,?,?,?,?,?)").run(q, x.why ?? null, x.scope ?? null, x.about?.length ? JSON.stringify(x.about) : null, x.parent ?? null, by, now());
  return { id: Number(r.lastInsertRowid), added: true, status: "open" };
}
export function closeInquiry(id: number, x: { status: "done" | "dropped"; outcome: string; articles?: string[] }) {
  const d = w(); if (!one("SELECT 1 FROM inquiry WHERE id=?", id)) throw new Error(`There is no inquiry ${id}.`);
  d.prepare("UPDATE inquiry SET status=?, outcome=?, articles=?, closed_at=? WHERE id=?").run(x.status, x.outcome, x.articles?.length ? JSON.stringify(x.articles.map(slugify)) : null, now(), id);
}
/** Open inquiries, those about this project's entities first. */
export function inquiries(o: { status?: string; about?: string[]; limit?: number } = {}) {
  w(); const rows = all(`SELECT * FROM inquiry WHERE status=? ORDER BY made_at DESC LIMIT 200`, o.status ?? "open").map((r) => ({ ...r, about: r.about ? JSON.parse(r.about) : [], articles: r.articles ? JSON.parse(r.articles) : [] }));
  const mine = (r: any) => (o.about ?? []).some((e) => r.about.includes(e));
  return rows.sort((a, b) => Number(mine(b)) - Number(mine(a))).slice(0, o.limit ?? 20);
}

export function wikiStats() {
  w(); return { articles: one("SELECT count(*) n FROM article")!.n, byScope: Object.fromEntries(all("SELECT scope, count(*) n FROM article GROUP BY scope").map((r) => [r.scope, r.n])), open: one("SELECT count(*) n FROM inquiry WHERE status='open'")!.n };
}
export function listArticles() {
  w(); return all("SELECT slug, title, scope, summary, revision, updated_by, updated_at FROM article ORDER BY updated_at DESC").map((r) => ({ ...r, about: all("SELECT entity FROM article_about WHERE slug=?", r.slug).map((x) => x.entity) }));
}

// ---- optional vectors over articles (title + summary + opening), when an embedding server is set
async function embedArticle(slug: string) {
  if (!embeddingsOn()) return; const a = article(slug); if (!a) return;
  const [v] = await embed([`${a.title}. ${a.summary}\n${clean(a.body, false).slice(0, 1500)}`]);
  w().prepare("INSERT OR REPLACE INTO article_vec(slug, model, vec) VALUES(?,?,?)").run(slug, process.env.EMBED_MODEL || "nomic-embed-text", Buffer.from(v.buffer));
}
async function nearest(query: string, n: number): Promise<string[]> {
  if (!embeddingsOn()) return [];
  const rows = all("SELECT slug, vec FROM article_vec"); if (!rows.length) return [];
  let q: Float32Array; try { [q] = await embed([query]); } catch { return []; }
  return rows.map((r) => { const v = new Float32Array(r.vec.buffer, r.vec.byteOffset, r.vec.byteLength / 4); let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * q[i]; return [s, r.slug] as [number, string]; })
    .filter(([s]) => s > 0.35).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, s]) => s);
}
