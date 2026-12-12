// Reading the knowledge base. Three ways in, all deterministic:
//   pack(entity, purpose)  everything an agent should know about an artist/song/audience for one job, in a token budget.
//                           Label rules always come first and are never cut. Cached until the entity's facts change.
//   search(query, filter)  ranked full-text search over facts and entities (FTS5, BM25), semantic vectors when present.
//   get(id)                one entity with its facts grouped by topic, relations and sources: what a card expands into.
import { kb } from "./db.ts";
import { vectorSearch } from "./embed.ts";

type Row = Record<string, any>;
const one = (sql: string, ...a: any[]) => kb().prepare(sql).get(...a) as Row | undefined;
const all = (sql: string, ...a: any[]) => kb().prepare(sql).all(...a) as Row[];

export type Purpose = "ideation" | "research" | "overview";
/** Topic order per job: the first topics get the budget first. Anything not named comes after, by how much is known. */
const PRIORITY: Record<Purpose, RegExp[]> = {
  ideation: [/^(positioning|brand_positioning)/, /emotion/, /narratives|thematic/, /visual/, /persona/, /cultural/, /audience/, /content_identity|formats/, /playbook/, /sound/, /campaign|learnings/, /historical_performance|track/],
  research: [/historical_performance|performance|track/, /career|trajectory/, /collaboration|network/, /audience/, /campaign/],
  overview: [/positioning/, /artistic_identity|sound/, /career|trajectory/, /audience/, /visual/],
};

const basisTag = (f: Row) => (f.basis === "sourced" ? "" : f.basis === "hypothesis" ? " [hypothesis]" : f.basis === "label" ? " [label]" : " [inferred]");
const statusTag = (f: Row) => (f.status === "proposed" ? " [unconfirmed]" : "");
const line = (f: Row) => `- ${f.text}${basisTag(f)}${statusTag(f)}${f.period ? ` (${f.period})` : ""} {f${f.id}}`;

function digestText(d: any): string {
  if (!d) return "";
  const out: string[] = [];
  const s = (k: string, label = k) => { const v = d[k]; if (!v || (Array.isArray(v) && !v.length)) return; out.push(`${label}: ${Array.isArray(v) ? v.map((x: any) => (typeof x === "string" ? x : x.word ?? x.name ?? x.title ?? x.text ?? (x.left ? `${x.value < 50 ? x.left : x.right} (${x.left}–${x.right} ${x.value}/100)` : JSON.stringify(x)))).join(", ") : typeof v === "string" ? v : JSON.stringify(v)}`); };
  s("statement", "In one line"); s("positioning", "Positioning"); s("stage", "Career stage"); s("genres", "Genres"); s("soundsLike", "Sounds like");
  s("moods", "Moods"); s("themes", "Themes"); s("visual", "Visual codes"); s("cultural", "Cultural codes"); s("persona", "Persona");
  s("sensitivities", "Sensitivities"); s("formats", "Formats that have worked"); s("markets", "Markets"); s("ambition", "Ambition"); s("hits", "Hits");
  return out.join("\n");
}

const packs = new Map<string, { at: number; text: string }>();
const lastChange = (entity: string) => (one("SELECT max(made_at) m FROM fact WHERE entity=?", entity)?.m ?? "") + (one("SELECT made_at FROM digest WHERE entity=?", entity)?.made_at ?? "");

