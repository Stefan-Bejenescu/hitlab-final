// What the project screen and the four starting cards show: the roster, the Artist, the Label and the Audience.
// Knowledge comes from knowledge.db; artist photos from Deezer's public API; audience analytics live from Soundcharts (memory only).
import { kb } from "./db.ts";
import { get } from "./retrieve.ts";
import { audienceReport, reach, soundchartsOn, SC_NOTICE, type Platform } from "../providers/soundcharts.ts";

const LABEL = "label:global-records";
const all = (sql: string, ...a: any[]) => kb().prepare(sql).all(...a) as any[];
const one = (sql: string, ...a: any[]) => kb().prepare(sql).get(...a) as any;

const held = new Map<string, { at: number; v: any }>();
async function hold<T>(k: string, ms: number, f: () => Promise<T>, keep = (v: T) => v != null): Promise<T> {
  const h = held.get(k); if (h && Date.now() - h.at < ms) return h.v;
  const v = await f(); if (keep(v)) held.set(k, { at: Date.now(), v }); return v;
}
const norm = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const blank = (u?: string | null) => !u || /\/artist\/\/|\/artist\/undefined/.test(u);

/** The artist's 1000px Deezer photo, by Deezer id when known, else by exact-name search. Shown from Deezer, never stored. */
export async function photo(entity: string): Promise<string | null> {
  const e = one("SELECT name FROM entity WHERE id=?", entity); if (!e) return null;
  return hold(`img ${entity}`, 6 * 3600e3, async () => {
    const dz = one("SELECT value FROM ext_id WHERE entity=? AND provider='deezer'", entity)?.value;
    try {
      if (dz) { const r: any = await (await fetch(`https://api.deezer.com/artist/${encodeURIComponent(dz)}`, { signal: AbortSignal.timeout(8000) })).json(); if (!blank(r?.picture_xl)) return r.picture_xl; }
      const r: any = await (await fetch(`https://api.deezer.com/search/artist?limit=10&q=${encodeURIComponent(e.name)}`, { signal: AbortSignal.timeout(8000) })).json();
      const hit = (r?.data ?? []).filter((a: any) => norm(a.name) === norm(e.name) && !blank(a.picture_xl)).sort((a: any, b: any) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0))[0];
      return hit?.picture_xl ?? null;
    } catch { return null; }
  }, (v) => typeof v === "string");
}

export async function roster() {
  const label = one("SELECT id, name, summary FROM entity WHERE id=?", LABEL);
  const artists = all("SELECT e.id, e.name, e.summary FROM relation r JOIN entity e ON e.id=r.subject WHERE r.predicate='SIGNED_TO' AND r.object=? ORDER BY e.name", LABEL);
  return {
    label, artists: await Promise.all(artists.map(async (a) => {
      const d = one("SELECT data FROM digest WHERE entity=?", a.id), dg = d ? JSON.parse(d.data) : {};
      return { ...a, positioning: dg.positioning ?? null, genres: dg.genres ?? [], image: await photo(a.id), songs: all("SELECT e.id, e.name FROM relation r JOIN entity e ON e.id=r.subject WHERE r.object=? AND r.predicate IN ('PERFORMED_BY','FEATURES') ORDER BY e.name", a.id) };
    })),
  };
}

export async function artist(entity: string) {
  const g = get(entity) as any; if (!g || g.type !== "artist") return null;
  return { ...g, image: await photo(entity) };
}

/** The label's logo and cover image from its own home page. */
async function labelArt(): Promise<{ logo: string | null; image: string | null }> {
  return hold("label art", 6 * 3600e3, async () => {
    try {
      const t = await (await fetch("https://globalrecords.com/", { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) })).text();
      const dec = (raw: string) => {
        let v = raw.trim().replace(/&amp;/g, "&");
        if (!/^(https?:)?\/\//.test(v) && /^[A-Za-z0-9+/=]{20,}$/.test(v)) { try { const x = Buffer.from(v, "base64").toString("utf8"); if (/^(https?:)?\/\/./.test(x)) v = x; } catch { /* not base64 */ } }
        if (v.startsWith("//")) v = "https:" + v; return /^https?:\/\//.test(v) ? v : null;
      };
      const urls = [...t.matchAll(/\b(?:data-src|src)="([^"]+)"/gi)].map((m) => dec(m[1])).filter((u): u is string => !!u);
      return { logo: urls.find((u) => /globalLogoWhite/i.test(u)) ?? null, image: urls.find((u) => /Cover[^"]*\.(jpe?g|png|webp)/i.test(u)) ?? null };
    } catch { return { logo: null, image: null }; }
  }, (v) => !!(v.logo || v.image));
}
export async function label() {
  const g = get(LABEL) as any; if (!g) return null;
  const count = (t: string) => one("SELECT count(*) n FROM entity WHERE type=?", t).n;
  return { ...g, ...(await labelArt()), counts: { artists: g.relations.filter((r: any) => r.predicate === "SIGNED_TO").length, songs: count("song"), campaigns: count("campaign") } };
}

/** Audience: the segment hypotheses from research, plus live follower demographics when Soundcharts is set up. */
export async function audience(entity: string) {
  const e = one("SELECT id, name FROM entity WHERE id=?", entity); if (!e) return null;
  const segments = all("SELECT s.id, s.name, s.summary FROM relation r JOIN entity s ON s.id=r.object WHERE r.subject=? AND r.predicate='APPEALS_TO'", entity).map((s) => ({
    ...s, facts: all("SELECT id, topic, text, basis FROM fact WHERE entity=? AND status!='rejected'", s.id),
  }));
  const uuid = one("SELECT value FROM ext_id WHERE entity=? AND provider='soundcharts'", entity)?.value;
  if (!soundchartsOn() || !uuid) return { id: entity, name: e.name, segments, live: null, unavailable: !soundchartsOn() ? "Soundcharts is not set up." : "This artist has no Soundcharts id." };
  const live = await hold(`aud ${entity}`, 10 * 60e3, async () => {
    const plats: Platform[] = ["instagram", "tiktok", "youtube"];
    const [r, ...rep] = await Promise.all([reach(uuid).catch(() => null), ...plats.map((p) => audienceReport(uuid, p).then((x) => x.data).catch((err) => ({ error: String(err.message) })))]);
    return { reach: r?.data ?? null, period: r?.period ?? null, platforms: Object.fromEntries(plats.map((p, k) => [p, rep[k]])), retrievedAt: new Date().toISOString() };
  });
  return { id: entity, name: e.name, segments, live, source: SC_NOTICE, note: "Live from Soundcharts, held in memory for 10 minutes and never stored." };
}
