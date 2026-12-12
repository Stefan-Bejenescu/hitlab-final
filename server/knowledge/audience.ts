// Audience DNA: who the artist's audience is, in two layers that never mix.
// 1. Statistics: distributions and metrics exactly as an analytics provider reports them, each with its provider, the
//    population it describes (e.g. "Instagram followers"), its period and when it was read. Platforms are never added
//    together and a missing figure stays missing. Live from Soundcharts, held in memory only (cards.ts).
// 2. Segments: 5–10 qualitative audience segments (core, adjacent, potential) written by Byte from the knowledge base,
//    every segment citing the facts it rests on. Saved in data/dna/audience. Until Byte writes them, the knowledge base's
//    own audience entities are shown as hypotheses.
import { z } from "zod";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "../env.ts";
import { kb } from "./db.ts";
import { audience as liveAudience } from "./cards.ts";

const DIR = join(DATA, "dna", "audience"), file = (e: string) => join(DIR, e.replace(/[^a-z0-9-]+/gi, "_") + ".json");
const PLAT: Record<string, string> = { spotify: "Spotify", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };
const POP: Record<string, string> = { spotify: "Spotify monthly listeners", instagram: "Instagram followers", tiktok: "TikTok followers", youtube: "YouTube subscribers" };

const items = (what: string) => z.array(z.string().min(3).max(240)).max(6).describe(what);
export const Segment = z.object({
  name: z.string().min(3).max(70), type: z.enum(["core", "adjacent", "potential"]).describe("core: the audience now; adjacent: close to it, reachable; potential: worth growing into"),
  summary: z.string().min(10).max(300),
  demographics: items("Age, gender, place, language: only as far as facts support it."),
  psychographics: items("Values, attitudes, identity, what they care about."),
  digitalBehaviour: items("Platforms, habits, when and how they use them."),
  contentPreferences: items("Formats, tones and creators they engage with."),
  musicAdoptionDrivers: z.object({ consumers: items("What makes them start listening to, saving, sharing a song."), creators: items("What makes creators among them use a song in their own posts.") }),
  facts: z.array(z.string().regex(/^f\d+$/)).min(1).max(20).describe("The fact ids this segment rests on."),
});
export const Profile = z.object({ segments: z.array(Segment).min(3).max(10), gaps: z.array(z.string().max(240)).max(8).optional().describe("What is not known and would change the segments.") });
export type ProfileT = z.infer<typeof Profile>;

export const readProfile = (entity: string): (ProfileT & { madeAt: string; by: string }) | null => { try { return existsSync(file(entity)) ? JSON.parse(readFileSync(file(entity), "utf8")) : null; } catch { return null; } };
export function writeProfile(entity: string, p: ProfileT, by: string) {
  const known = (id: string) => !!kb().prepare("SELECT 1 FROM fact WHERE id=?").get(Number(id.slice(1)));
  const bad = [...new Set(p.segments.flatMap((s) => s.facts))].filter((f) => !known(f));
  if (bad.length) throw new Error(`These fact ids do not exist: ${bad.join(", ")}. Cite only facts you read.`);
  if (!p.segments.some((s) => s.type === "core")) throw new Error("At least one segment must be the core audience.");
  mkdirSync(DIR, { recursive: true }); writeFileSync(file(entity), JSON.stringify({ ...p, madeAt: new Date().toISOString(), by }, null, 1));
}

interface Value { label: string; value: number }
interface Distribution { dimension: string; platform: string; population: string; provider: string; observedAt: string; period: string; unit: "%" ; values: Value[] }
interface Metric { name: string; platform: string; population: string; provider: string; observedAt: string; period: string; value: number | null; unit: string; previous?: number | null; changePct?: number | null }

/** Everything the Audience DNA page shows. */
export async function audienceDna(entity: string) {
  const a: any = await liveAudience(entity); if (!a) return null;
  const L = a.live, provider = "Soundcharts", at = L?.retrievedAt ?? null, period = L?.period ?? "";
  const distributions: Distribution[] = [], metrics: Metric[] = [];
  if (L) {
    for (const [k, r] of Object.entries<any>(L.reach || {})) if (r && !r.error) metrics.push({ name: k === "spotify" ? "Monthly listeners" : k === "youtube" ? "Subscribers" : "Followers", platform: PLAT[k] ?? k, population: POP[k] ?? k, provider, observedAt: at, period, value: r.now ?? null, unit: "people", previous: r.fourWeeksAgo ?? null, changePct: r.changePct ?? null });
    for (const [k, p] of Object.entries<any>(L.platforms || {})) {
      if (!p || p.error) continue;
      const base = { platform: PLAT[k] ?? k, population: POP[k] ?? k, provider, observedAt: at, period, unit: "%" as const };
      const dist = (dimension: string, l: any[] | undefined, key: string) => { if (l?.length) distributions.push({ ...base, dimension, values: l.map((x) => ({ label: String(x[key]), value: x.share })) }); };
      dist("age", p.ages, "age"); dist("gender", p.genders?.map((g: any) => ({ ...g, gender: g.gender[0] + g.gender.slice(1).toLowerCase() })), "gender"); dist("country", p.countries, "country"); dist("city", p.cities, "city");
      if (p.engagementRate != null) metrics.push({ name: "Engagement rate", platform: base.platform, population: base.population, provider, observedAt: at, period, value: p.engagementRate, unit: "%" });
      if (p.interests?.length) distributions.push({ ...base, dimension: "interests", values: p.interests.map((x: string, i: number) => ({ label: x, value: p.interests.length - i })) });
      if (p.brands?.length) distributions.push({ ...base, dimension: "brands", values: p.brands.map((x: string, i: number) => ({ label: x, value: p.brands.length - i })) });
    }
  }
  const profile = readProfile(entity);
  const factText = (ids: string[]) => ids.map((id) => kb().prepare("SELECT id, text, basis, topic FROM fact WHERE id=?").get(Number(id.slice(1))) as any).filter(Boolean).map((f) => ({ id: "f" + f.id, text: f.text, basis: f.basis, topic: f.topic }));
  const segments = profile
    ? profile.segments.map((s) => ({ ...s, evidence: factText(s.facts) }))
    : a.segments.map((s: any) => ({ name: s.name.split(":")[0], type: null, summary: s.summary || "", demographics: s.facts.filter((f: any) => /geograph/.test(f.topic)).map((f: any) => f.text), psychographics: [], digitalBehaviour: s.facts.filter((f: any) => /platform/.test(f.topic)).map((f: any) => f.text), contentPreferences: [], musicAdoptionDrivers: { consumers: [], creators: [] }, facts: s.facts.map((f: any) => "f" + f.id), evidence: s.facts.map((f: any) => ({ id: "f" + f.id, text: f.text, basis: f.basis, topic: f.topic })) }));
  return {
    id: entity, name: a.name, statistics: { distributions, metrics, available: !!L, unavailable: L ? null : a.unavailable ?? "No live analytics.", notice: L ? `${a.source} · ${a.note}` : null },
    segments, profile: profile ? { madeAt: profile.madeAt, by: profile.by, gaps: profile.gaps ?? [] } : null,
  };
}
