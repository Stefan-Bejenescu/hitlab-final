// One-time import of the old Hitlab research into data/knowledge.db.
//   node scripts/migrate-knowledge.ts [path-to-old-app]
// Reads the old label knowledge base (global-records.db), the social research (social.db) and the per-artist
// research files (identity, playbook, sound, briefs). Every fact keeps its basis, source and quote.
// Live analytics (Soundcharts, Chartmetric) are never imported: their terms forbid storing them.
import { DatabaseSync } from "node:sqlite";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "../server/env.ts";
import { kb, upsertEntity, upsertSource, addFact, addRelation, setDigest, addQuestion, stats, type Basis, type Kind } from "../server/knowledge/db.ts";

const OLD = process.argv[2] || "D:/Hitlab/app";
const KB = join(OLD, "data/kb");
const target = join(DATA, "knowledge.db");
for (const f of [target, target + "-wal", target + "-shm"]) rmSync(f, { force: true });
const d = kb(target);

const basisOf = (b: string): Basis => (b === "sourced" || b === "observed" ? "sourced" : b === "hypothesis" ? "hypothesis" : b === "label" ? "label" : "inferred");
const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const human = (k: string) => k.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** An old observation value (JSON text) as one plain sentence. */
function sentence(dimension: string, raw: string): string {
  let v: any = raw;
  try { v = JSON.parse(raw); } catch { /* plain text */ }
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return `${human(dimension)}: ${v.map((x) => (typeof x === "string" ? x : Object.values(x ?? {}).filter((y) => typeof y === "string").join(" — "))).join(", ")}.`;
  if (v && typeof v === "object") {
    if (typeof v.rule === "string") return v.rule;
    return Object.entries(v).filter(([, x]) => x != null && x !== "" && typeof x !== "object").map(([k, x]) => `${human(k)}: ${x}`).join(". ") + ".";
  }
  return `${human(dimension)}: ${v}`;
}
const RULE_TOPICS = new Set(["creative_boundaries", "guardrails"]), METRIC_TOPICS = new Set(["performance_history", "historical_performance", "performance"]);
const kindOf = (topic: string): Kind => (RULE_TOPICS.has(topic.split(".")[0]) ? "rule" : METRIC_TOPICS.has(topic) ? "metric" : "fact");

d.exec("BEGIN");
// ---- 1. the label knowledge base
const g = new DatabaseSync(join(KB, "global-records.db"), { readOnly: true });
for (const s of g.prepare("SELECT * FROM source").all() as any[])
  d.prepare("INSERT OR IGNORE INTO source(id,kind,title,url,publisher,retrieved_at) VALUES(?,?,?,?,?,?)").run(s.id, s.kind, s.title, s.url, s.publisher, s.retrieved_at);
for (const e of g.prepare("SELECT * FROM entity").all() as any[]) upsertEntity({ id: e.id, type: e.type, name: e.name, summary: e.summary });
for (const x of g.prepare("SELECT * FROM ext_id").all() as any[])
  d.prepare("INSERT OR IGNORE INTO ext_id(entity,provider,value,url) VALUES(?,?,?,?)").run(x.entity, x.provider, x.value, x.url);
const obsToFact = new Map<number, number>();
for (const o of g.prepare("SELECT * FROM observation").all() as any[]) {
  const text = clean(sentence(o.dimension, o.value)); if (text.length < 4) continue;
  const inferredRule = o.dimension === "creative_boundaries" && o.basis !== "sourced";
  const { id } = addFact({
    entity: o.entity, topic: o.dimension, kind: kindOf(o.dimension), text, basis: basisOf(o.basis), source: o.source, quote: o.quote,
    confidence: o.confidence, period: o.period, status: o.basis === "hypothesis" || inferredRule ? "proposed" : "approved", made_by: "import", made_at: o.collected_at,
  });
  obsToFact.set(o.id, id);
}
for (const r of g.prepare("SELECT * FROM relation").all() as any[]) addRelation(r.subject, r.predicate, r.object, basisOf(r.basis), r.source, r.note);
for (const c of g.prepare("SELECT * FROM claim").all() as any[]) {
  const { id } = addFact({ entity: c.entity, topic: c.objective, kind: "insight", text: c.text, basis: "inferred", status: c.status === "approved" ? "approved" : "proposed", made_by: "import", made_at: c.made_at });
  for (const ev of g.prepare("SELECT observation FROM evidence WHERE claim=?").all(c.id) as any[]) {
    const f = obsToFact.get(ev.observation); if (f) d.prepare("INSERT OR IGNORE INTO fact_evidence(fact,supports) VALUES(?,?)").run(id, f);
  }
}
for (const q of g.prepare("SELECT * FROM gap").all() as any[]) addQuestion(q.entity, q.question);