/** Everything to know about one entity for one job, as plain text within roughly `tokens` tokens. */
export function pack(entity: string, purpose: Purpose = "ideation", tokens = 6000): string {
  const e = one("SELECT * FROM entity WHERE id=?", entity); if (!e) return `Nothing is known about ${entity} yet.`;
  const key = `${entity}|${purpose}|${tokens}|${lastChange(entity)}`, hit = packs.get(key); if (hit) return hit.text;
  let budget = tokens * 4; const parts: string[] = [];
  const put = (s: string, force = false) => { if (!force && s.length > budget) return false; parts.push(s); budget -= s.length; return true; };

  put(`# ${e.name} (${e.type})${e.summary ? `\n${e.summary}` : ""}`, true);
  const digest = one("SELECT data FROM digest WHERE entity=?", entity);
  if (digest) put(`## Overview\n${digestText(JSON.parse(digest.data))}`, true);

  // Rules are never cut: what the label wants, what it forbids, what is still unconfirmed.
  const rules = all("SELECT * FROM fact WHERE entity=? AND kind='rule' AND status!='rejected' ORDER BY status='approved' DESC, basis='sourced' DESC", entity);
  if (rules.length) put(`## Brand rules (always respect; [unconfirmed] ones are the team's reading, not the label's word)\n${rules.map(line).join("\n")}`, true);

  // Who and what it is connected to.
  const rel = all(`SELECT r.predicate, e.id, e.name, e.type, e.summary, 'out' dir FROM relation r JOIN entity e ON e.id=r.object WHERE r.subject=?
    UNION ALL SELECT r.predicate, e.id, e.name, e.type, e.summary, 'in' dir FROM relation r JOIN entity e ON e.id=r.subject WHERE r.object=?`, entity, entity);
  const group = (pred: string[], dir: string, label: string, n = 12) => {
    const l = rel.filter((r) => pred.includes(r.predicate) && r.dir === dir).slice(0, n); if (!l.length) return;
    put(`## ${label}\n${l.map((r) => `- ${r.name}${r.summary && r.type === "audience" ? `: ${r.summary}` : ""} {${r.id}}`).join("\n")}`);
  };
  group(["APPEALS_TO"], "out", "Audiences (hypotheses)", 8);
  group(["SIGNED_TO"], "out", "Label");
  group(["PERFORMED_BY", "FEATURES"], "in", "Songs", 20);
  group(["SONICALLY_SIMILAR_TO", "CULTURALLY_SIMILAR_TO", "COMMERCIALLY_SIMILAR_TO", "SHARES_AUDIENCE_WITH"], "out", "Similar artists", 10);
  group(["PROMOTES"], "in", "Past campaigns", 10);
  group(["PERFORMED_BY"], "out", "Performed by");

  // Facts by topic, in this job's priority order. Each topic gets a fair share first, then leftovers fill in.
  const facts = all("SELECT * FROM fact WHERE entity=? AND kind!='rule' AND status!='rejected' ORDER BY kind='insight' DESC, basis='sourced' DESC, coalesce(confidence,0.6) DESC, id", entity);
  const topics = new Map<string, Row[]>(); for (const f of facts) { const t = f.topic.split(".")[0]; (topics.get(t) ?? topics.set(t, []).get(t)!).push(f); }
  const rank = (t: string) => { const i = PRIORITY[purpose].findIndex((r) => r.test(t)); return i < 0 ? 99 : i; };
  const order = [...topics.keys()].sort((a, b) => rank(a) - rank(b) || topics.get(b)!.length - topics.get(a)!.length);
  const share = Math.max(400, Math.floor(budget / Math.max(1, order.length)));
  const left: [string, Row[]][] = [];
  const blocks = new Map<string, string[]>();
  for (const t of order) {
    const l = topics.get(t)!, out: string[] = []; let used = 0, k = 0;
    for (; k < l.length; k++) { const s = line(l[k]); if (used + s.length > share) break; out.push(s); used += s.length; }
    blocks.set(t, out); if (k < l.length) left.push([t, l.slice(k)]);
  }
  for (const t of order) { const b = blocks.get(t)!; if (b.length) put(`## ${t.replace(/_/g, " ")}\n${b.join("\n")}`); }
  for (const [t, l] of left) { const more: string[] = []; for (const f of l) { const s = line(f); if (s.length > budget) break; more.push(s); budget -= s.length; } if (more.length) parts.push(`## ${t.replace(/_/g, " ")} (more)\n${more.join("\n")}`); }

  const qs = all("SELECT text FROM question WHERE entity=? AND status='open' LIMIT 6", entity);
  if (qs.length) put(`## Not known yet\n${qs.map((q) => `- ${q.text}`).join("\n")}`);
  const text = parts.join("\n\n") + "\n\nBasis: plain lines are sourced; [inferred] is a reading of sources; [hypothesis] is a guess to test. {f123} is a fact id for kb_get.";
  packs.set(key, { at: Date.now(), text }); if (packs.size > 60) packs.delete(packs.keys().next().value!);
  return text;
}

/** Turns free text into a safe FTS5 query: every word, OR-ed, prefix-matched. */
function ftsQuery(q: string) {
  const w = q.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const stop = new Set(["the", "and", "for", "with", "that", "this", "what", "who", "how", "are", "is", "of", "to", "in", "on", "a", "an", "do", "does", "about"]);
  return [...new Set(w.filter((x) => !stop.has(x)))].slice(0, 16).map((x) => `"${x}"*`).join(" OR ");
}

