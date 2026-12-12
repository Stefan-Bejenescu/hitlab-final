// Live numbers from Soundcharts: audience demographics, follower and listener counts, song performance.
// Held in memory for minutes and never written to disk (Soundcharts terms, Art. 5.3). Every answer carries its attribution.
import { env } from "../env.ts";

export const SC_NOTICE = "Source: www.soundcharts.com";
const BASE = env("SOUNDCHARTS_BASE_URL") || "https://customer.api.soundcharts.com";
const id = env("SOUNDCHARTS_CLIENT_ID"), secret = env("SOUNDCHARTS_CLIENT_SECRET"), appId = env("SOUNDCHARTS_APP_ID"), apiKey = env("SOUNDCHARTS_API_KEY");
export const soundchartsOn = () => !!((id && secret) || (appId && apiKey));

let access: { token: string; until: number } | undefined, minting: Promise<string> | undefined;
async function token() {
  if (access && access.until > Date.now() + 120000) return access.token;
  minting ??= (async () => {
    try {
      const r = await fetch("https://account.soundcharts.com/oauth/token", {
        method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
        body: "grant_type=client_credentials", signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error(`Soundcharts sign-in failed (${r.status}).`);
      const j: any = await r.json(); access = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
      return access.token;
    } finally { minting = undefined; }
  })();
  return minting;
}
const memo = new Map<string, { at: number; v: any }>();
async function get(path: string, ttl = 10 * 60000): Promise<any> {
  if (!soundchartsOn()) throw new Error("Soundcharts is not set up (SOUNDCHARTS_CLIENT_ID/SECRET or APP_ID/API_KEY in .env).");
  const hit = memo.get(path); if (hit && Date.now() - hit.at < ttl) return hit.v;
  const headers: Record<string, string> = id && secret ? { Authorization: `Bearer ${await token()}` } : { "x-app-id": appId!, "x-api-key": apiKey! };
  const r = await fetch(BASE + path, { headers, signal: AbortSignal.timeout(20000) });
  if (r.status === 429) throw new Error("Soundcharts is rate limiting; try again in a minute.");
  if (r.status === 403) throw new Error("This Soundcharts plan does not include that data.");
  if (!r.ok) throw new Error(`Soundcharts answered ${r.status} for ${path.split("?")[0]}.`);
  const v = await r.json(); memo.set(path, { at: Date.now(), v }); if (memo.size > 300) memo.delete(memo.keys().next().value!);
  return v;
}
const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const top = (l: any[] | undefined, n: number, k: string) => (l ?? []).slice().sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)).slice(0, n).map((x) => ({ [k]: x.name ?? x.cityName ?? x.countryName ?? x.code ?? x.countryCode, share: Math.round((x.weight ?? 0) * 1000) / 10 }));
const stamp = <T>(data: T, period: string) => ({ data, source: SC_NOTICE, period, retrievedAt: new Date().toISOString() });

export type Platform = "instagram" | "tiktok" | "youtube";
/** Who follows the artist on one platform. */
export async function audienceReport(uuid: string, platform: Platform) {
  const r = await get(`/api/v2/artist/${uuid}/audience/${platform}/report/latest`, 30 * 60000);
  const a = r.object?.audience ?? r.audience ?? r.data?.audience ?? {}, f = a.audienceFollower ?? {}, s = a.stats ?? {};
  return stamp({
    platform, followers: s.followerCount ?? null, engagementRate: s.engagementRate != null ? Math.round(s.engagementRate * 10000) / 100 : null,
    ages: top(f.ages, 6, "age"), genders: top(f.genders, 3, "gender"), countries: top(f.countries, 8, "country"), cities: top(f.cities, 6, "city"),
    interests: (a.interests ?? []).slice(0, 8).map((x: any) => x.name ?? x), brands: (a.brandsAffinity ?? []).slice(0, 8).map((x: any) => x.name ?? x),
  }, "latest report");
}
/** Followers or listeners now and four weeks ago. */
export async function reach(uuid: string) {
  const from = day(28), to = day(0), out: Record<string, any> = {};
  const jobs: [string, string, (x: any) => number][] = [
    ["spotify", `/api/v2/artist/${uuid}/streaming/spotify/listening?startDate=${from}&endDate=${to}`, (x) => x.value],
    ...(["instagram", "tiktok", "youtube"] as const).map((p) => [p, `/api/v2/artist/${uuid}/audience/${p}?startDate=${from}&endDate=${to}`, (x: any) => x.followerCount] as [string, string, (x: any) => number]),
  ];
  await Promise.all(jobs.map(async ([k, path, f]) => {
    try {
      const l = ((await get(path)).items ?? []).slice().sort((a: any, b: any) => String(a.date).localeCompare(String(b.date))).map(f).filter((v: any) => typeof v === "number");
      out[k] = l.length ? { now: l.at(-1), fourWeeksAgo: l[0], changePct: l[0] ? Math.round(((l.at(-1) - l[0]) / l[0]) * 1000) / 10 : null } : null;
    } catch (e: any) { out[k] = { error: e.message }; }
  }));
  return stamp(out, `${from} to ${to}`);
}
/** How a song is doing over four weeks: Spotify streams, YouTube views, TikTok videos, Shazams. */
export async function songNow(uuid: string) {
  const from = day(28), to = day(0), out: Record<string, any> = {};
  await Promise.all(["spotify", "youtube", "tiktok", "shazam"].map(async (p) => {
    try {
      const l = ((await get(`/api/v2/song/${uuid}/audience/${p}?startDate=${from}&endDate=${to}`)).items ?? []).slice().sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)))
        .map((x: any) => (x.plots ?? []).reduce((s: number, y: any) => s + (Number(y.value) || 0), 0)).filter((x: number) => x > 0);
      out[p] = l.length ? { latest: l.at(-1), fourWeeksAgo: l[0], gained: l.at(-1) - l[0] } : null;
    } catch { out[p] = null; }
  }));
  return stamp(out, `${from} to ${to}`);
}
export async function searchSong(term: string) { return ((await get(`/api/v2/song/search/${encodeURIComponent(term)}?offset=0&limit=5`)).items ?? []).map((s: any) => ({ uuid: s.uuid, name: s.name, artist: s.creditName })); }
export async function searchArtist(term: string) { return ((await get(`/api/v2/artist/search/${encodeURIComponent(term)}?offset=0&limit=5`)).items ?? []).map((s: any) => ({ uuid: s.uuid, name: s.name, image: s.imageUrl })); }