// ---- 2. per-artist research files: each list item becomes a fact, its evidence becomes sourced facts behind it
const SKIP = new Set(["madeAt", "id", "photo", "weight", "current", "scope"]);
const NOISE = /^visual\.(assets|rejected|mosaic|traits\.(images|sources))|\.images$|^persona\.sources$|^persona\.references$/;
function importItem(entity: string, topic: string, item: any) {
  if (item == null) return;
  if (/^persona\.(sources|references)$/.test(topic)) {
    for (const x of Array.isArray(item) ? item : [item]) for (const q of x?.quotes ?? []) {
      const said = typeof q === "string" ? q : q?.text; if (!said) continue;
      addFact({ entity, topic: "persona.quotes", text: `In their own words (${x.kind ?? "source"}, ${x.language ?? ""} ${x.date ?? ""}): "${clean(said)}"`.replace(/\s+\)/, ")"), basis: "sourced", source: upsertSource({ url: x.url, title: x.sourceTitle }), quote: clean(said), period: x.date ?? null, made_by: "import" });
    }
    return;
  }
  if (NOISE.test(topic)) return;
  if (typeof item === "string" || typeof item === "number") { addFact({ entity, topic, kind: kindOf(topic), text: String(item), basis: "inferred", made_by: "import" }); return; }
  if (Array.isArray(item)) {
    if (item.every((x) => typeof x === "string")) { if (item.length) addFact({ entity, topic, kind: kindOf(topic), text: `${human(topic.split(".").at(-1)!)}: ${item.join(", ")}.`, basis: "inferred", made_by: "import" }); }
    else for (const x of item) importItem(entity, topic, x);
    return;
  }
  const head = ["word", "title", "name", "label", "rule", "years"].map((k) => item[k]).filter((x) => typeof x === "string");
  const body = ["text", "meaning", "description", "look", "summary", "why", "tagline", "basis", "status"].map((k) => item[k]).filter((x) => typeof x === "string" && !/^(sourced|inferred|hypothesis|suggested)$/.test(x));
  const lists = Object.entries(item).filter(([k, v]) => !SKIP.has(k) && k !== "evidence" && Array.isArray(v) && v.length && v.every((x) => typeof x === "string")).map(([k, v]) => `${human(k)}: ${(v as string[]).join(", ")}`);
  const nested = Object.entries(item).filter(([k, v]) => !SKIP.has(k) && k !== "evidence" && v && typeof v === "object" && !(Array.isArray(v) && v.every((x) => typeof x === "string")));
  const text = clean([head.join(" · "), body.join(" "), lists.join(". ")].filter(Boolean).join(": "));
  let main: number | undefined;
  if (text.length > 12) {
    const sourced = item.source?.url || item.basis === "sourced";
    main = addFact({ entity, topic, kind: item.kind === "suggested" || topic.startsWith("guardrails") ? "rule" : kindOf(topic), text, basis: sourced ? "sourced" : "inferred",
      source: upsertSource({ url: item.source?.url, title: item.source?.title }), quote: item.quote ?? null, confidence: item.confidence ?? null, period: item.period ?? null,
      status: topic.startsWith("guardrails") ? "proposed" : "approved", made_by: "import" }).id;
  }
  for (const ev of Array.isArray(item.evidence) ? item.evidence : []) {
    if (!ev?.text) continue;
    const f = addFact({ entity, topic, text: ev.text, basis: basisOf(ev.basis ?? "inferred"), source: upsertSource({ url: ev.source?.url, title: ev.source?.title }), quote: ev.quote ?? null, confidence: ev.confidence ?? null, period: ev.period ?? null, made_by: "import" }).id;
    if (main && f !== main) d.prepare("INSERT OR IGNORE INTO fact_evidence(fact,supports) VALUES(?,?)").run(main, f);
  }
  for (const [k, v] of nested) importItem(entity, `${topic}.${k}`, v);
}
const fileEntity = (f: string) => f.replace(/\.json$/, "").replace(/^artist_/, "artist:");
for (const section of ["identity", "playbook", "sound"]) {
  const dir = join(KB, section); if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const entity = fileEntity(f); if (!d.prepare("SELECT 1 FROM entity WHERE id=?").get(entity)) continue;
    const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
    for (const [k, v] of Object.entries(j)) {
      if (SKIP.has(k)) continue;
      if (k === "gaps") { for (const q of (v as any[]) ?? []) if (q?.question) addQuestion(entity, q.question); continue; }
      importItem(entity, `${section === "identity" ? "" : section + "."}${k}`.replace(/^\./, ""), v);
    }
  }
}
// The artist brief is the entity's digest: the reviewed overview shown on the Artist card and put first in every pack.
const briefs = join(KB, "briefs");
if (existsSync(briefs)) for (const f of readdirSync(briefs).filter((x) => x.endsWith(".json"))) {
  const entity = fileEntity(f); if (!d.prepare("SELECT 1 FROM entity WHERE id=?").get(entity)) continue;
  setDigest(entity, JSON.parse(readFileSync(join(briefs, f), "utf8")));
}