export interface Hit { kind: "fact" | "entity"; id: string; entity: string; name: string; type: string; topic?: string; text: string; basis?: string; source?: string | null; score: number }
/** Ranked search. `type` limits to one entity type (artist, song, format, creator, post, campaign …); `entity` to one entity and what links to it. */
export async function search(query: string, o: { type?: string; entity?: string; limit?: number } = {}): Promise<Hit[]> {
  const q = ftsQuery(query), limit = Math.min(40, o.limit ?? 12); if (!q) return [];
  const where: string[] = [], args: any[] = [q];
  if (o.type) { where.push("e.type=?"); args.push(o.type); }
  if (o.entity) { where.push("(f.entity=? OR f.entity IN (SELECT subject FROM relation WHERE object=? UNION SELECT object FROM relation WHERE subject=?))"); args.push(o.entity, o.entity, o.entity); }
  const facts = all(`SELECT f.id, f.entity, f.topic, f.text, f.basis, s.url source, e.name, e.type, bm25(fact_fts, 1.0, 0.4, 0.6) score
    FROM fact_fts JOIN fact f ON f.id=fact_fts.rowid JOIN entity e ON e.id=f.entity LEFT JOIN source s ON s.id=f.source
    WHERE fact_fts MATCH ? AND f.status!='rejected' ${where.length ? "AND " + where.join(" AND ") : ""} ORDER BY score LIMIT ?`, ...args, limit * 2);
  const ents = o.entity ? [] : all(`SELECT e.id, e.name, e.type, e.summary, bm25(entity_fts, 2.0, 1.0, 0.5) score FROM entity_fts JOIN entity e ON e.rowid=entity_fts.rowid
    WHERE entity_fts MATCH ? ${o.type ? "AND e.type=?" : ""} ORDER BY score LIMIT ?`, ...(o.type ? [q, o.type] : [q]), limit);
  const hits: Hit[] = [
    ...ents.map((e) => ({ kind: "entity" as const, id: e.id, entity: e.id, name: e.name, type: e.type, text: e.summary ?? "", score: e.score - 2 })),
    ...facts.map((f) => ({ kind: "fact" as const, id: `f${f.id}`, entity: f.entity, name: f.name, type: f.type, topic: f.topic, text: f.text, basis: f.basis, source: f.source, score: f.score })),
  ];
  // Semantic neighbours, when vectors exist, are merged in by reciprocal rank.
  const sem = await vectorSearch(query, limit, o);
  if (sem.length) {
    const rr = new Map<string, number>(); hits.sort((a, b) => a.score - b.score).forEach((h, i) => rr.set(h.id, 1 / (60 + i)));
    for (const [i, s] of sem.entries()) { rr.set(s.id, (rr.get(s.id) ?? 0) + 1 / (60 + i)); if (!hits.some((h) => h.id === s.id)) hits.push(s); }
    for (const h of hits) h.score = -(rr.get(h.id) ?? 0);
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit);
}

/** One entity, or one fact with what supports it. */
export function get(id: string) {
  if (/^f\d+$/.test(id)) {
    const f = one("SELECT f.*, s.url, s.title source_title, e.name FROM fact f LEFT JOIN source s ON s.id=f.source JOIN entity e ON e.id=f.entity WHERE f.id=?", Number(id.slice(1)));
    if (!f) return null;
    const support = all("SELECT f.id, f.text, f.basis, s.url FROM fact_evidence x JOIN fact f ON f.id=x.supports LEFT JOIN source s ON s.id=f.source WHERE x.fact=?", f.id);
    return { fact: f, supportedBy: support };
  }
  const e = one("SELECT * FROM entity WHERE id=?", id); if (!e) return null;
  const facts = all("SELECT f.id, f.topic, f.kind, f.text, f.basis, f.status, f.quote, f.period, f.confidence, s.url, s.title source_title FROM fact f LEFT JOIN source s ON s.id=f.source WHERE f.entity=? AND f.status!='rejected' ORDER BY f.topic, f.basis='sourced' DESC, f.id", id);
  const topics: Record<string, Row[]> = {}; for (const f of facts) (topics[f.topic] ||= []).push(f);
  const relations = all(`SELECT r.predicate, 'out' dir, e.id, e.name, e.type FROM relation r JOIN entity e ON e.id=r.object WHERE r.subject=?
    UNION ALL SELECT r.predicate, 'in' dir, e.id, e.name, e.type FROM relation r JOIN entity e ON e.id=r.subject WHERE r.object=?`, id, id);
  const digest = one("SELECT data FROM digest WHERE entity=?", id);
  return { ...e, aliases: e.aliases ? JSON.parse(e.aliases) : [], digest: digest ? JSON.parse(digest.data) : null, topics, relations, ids: all("SELECT provider, value, url FROM ext_id WHERE entity=?", id), questions: all("SELECT text FROM question WHERE entity=? AND status='open'", id).map((q) => q.text) };
}

/** Finds the entity a name points to, preferring a type. */
export function resolve(name: string, type?: string): Row | undefined {
  const exact = one(`SELECT * FROM entity WHERE lower(name)=lower(?) ${type ? "AND type=?" : ""} LIMIT 1`, ...(type ? [name, type] : [name]));
  if (exact) return exact;
  const q = ftsQuery(name); if (!q) return undefined;
  return one(`SELECT e.* FROM entity_fts JOIN entity e ON e.rowid=entity_fts.rowid WHERE entity_fts MATCH ? ${type ? "AND e.type=?" : ""} ORDER BY bm25(entity_fts, 3.0, 1.0, 0.2) LIMIT 1`, ...(type ? [q, type] : [q]));
}
