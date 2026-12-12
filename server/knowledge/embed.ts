// Optional semantic layer. Full-text search works alone; vectors only add recall for paraphrases.
// Switch it on with an embedding server that speaks the Ollama API (EMBED_URL, e.g. http://127.0.0.1:11434, and EMBED_MODEL),
// then fill the vectors once: node scripts/embed-facts.ts. New facts are embedded as research adds them.
import { env } from "../env.ts";
import { kb } from "./db.ts";
import type { Hit } from "./retrieve.ts";

const URL_ = env("EMBED_URL"), MODEL = env("EMBED_MODEL") || "nomic-embed-text";
export const embeddingsOn = () => !!URL_;

export async function embed(texts: string[]): Promise<Float32Array[]> {
  if (!URL_) throw new Error("No embedding server is set (EMBED_URL).");
  const r = await fetch(`${URL_.replace(/\/$/, "")}/api/embed`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, input: texts }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`Embedding server answered ${r.status}.`);
  const j: any = await r.json();
  return (j.embeddings as number[][]).map((v) => { const a = Float32Array.from(v); let n = 0; for (const x of a) n += x * x; n = Math.sqrt(n) || 1; for (let i = 0; i < a.length; i++) a[i] /= n; return a; });
}
export async function embedFacts(ids: number[]) {
  if (!URL_ || !ids.length) return 0;
  const d = kb(), rows = d.prepare(`SELECT f.id, e.name || ': ' || f.text t FROM fact f JOIN entity e ON e.id=f.entity WHERE f.id IN (${ids.map(() => "?").join(",")})`).all(...ids) as any[];
  for (let i = 0; i < rows.length; i += 64) {
    const chunk = rows.slice(i, i + 64), v = await embed(chunk.map((r) => r.t));
    chunk.forEach((r, k) => d.prepare("INSERT OR REPLACE INTO embedding(fact, model, vec) VALUES(?,?,?)").run(r.id, MODEL, Buffer.from(v[k].buffer)));
  }
  matrix = undefined; return rows.length;
}

let matrix: { ids: number[]; dim: number; data: Float32Array } | undefined;
function load() {
  if (matrix) return matrix;
  const rows = kb().prepare("SELECT fact, vec FROM embedding WHERE model=?").all(MODEL) as any[];
  if (!rows.length) return undefined;
  const dim = rows[0].vec.byteLength / 4, data = new Float32Array(rows.length * dim);
  rows.forEach((r, i) => data.set(new Float32Array(r.vec.buffer, r.vec.byteOffset, dim), i * dim));
  return (matrix = { ids: rows.map((r) => r.fact), dim, data });
}

export async function vectorSearch(query: string, limit: number, o: { type?: string; entity?: string }): Promise<Hit[]> {
  if (!URL_) return [];
  const m = load(); if (!m) return [];
  let q: Float32Array; try { [q] = await embed([query]); } catch { return []; }
  const scores: [number, number][] = [];
  for (let i = 0; i < m.ids.length; i++) { let s = 0; const off = i * m.dim; for (let k = 0; k < m.dim; k++) s += q[k] * m.data[off + k]; scores.push([s, m.ids[i]]); }
  scores.sort((a, b) => b[0] - a[0]);
  const out: Hit[] = [], st = kb().prepare("SELECT f.id, f.entity, f.topic, f.text, f.basis, f.status, s.url, e.name, e.type FROM fact f JOIN entity e ON e.id=f.entity LEFT JOIN source s ON s.id=f.source WHERE f.id=?");
  for (const [score, id] of scores) {
    if (out.length >= limit || score < 0.35) break;
    const f = st.get(id) as any; if (!f || f.status === "rejected" || (o.type && f.type !== o.type) || (o.entity && f.entity !== o.entity)) continue;
    out.push({ kind: "fact", id: `f${f.id}`, entity: f.entity, name: f.name, type: f.type, topic: f.topic, text: f.text, basis: f.basis, source: f.url, score: -score });
  }
  return out;
}
