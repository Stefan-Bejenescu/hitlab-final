// The expanded DNA pages for an artist and a song. Their content was laid out once from the knowledge base and saved in
// data/dna (identity, sound, playbook, briefs, visuals, song-dna); the pages also look up, when shown, pictures and 30-second
// previews from public sources (Deezer's open API, Wikimedia Commons). Those are links only: nothing is downloaded or kept
// except which Commons photo was chosen for a listening context, so it stays the same next time.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { DATA } from "../env.ts";
import { kb } from "./db.ts";
import { get } from "./retrieve.ts";
import { photo as artistPhoto } from "./cards.ts";

const DIR = join(DATA, "dna");
const read = (...p: string[]) => { const f = join(DIR, ...p); try { return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; } catch { return null; } };
const fileOf = (entity: string) => entity.replace(/[^a-z0-9-]+/gi, "_") + ".json";
const norm = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const held = new Map<string, { at: number; v: any }>();
async function hold<T>(k: string, ms: number, f: () => Promise<T>): Promise<T> {
  const h = held.get(k); if (h && Date.now() - h.at < ms) return h.v;
  const v = await f(); held.set(k, { at: Date.now(), v }); return v;
}
const dz = async (path: string) => (await fetch(`https://api.deezer.com/${path}`, { signal: AbortSignal.timeout(8000) })).json() as Promise<any>;

/** Everything the Artist DNA page shows. The headline is the knowledge base's positioning statement. */
export async function artistDna(entity: string) {
  const g = get(entity) as any; if (!g || g.type !== "artist") return null;
  const label = (kb().prepare("SELECT e.name FROM relation r JOIN entity e ON e.id=r.object WHERE r.subject=? AND r.predicate='SIGNED_TO'").get(entity) as any)?.name ?? null;
  const statement = g.digest?.statement || g.digest?.positioning || null;
  return {
    id: entity, name: g.name, summary: g.summary, label, image: await artistPhoto(entity),
    headline: statement ? { text: statement } : null,
    brief: read("briefs", fileOf(entity)), sound: read("sound", fileOf(entity)), identity: read("identity", fileOf(entity)), playbook: read("playbook", fileOf(entity)),
  };
}

/** Saved imagery of the artist (Commons photos, frames from their channel, release art), as links. */
export const visuals = (entity: string) => read("visuals", fileOf(entity)) ?? { photos: [], frames: [], releases: [] };

/** The Song DNA of an audio asset, if it has been written. */
export function songDna(asset: string) {
  if (!/^[a-z0-9-]{4,40}$/i.test(asset)) return null;
  const dna = read("song-dna", `${asset}.json`); if (!dna) return null;
  return { ...dna, audio: dna.audio ?? read("song-dna", `${asset}.audio.json`), compositions: dna.compositions ?? read("song-dna", `${asset}.compositions.json`) };
}

/** Any artist's picture by name (for comparable artists and collaborators): a roster artist's own photo, else Deezer's. */
export async function face(name: string): Promise<{ image: string | null }> {
  name = name.slice(0, 80).trim(); if (!name) return { image: null };
  const own = kb().prepare("SELECT e.id, e.name FROM relation r JOIN entity e ON e.id=r.subject WHERE r.predicate='SIGNED_TO'").all().find((a: any) => norm(a.name) === norm(name)) as any;
  if (own) return { image: await artistPhoto(own.id) };
  return { image: await hold(`face ${norm(name)}`, 6 * 3600e3, async () => {
    try { const hit = ((await dz(`search/artist?limit=10&q=${encodeURIComponent(name)}`)).data ?? []).filter((a: any) => norm(a.name) === norm(name)).sort((a: any, b: any) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0))[0];
      return hit?.picture_xl && !/\/artist\/\/|undefined/.test(hit.picture_xl) ? hit.picture_xl : null; } catch { return null; }
  }) };
}

