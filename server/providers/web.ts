// Reading the web for research: Tavily search and extract, with the page text kept in memory so a quoted fact can be
// checked against the page it claims to come from before it is filed.
import { env } from "../env.ts";

const KEY = env("TAVILY_API_KEY");
export const webOn = () => !!KEY;
const pages = new Map<string, { at: number; title: string; text: string }>();
const keep = (url: string, title: string, text: string) => { pages.set(url, { at: Date.now(), title, text }); if (pages.size > 300) pages.delete(pages.keys().next().value!); };

async function tavily(path: string, body: any, signal?: AbortSignal) {
  if (!KEY) throw new Error("Web research is not set up (TAVILY_API_KEY in .env).");
  const r = await fetch(`https://api.tavily.com/${path}`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${KEY}` }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000) });
  if (r.status === 429) throw new Error("Tavily is rate limiting; try again shortly.");
  if (r.status === 401 || r.status === 403) throw new Error("Tavily refused the key.");
  if (r.status === 432 || r.status === 433) throw new Error("The Tavily plan's credits are used up.");
  if (!r.ok) throw new Error(`Tavily answered ${r.status}.`);
  return r.json() as Promise<any>;
}

export interface Found { url: string; title: string; snippet: string; published?: string }
/** Searches each query; returns de-duplicated results with a snippet. Full page text is kept for quote checks. */
export async function search(queries: string[], o: { max?: number; days?: number; signal?: AbortSignal } = {}): Promise<Found[]> {
  const seen = new Set<string>(), out: Found[] = [];
  const results = await Promise.all(queries.slice(0, 5).map((q) => tavily("search", { query: q, search_depth: "advanced", max_results: o.max ?? 6, include_raw_content: "text", ...(o.days ? { days: o.days, topic: "news" } : {}) }, o.signal).catch((e) => ({ error: e.message }))));
  const errors = results.filter((r: any) => r.error).map((r: any) => r.error);
  if (errors.length === results.length) throw new Error(errors[0]);
  for (const r of results as any[]) for (const x of r.results ?? []) {
    const url = String(x.url).split("#")[0]; if (seen.has(url)) continue; seen.add(url);
    if (x.raw_content) keep(url, x.title ?? "", String(x.raw_content));
    out.push({ url, title: x.title ?? "", snippet: String(x.content ?? "").slice(0, 700), published: x.published_date });
  }
  return out;
}
/** The readable text of a page (from memory if it was just searched). */
export async function read(url: string, signal?: AbortSignal): Promise<{ url: string; title: string; text: string }> {
  const hit = pages.get(url); if (hit && Date.now() - hit.at < 3600e3) return { url, title: hit.title, text: hit.text };
  const r = await tavily("extract", { urls: [url], extract_depth: "advanced" }, signal);
  const x = r.results?.[0]; if (!x?.raw_content) throw new Error(`The page could not be read: ${r.failed_results?.[0]?.error ?? url}`);
  keep(url, x.title ?? "", String(x.raw_content));
  return { url, title: x.title ?? "", text: String(x.raw_content) };
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[‘’´`]/g, "'").replace(/[“”«»„]/g, '"').replace(/[–—]/g, "-").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Is the quote really on the page? Exact after folding case, accents and punctuation, or 85% of its words in order nearby. */
export async function quoteOnPage(url: string, quote: string, signal?: AbortSignal): Promise<boolean> {
  const q = fold(quote); if (q.split(" ").length < 4) return false;
  let page: string; try { page = fold((await read(url, signal)).text); } catch { return false; }
  if (page.includes(q)) return true;
  const w = q.split(" "), words = page.split(" "), first = new Set(w.slice(0, 3));
  for (let i = 0; i < words.length; i++) {
    if (!first.has(words[i])) continue;
    let k = 0; for (let j = i; j < Math.min(words.length, i + w.length * 1.4) && k < w.length; j++) if (words[j] === w[k]) k++;
    if (k / w.length >= 0.85) return true;
  }
  return false;
}