// ---- 3. social research: creators, posts and content formats
const s = new DatabaseSync(join(KB, "social.db"), { readOnly: true });
const prov = (j: string) => { try { return (JSON.parse(j) as any[]).find((p) => p.url)?.url ?? null; } catch { return null; } };
for (const a of s.prepare("SELECT * FROM social_accounts").all() as any[]) {
  const id = `creator:${a.platform}:${a.handle.replace(/^@/, "").toLowerCase()}`;
  upsertEntity({ id, type: "creator", name: `${a.display_name || a.handle} (${a.handle}, ${a.platform})`, summary: clean(a.style_summary || a.bio || a.description) || null });
  d.prepare("INSERT OR IGNORE INTO ext_id(entity,provider,value,url) VALUES(?,?,?,?)").run(id, a.platform, a.handle, a.profile_url);
  const src = upsertSource({ url: a.profile_url, title: `${a.handle} on ${a.platform}` });
  if (a.followers) addFact({ entity: id, topic: "reach", kind: "metric", text: `About ${a.followers.toLocaleString("en")} followers on ${a.platform}.`, basis: "sourced", source: src, period: a.updated_at?.slice(0, 10), made_by: "import" });
  if (a.typical_views) addFact({ entity: id, topic: "reach", kind: "metric", text: `Typical views per post: about ${a.typical_views.toLocaleString("en")}.`, basis: "sourced", source: src, period: a.updated_at?.slice(0, 10), made_by: "import" });
  if (clean(a.audience_summary)) addFact({ entity: id, topic: "audience", text: clean(a.audience_summary), basis: "inferred", source: src, made_by: "import" });
  if (clean(a.publishing_cadence)) addFact({ entity: id, topic: "cadence", text: `Posts ${clean(a.publishing_cadence)}.`, basis: "sourced", source: src, made_by: "import" });
  try { const tags = JSON.parse(a.style_tags_json); if (tags?.length) addFact({ entity: id, topic: "style", text: `Style: ${tags.join(", ")}.`, basis: "inferred", source: src, made_by: "import" }); } catch { /* none */ }
}
const accountEntity = new Map((s.prepare("SELECT id, platform, handle FROM social_accounts").all() as any[]).map((a) => [a.id, `creator:${a.platform}:${a.handle.replace(/^@/, "").toLowerCase()}`]));
for (const p of s.prepare("SELECT * FROM social_posts").all() as any[]) {
  const id = `post:${p.id}`, src = upsertSource({ url: p.url, title: clean(p.title).slice(0, 200) });
  upsertEntity({ id, type: "post", name: clean(p.title).slice(0, 160) || p.url, summary: clean(p.observation || p.caption).slice(0, 600) || null });
  d.prepare("INSERT OR IGNORE INTO ext_id(entity,provider,value,url) VALUES(?,?,?,?)").run(id, p.platform, p.platform_post_id ?? p.url, p.url);
  if (clean(p.caption)) addFact({ entity: id, topic: "caption", text: clean(p.caption).slice(0, 700), basis: "sourced", source: src, period: p.published_at?.slice(0, 10), made_by: "import" });
  if (clean(p.observation)) addFact({ entity: id, topic: "observation", text: clean(p.observation), basis: "inferred", source: src, made_by: "import" });
  try { const cs = JSON.parse(p.content_structure_json ?? "null"); if (cs && typeof cs === "object") importItem(id, "structure", cs); } catch { /* none */ }
  const creator = accountEntity.get(p.account_id) ?? (p.author_handle ? `creator:${p.platform}:${p.author_handle.replace(/^@/, "").toLowerCase()}` : null);
  if (creator && d.prepare("SELECT 1 FROM entity WHERE id=?").get(creator)) addRelation(id, "POSTED_BY", creator, "sourced", src);
}
for (const m of s.prepare("SELECT * FROM performance_observations WHERE provider NOT LIKE '%soundcharts%' AND provider NOT LIKE '%chartmetric%'").all() as any[]) {
  const id = `post:${m.entity_id}`; if (!d.prepare("SELECT 1 FROM entity WHERE id=?").get(id)) continue;
  const parts = [["views", m.views], ["likes", m.likes], ["comments", m.comments], ["shares", m.shares]].filter(([, v]) => v != null).map(([k, v]) => `${Number(v).toLocaleString("en")} ${k}`);
  if (parts.length) addFact({ entity: id, topic: "performance", kind: "metric", text: `${parts.join(", ")} when read on ${m.observed_at.slice(0, 10)}.`, basis: "sourced", source: upsertSource({ url: m.source_url, title: m.provider }), period: m.observed_at.slice(0, 10), made_by: "import" });
}
for (const o of s.prepare("SELECT * FROM social_observations").all() as any[]) {
  const id = o.entity_type === "post" ? `post:${o.entity_id}` : o.entity_id; if (!d.prepare("SELECT 1 FROM entity WHERE id=?").get(id)) continue;
  addFact({ entity: id, topic: o.kind, text: clean(o.text).replace(/^\w+ \(\w+\):\s*/, ""), basis: "inferred", made_by: "import", made_at: o.created_at });
}
const J = (x: string, f: any) => { try { return JSON.parse(x) ?? f; } catch { return f; } };
for (const m of s.prepare("SELECT * FROM creative_mechanisms").all() as any[]) {
  const id = `format:${m.id}`;
  upsertEntity({ id, type: "format", name: m.title, summary: clean(m.summary) });
  const basis: Basis = m.evidence_status === "hypothesis" ? "hypothesis" : m.evidence_status === "observed" || m.evidence_status === "proven" ? "sourced" : "inferred";
  const add = (topic: string, text: unknown) => { const t = clean(text); if (t) addFact({ entity: id, topic, text: t, basis, status: basis === "hypothesis" ? "proposed" : "approved", made_by: "import", made_at: m.created_at }); };
  add("family", `Format family: ${human(m.mechanism_family)}.`);
  add("hook", m.opening_hook); add("payoff", m.payoff_mechanism); add("emotion", m.emotional_progression); add("humor", m.humor_mechanism);
  add("rhythm", m.visual_rhythm); add("editing", m.editing_conventions); add("participation", m.participation_mechanism);
  add("friction", `Production friction: ${m.production_friction}. Loopability: ${m.loopability}.`);
  const steps = J(m.structural_progression_json, []); if (steps.length) add("structure", steps.map((x: any) => (typeof x === "string" ? x : Object.values(x).join(" "))).join(" → "));
  for (const [topic, key] of [["fixed", "fixed_elements_json"], ["flexible", "flexible_elements_json"], ["assets", "required_assets_json"], ["culture", "cultural_contexts_json"], ["variations", "variations_json"]] as const) {
    const l = J(m[key], []); if (l.length) add(topic, `${human(topic)}: ${l.map((x: any) => (typeof x === "string" ? x : Object.values(x).join(" "))).join("; ")}.`);
  }
  for (const ex of s.prepare("SELECT * FROM mechanism_examples WHERE mechanism_id=?").all(m.id) as any[]) {
    const post = (s.prepare("SELECT id FROM social_posts WHERE url=? OR id=?").get(ex.example_url, ex.example_id) as any)?.id;
    if (post) addRelation(`post:${post}`, "EXAMPLE_OF", id, ex.evidence_level === "observed" ? "sourced" : "inferred", null, ex.notes);
    else if (ex.example_url) add("examples", `Example: ${clean(ex.title) || ex.example_url} (${ex.example_url}).`);
  }
}
d.exec("COMMIT");
d.exec("INSERT INTO fact_fts(fact_fts) VALUES('optimize'); INSERT INTO entity_fts(entity_fts) VALUES('optimize'); VACUUM;");
console.log(JSON.stringify(stats(), null, 1));