/** A 30-second preview of a song (exact title, by the artist or crediting them), or with no title the artist's best-known song. */
export async function preview(artist: string, title?: string) {
  artist = artist.slice(0, 80).trim(); title = title?.slice(0, 120).trim(); if (!artist) return null;
  return hold(`pv ${artist}|${title ?? ""}`.toLowerCase(), 30 * 60e3, async () => {
    const n = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\(.*?\)|\[.*?\]|\s(feat|ft|with)\.?\s.*$/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    const me = n(artist), mine = (x?: string) => !!x && (n(x) === me || n(x).split(/ (?:x|and|y) | & |, /).includes(me));
    const odd = (x: any) => /remix|karaoke|instrumental|originally performed|tribute|cover|live|acoustic|sped up|slowed|8d|extended|edit\)|mix\)|version/i.test(x.title);
    try {
      let hit: any = null;
      if (title) {
        const want = n(title), seen = new Set<number>(), cands: any[] = [];
        for (const q of [`${artist} ${title}`, title]) {
          for (const x of (await dz(`search/track?limit=40&q=${encodeURIComponent(q)}`)).data ?? []) if (x.preview && !seen.has(x.id) && n(x.title) === want) { seen.add(x.id); cands.push(x); }
          if (cands.some((x) => mine(x.artist?.name))) break;
        }
        cands.sort((a, b) => Number(odd(a)) - Number(odd(b)) || (b.rank ?? 0) - (a.rank ?? 0));
        hit = cands.find((x) => mine(x.artist?.name) && !odd(x)) ?? null;
        for (const x of hit ? [] : cands.slice(0, 8)) { const t = await dz(`track/${x.id}`); if ((t.contributors ?? []).some((c: any) => mine(c.name))) { hit = x; break; } }
        hit ??= cands.find((x) => mine(x.artist?.name)) ?? null;
      } else {
        const a = ((await dz(`search/artist?limit=10&q=${encodeURIComponent(artist)}`)).data ?? []).filter((x: any) => n(x.name) === me).sort((x: any, y: any) => (y.nb_fan ?? 0) - (x.nb_fan ?? 0))[0];
        const l: any[] = (a ? (await dz(`artist/${a.id}/top?limit=10`)).data ?? [] : []).filter((x: any) => x.preview);
        hit = l.find((x) => !odd(x)) ?? l[0] ?? null;
      }
      return hit ? { title: hit.title_short || hit.title, artist: hit.artist.name, preview: hit.preview, cover: hit.album?.cover_xl ?? hit.album?.cover_big ?? null, link: hit.link } : null;
    } catch { held.delete(`pv ${artist}|${title ?? ""}`.toLowerCase()); return null; }
  });
}

