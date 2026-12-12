// The knowledge base: one SQLite file. Research is written once, as plain-language facts with their source and basis,
// and read back by agents through retrieve.ts (pack, search, get). Full-text search is built in (FTS5); vectors are optional.
//
//   entity     artists, songs, the label, audiences, campaigns, creators, formats, posts …
//   fact       one sentence of knowledge about an entity, with topic, basis, source, quote and review status
//   relation   typed edges between entities (SIGNED_TO, PERFORMED_BY, APPEALS_TO …)
//   source     where facts came from (URL, title, publisher, when it was read)
//   digest     a reviewed summary of an entity (the artist brief), regenerated when its facts change
//   question   an open gap research could close
//   embedding  optional vectors for facts, for semantic search
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { DATA } from "../env.ts";

export type Basis = "sourced" | "inferred" | "hypothesis" | "label";
export type Status = "approved" | "proposed" | "rejected";
/** fact: a thing that is so. rule: what the label wants or forbids. insight: a pattern read from several facts. */
export type Kind = "fact" | "rule" | "insight" | "metric";

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS entity(
  id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, summary TEXT, aliases TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS entity_type ON entity(type);
CREATE TABLE IF NOT EXISTS ext_id(
  entity TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE, provider TEXT NOT NULL, value TEXT NOT NULL, url TEXT,
  PRIMARY KEY(entity, provider, value));
CREATE TABLE IF NOT EXISTS source(
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, url TEXT, publisher TEXT, retrieved_at TEXT);
CREATE TABLE IF NOT EXISTS fact(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
  topic TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'fact', text TEXT NOT NULL,
  basis TEXT NOT NULL, source TEXT REFERENCES source(id), quote TEXT, confidence REAL, period TEXT,
  status TEXT NOT NULL DEFAULT 'approved', made_by TEXT, made_at TEXT,
  UNIQUE(entity, topic, text));
CREATE INDEX IF NOT EXISTS fact_entity ON fact(entity, topic);
CREATE TABLE IF NOT EXISTS fact_evidence(
  fact INTEGER NOT NULL REFERENCES fact(id) ON DELETE CASCADE, supports INTEGER NOT NULL REFERENCES fact(id) ON DELETE CASCADE,
  PRIMARY KEY(fact, supports));
CREATE TABLE IF NOT EXISTS relation(
  id INTEGER PRIMARY KEY, subject TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE, predicate TEXT NOT NULL,
  object TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE, basis TEXT NOT NULL, source TEXT REFERENCES source(id), note TEXT,
  UNIQUE(subject, predicate, object));
CREATE INDEX IF NOT EXISTS relation_object ON relation(object, predicate);
CREATE TABLE IF NOT EXISTS digest(
  entity TEXT PRIMARY KEY REFERENCES entity(id) ON DELETE CASCADE, data TEXT NOT NULL, made_at TEXT);
CREATE TABLE IF NOT EXISTS question(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE, text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', made_at TEXT, UNIQUE(entity, text));
CREATE TABLE IF NOT EXISTS research_run(
  id INTEGER PRIMARY KEY, entity TEXT, question TEXT NOT NULL, queries TEXT, pages INTEGER, added INTEGER, ran_at TEXT);
CREATE TABLE IF NOT EXISTS embedding(
  fact INTEGER PRIMARY KEY REFERENCES fact(id) ON DELETE CASCADE, model TEXT NOT NULL, vec BLOB NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS fact_fts USING fts5(text, topic, entity_name, tokenize = 'unicode61 remove_diacritics 2');
CREATE VIRTUAL TABLE IF NOT EXISTS entity_fts USING fts5(name, aliases, summary, tokenize = 'unicode61 remove_diacritics 2');
`;

let db: DatabaseSync | undefined;
export function kb(file = join(DATA, "knowledge.db")) {
  if (db) return db;
  db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}
export const now = () => new Date().toISOString();

// ---- writes. Every write keeps the search index in step.
export function upsertEntity(e: { id: string; type: string; name: string; summary?: string | null; aliases?: string[] }) {
  const d = kb();
  d.prepare(`INSERT INTO entity(id,type,name,summary,aliases,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, type=excluded.type, summary=COALESCE(excluded.summary, entity.summary),
    aliases=COALESCE(excluded.aliases, entity.aliases), updated_at=excluded.updated_at`)
    .run(e.id, e.type, e.name, e.summary ?? null, e.aliases?.length ? JSON.stringify(e.aliases) : null, now());
  const row = d.prepare("SELECT rowid, name, aliases, summary FROM entity WHERE id=?").get(e.id) as any;
  d.prepare("DELETE FROM entity_fts WHERE rowid=?").run(row.rowid);
  d.prepare("INSERT INTO entity_fts(rowid,name,aliases,summary) VALUES(?,?,?,?)").run(row.rowid, row.name, row.aliases ?? "", row.summary ?? "");
}

export function upsertSource(s: { url?: string | null; title?: string | null; kind?: string; publisher?: string | null; retrieved_at?: string | null }) {
  if (!s.url && !s.title) return null;
  const id = s.url ? "url:" + s.url : "doc:" + s.title;
  kb().prepare(`INSERT INTO source(id,kind,title,url,publisher,retrieved_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=COALESCE(source.title, excluded.title)`)
    .run(id, s.kind ?? (s.url ? "web" : "document"), s.title ?? null, s.url ?? null, s.publisher ?? null, s.retrieved_at ?? now());
  return id;
}

export interface NewFact {
  entity: string; topic: string; text: string; kind?: Kind; basis: Basis; source?: string | null; quote?: string | null;
  confidence?: number | null; period?: string | null; status?: Status; made_by?: string; made_at?: string;
}
/** Adds a fact; returns its id, or the id of the identical fact already there. */
export function addFact(f: NewFact): { id: number; added: boolean } {
  const d = kb(), text = f.text.replace(/\s+/g, " ").trim();
  const had = d.prepare("SELECT id FROM fact WHERE entity=? AND topic=? AND text=?").get(f.entity, f.topic, text) as any;
  if (had) return { id: had.id, added: false };
  const r = d.prepare(`INSERT INTO fact(entity,topic,kind,text,basis,source,quote,confidence,period,status,made_by,made_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(f.entity, f.topic, f.kind ?? "fact", text, f.basis, f.source ?? null, f.quote ?? null, f.confidence ?? null, f.period ?? null, f.status ?? "approved", f.made_by ?? null, f.made_at ?? now());
  const id = Number(r.lastInsertRowid), name = (d.prepare("SELECT name FROM entity WHERE id=?").get(f.entity) as any)?.name ?? "";
  d.prepare("INSERT INTO fact_fts(rowid,text,topic,entity_name) VALUES(?,?,?,?)").run(id, text, f.topic.replace(/[._]/g, " "), name);
  return { id, added: true };
}
export function setFactStatus(id: number, status: Status) { kb().prepare("UPDATE fact SET status=? WHERE id=?").run(status, id); }

export function addRelation(subject: string, predicate: string, object: string, basis: Basis, source?: string | null, note?: string | null) {
  kb().prepare("INSERT OR IGNORE INTO relation(subject,predicate,object,basis,source,note) VALUES(?,?,?,?,?,?)").run(subject, predicate, object, basis, source ?? null, note ?? null);
}
export function setDigest(entity: string, data: unknown) {
  kb().prepare("INSERT INTO digest(entity,data,made_at) VALUES(?,?,?) ON CONFLICT(entity) DO UPDATE SET data=excluded.data, made_at=excluded.made_at").run(entity, JSON.stringify(data), now());
}
export function addQuestion(entity: string, text: string) { kb().prepare("INSERT OR IGNORE INTO question(entity,text,made_at) VALUES(?,?,?)").run(entity, text, now()); }

export function stats() {
  const d = kb(), count = (t: string) => (d.prepare(`SELECT count(*) n FROM ${t}`).get() as any).n as number;
  return {
    entities: Object.fromEntries((d.prepare("SELECT type, count(*) n FROM entity GROUP BY type").all() as any[]).map((r) => [r.type, r.n])),
    facts: Object.fromEntries((d.prepare("SELECT kind, count(*) n FROM fact GROUP BY kind").all() as any[]).map((r) => [r.kind, r.n])),
    relations: count("relation"), sources: count("source"), questions: count("question"), embeddings: count("embedding"),
  };
}