/** Covers of an artist's releases from a span of years (albums, then EPs and singles; no remix packs or compilations). */
export async function eraCovers(artist: string, years: string) {
  const ys = (years.match(/\b(19|20)\d\d\b/g) ?? []).map(Number); if (!artist || !ys.length) return [];
  const [from, to] = [Math.min(...ys), Math.max(...ys)];
  const all: any[] = await hold(`albums ${norm(artist)}`, 6 * 3600e3, async () => {
    try {
      const a = ((await dz(`search/artist?limit=10&q=${encodeURIComponent(artist)}`)).data ?? []).filter((x: any) => norm(x.name) === norm(artist)).sort((x: any, y: any) => (y.nb_fan ?? 0) - (x.nb_fan ?? 0))[0];
      const out: any[] = [];
      for (let i = 0; a && i < 400; i += 100) { const p = await dz(`artist/${a.id}/albums?limit=100&index=${i}`); out.push(...(p.data ?? [])); if (!p.next) break; }
      return out;
    } catch { return []; }
  });
  const rank: Record<string, number> = { album: 0, ep: 1, single: 2 }, base = (t: string) => norm(t.replace(/\(.*?\)|#\w+|pt\.?\s*\d+/gi, "")), first = new Map<string, number>();
  for (const x of all) { const y = Number(String(x.release_date).slice(0, 4)), b = base(x.title); if (y && (!first.has(b) || y < first.get(b)!)) first.set(b, y); }
  return all.filter((x) => { const y = Number(String(x.release_date).slice(0, 4)); return y >= from && y <= to && first.get(base(x.title))! >= from && x.cover_xl && !/remix|hits|non stop|loves the|best of|greatest|collection|mix\)/i.test(x.title); })
    .sort((x, y) => (rank[x.record_type] ?? 3) - (rank[y.record_type] ?? 3) || (y.fans ?? 0) - (x.fans ?? 0))
    .slice(0, 6).map((x) => ({ id: x.id, title: x.title, cover: x.cover_big ?? x.cover_xl, year: String(x.release_date).slice(0, 4) }));
}

/** A preview from a release (its first track that has one). */
export async function albumPreview(id: string) {
  if (!/^\d{1,15}$/.test(id)) return null;
  return hold(`album ${id}`, 30 * 60e3, async () => {
    try { const t = ((await dz(`album/${id}/tracks?limit=50`)).data ?? []).find((x: any) => x.preview); return t ? { title: t.title_short || t.title, artist: t.artist?.name, preview: t.preview, cover: null, link: t.link } : null; } catch { return null; }
  });
}

// ---- a photo for a listening context: the one chosen before (photos.json), else the first openly licensed Commons photo that fits
const PHOTOS = join(DIR, "photos.json");
let memo: Record<string, any> | null = null;
const BAD = /scan|letter|page|map|diagram|logo|drawing|painting|illustration|poster|engraving|manuscript|document|sculpture|statue|monument|plaque|bust|grave|tomb|memorial|museum|chart|menu|screenshot|recipe|3d|render|cartoon|clipart|vector|signage|billboard|sign|flag|coat.?of.?arms|infographic|cover|discography|cassette|newspaper|flyer|brochure/i;
const FOOD = /\b(food|salad|plate|dish|meal|recipe|soup|pasta|pizza|burger|cake|dessert|breakfast|lunch|dinner|ingredient|cuisine|cooking|kitchen|fruit|vegetable|seafood|bowl|cheese|bread|meat|steak|platter|dining)\b/i;
let queue: Promise<any> = Promise.resolve(), lastAt = 0;
function politely(u: string): Promise<any> { // Wikimedia asks anonymous clients for one request at a time, spaced out
  const run = async () => {
    for (let k = 0; k < 2; k++) {
      const wait = lastAt + 1500 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastAt = Date.now(); const r = await fetch(u, { headers: { "User-Agent": "Hitlab/1.0 (local app)" }, signal: AbortSignal.timeout(12000) });
      if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 8000)); continue; }
      return r.json();
    }
    throw new Error("Wikimedia is rate-limiting");
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}
async function commons(q: string) {
  const j: any = await politely(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch=${encodeURIComponent("filetype:bitmap " + q)}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=900`);
  const strip = (x?: string) => (x ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(), food = !FOOD.test(q);
  const words = q.split(/\s+/).filter((w) => w.length > 2);
  return Object.values(j.query?.pages ?? {}).sort((a: any, b: any) => a.index - b.index)
    .map((p: any) => p.imageinfo?.[0] && { ...p.imageinfo[0], name: String(p.title).toLowerCase(), desc: strip(p.imageinfo[0].extmetadata?.ImageDescription?.value).toLowerCase() })
    .find((i: any) => i && i.width >= 1000 && i.height >= 640 && i.width / i.height >= 1.15 && /\.jpe?g$/.test(i.name) && /^(CC0|CC BY|Public domain)/i.test(i.extmetadata?.LicenseShortName?.value ?? "")
      && !BAD.test(i.name + " " + i.desc) && !(food && FOOD.test(i.name + " " + i.desc)) && words.some((w) => (i.name + " " + i.desc).includes(w.replace(/s$/, "")))) as any;
}
export async function photo(q: string) {
  q = q.slice(0, 60).trim().toLowerCase(); if (!q) return null;
  memo ??= read("photos.json") ?? {};
  if (memo![q]) return memo![q];
  return hold(`photo ${q}`, 3600e3, async () => {
    const w = q.split(/\s+/);
    try {
      for (const t of new Set([q, w.slice(0, 3).join(" "), w.slice(0, 2).join(" ")])) {
        const hit = await commons(t); if (!hit) continue;
        const v = { url: hit.thumburl, credit: (hit.extmetadata?.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim().slice(0, 60) || "Unknown", licence: (hit.extmetadata?.LicenseShortName?.value ?? "").replace(/<[^>]+>/g, ""), page: hit.descriptionurl };
        memo![q] = v; mkdirSync(dirname(PHOTOS), { recursive: true }); writeFileSync(PHOTOS, JSON.stringify(memo, null, 1)); return v;
      }
    } catch { /* try again later */ }
    return null;
  });
}

/** The Label DNA page: the label's facts by chapter, its roster with faces, and its campaigns with what each was for,
 *  when it ran, who it promoted and what was learned. */
export async function labelDna() {
  const { label, roster } = await import("./cards.ts");
  const L: any = await label(); if (!L) return null;
  const q = (sql: string, ...a: any[]) => kb().prepare(sql).all(...a) as any[];
  const fact = (e: string, t: string) => (q("SELECT text FROM fact WHERE entity=? AND topic=? AND status!='rejected' ORDER BY id LIMIT 1", e, t)[0]?.text ?? null) as string | null;
  const camps = q("SELECT e.id, e.name, e.summary FROM relation r JOIN entity e ON e.id=r.subject WHERE r.predicate='PART_OF' AND r.object=?", L.id).map((c) => {
    const year = (fact(c.id, "timeline") || "").match(/(19|20)\d\d/)?.[0] ?? null;
    const artists = q("SELECT e.id, e.name FROM relation r JOIN entity e ON e.id=r.object WHERE r.subject=? AND r.predicate='PROMOTES' AND e.type='artist'", c.id).map((a) => a.name);
    const songs = q("SELECT e.name FROM relation r JOIN entity e ON e.id=r.object WHERE r.subject=? AND r.predicate='PROMOTES' AND e.type='song'", c.id).map((a) => a.name);
    const perf = fact(c.id, "performance");
    return { id: c.id, name: c.name, summary: c.summary, year, artists, songs, objective: fact(c.id, "objective"), learning: fact(c.id, "learnings"), performance: perf && !/not reported/i.test(perf) ? perf : null, evidence: fact(c.id, "evidence_quality") };
  }).sort((a, b) => (+(b.year ?? 0)) - (+(a.year ?? 0)));
  const r = await roster();
  return { ...L, roster: r.artists.map((a: any) => ({ id: a.id, name: a.name, image: a.image, positioning: a.positioning, genres: a.genres.slice(0, 3), songs: a.songs.length })), campaigns: camps };
}

/** What the Dots read to understand a song: the Song DNA's reading of how it sounds and feels, section by section, with the
 *  moments it recommends and where to cut, the scenes people play it in and the visual worlds it suggests. Measurements
 *  arrays (beats, waveform, embedding) are left out; times are in seconds. Null when the song has no Song DNA. */
export function songBrief(asset: string) {
  const d: any = songDna(asset); if (!d) return null;
  const top = (l: any[] | undefined, n = 3) => (l ?? []).filter((x) => x.score >= 0.05).slice(0, n).map((x) => `${x.label} (${Math.round(x.score * 100)}%)`);
  const P = d.audio?.perceptual ?? {}, E = d.emotionAndNarrative ?? {}, T = E.centralTheme ?? {};
  const cue = (c: any) => `${c.time}s ${c.type}: ${c.description}`;
  return {
    song: `${d.title} by ${d.artist}`, bpm: d.temporal?.bpm ? Math.round(d.temporal.bpm * 10) / 10 : null, duration: d.temporal?.duration, energyArc: d.verifiedMeasurements?.energyArc,
    signature: d.signature && `${d.signature.label}: ${d.signature.description}`,
    sound: d.characteristics && Object.fromEntries(Object.entries<any>(d.characteristics).map(([k, v]) => [k, `${v.label}. ${v.detail}`])),
    heardAs: { mood: top(P.mood), pace: top(P.pace), contexts: top(P.contexts, 4) },
    emotions: [...(E.dominantEmotions ?? []), ...(E.secondaryEmotions ?? [])].map((e: any) => `${e.word}: ${e.meaning}`),
    theme: T.statement, perspective: T.perspective,
    language: d.version >= 7
      ? { languages: d.lyrics?.languages, whoUnderstands: T.languageAccessibility, meaning: d.lyrics?.meaning, hookLines: d.lyrics?.hookLines, lines: "song_lyrics has every line with times and translations." }
      : { languages: d.foundational?.languages, whoUnderstands: T.languageAccessibility, verifiedLines: T.lyricEvidence, note: "The automatic transcript is unreliable; quote only the verified lines." },
    sections: (d.temporal?.sections ?? []).map((s: any) => ({ label: s.label, start: s.start, end: s.end, energy: s.energy, feel: s.summary, ...(s.goodFor ? { delivery: s.delivery, instruments: s.instrumentation, contrast: s.contrast, goodFor: s.goodFor } : {}) })),
    moments: (d.temporal?.recommendedSnippets ?? []).map((s: any) => ({ title: s.title, start: s.start, end: s.end, contour: s.contour, sound: s.musicalCharacter, feeling: s.emotionMeaning, cutOn: (s.syncCues ?? []).map(cue), suits: s.affordances, participation: s.participationMechanism, effort: s.participationFriction?.level, loopable: s.usability?.loopable })),
    scenes: (d.contexts ?? []).map((c: any) => `${c.name}: ${c.why}`),
    lifeMoments: (E.experiences ?? []).map((x: any) => `${x.title} (${x.timestampStart}-${x.timestampEnd}s): ${x.description} ${x.mechanism ?? ""}`.trim()),
    visualWorlds: (d.creativeWorlds ?? []).map((w: any) => ({ name: w.name, look: w.aesthetic, codes: w.culturalCodes, places: w.environments, forms: w.expressionForms })),
    soundsLike: (d.comparable?.sound ?? []).map((c: any) => `${c.title} (${c.artist}): ${c.reason}`),
    forTheArtist: d.artistPositioning && `${d.artistPositioning.headline}. ${d.artistPositioning.summary}`,
    unsure: d.unknowns?.length ? d.unknowns : undefined,
    how: d.methodology?.note,
  };
}

/** The lyrics as heard: every line with its time, translation and how clearly it was heard (Song DNA version 7). */
export function songLyrics(asset: string) {
  const d: any = songDna(asset); if (!d) return null;
  if (!(d.version >= 7)) return { note: "This Song DNA is from the old pipeline: only verified lines are known.", verifiedLines: d.emotionAndNarrative?.centralTheme?.lyricEvidence ?? [], languages: d.foundational?.languages };
  const L = d.lyrics ?? {};
  return { languages: L.languages, meaning: L.meaning, whoUnderstands: d.emotionAndNarrative?.centralTheme?.languageAccessibility, hookLines: L.hookLines,
    lines: (L.lines ?? []).map((l: any) => ({ start: l.start, end: l.end, text: l.text, translation: l.translation, clarity: l.clarity })),
    note: "Lines are as an audio model heard them, corrected from a machine transcript of the separated vocals. 'probable' and 'unclear' lines are not certain; quote 'clear' ones." };
}
