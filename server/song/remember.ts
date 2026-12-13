// What a listening leaves in the structured record: the song as an entity (linked to its artist), with facts the whole team
// can query and cite — measured ones (tempo, length, bars) as sourced metrics, heard ones (sections and their feel, lyric
// lines and translations, moments, emotions, scenes) as the listening model's reading, filed unconfirmed. A new listening
// replaces the previous one's facts. The prose understanding goes to the wiki through Echo (the "listen" recipe).
import { kb, addFact, addRelation, upsertEntity, upsertSource, setFactStatus, now } from "../knowledge/db.ts";
import { slugify } from "../knowledge/wiki.ts";
import { resolve } from "../knowledge/retrieve.ts";

const T = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const BY = "listening";

/** The song's entity: the one already in the record (by title, performed by the artist), or a new one. */
export function songEntity(title: string, artist?: { id: string; name: string } | null) {
  const hit = resolve(title, "song");
  if (hit && (!artist || kb().prepare("SELECT 1 FROM relation WHERE subject=? AND object=?").get(hit.id, artist.id))) return hit.id as string;
  const id = `song:${artist ? artist.id.replace(/^artist:/, "") + "/" : ""}${slugify(title) || "untitled"}`;
  upsertEntity({ id, type: "song", name: title });
  if (artist) addRelation(id, "PERFORMED_BY", artist.id, "label");
  return id;
}

export function remember(entity: string, assetName: string, dna: any) {
  // a new listening supersedes the last one: its facts are set aside (not deleted: wiki articles may cite them as evidence)
  const d = kb(); d.prepare("UPDATE fact SET status='rejected' WHERE entity=? AND made_by=?").run(entity, BY);
  const src = upsertSource({ title: `Hitlab listening of “${assetName}” (${now().slice(0, 10)})`, kind: "analysis" });
  const ids: number[] = [];
  const put = (topic: string, text: string, o: { measured?: boolean; quote?: string; period?: string } = {}) => {
    if (!text || text.length < 12) return;
    const r = addFact({ entity, topic, text: text.slice(0, 600), kind: o.measured ? "metric" : "fact", basis: o.measured ? "sourced" : "inferred", source: src, quote: o.quote ?? null, period: o.period ?? null, status: o.measured ? "approved" : "proposed", made_by: BY });
    if (!r.added) setFactStatus(r.id, o.measured ? "approved" : "proposed");
    ids.push(r.id);
  };
  const t = dna.temporal ?? {}, v = dna.verifiedMeasurements ?? {}, name = dna.title;
  put("sound.tempo", `${name} runs at ${Math.round(t.bpm)} BPM (a bar every ${(240 / t.bpm).toFixed(2)} s) and lasts ${T(t.duration)}.`, { measured: true });
  if (v.energyArc) put("sound.energy", `Measured over the whole song, ${name}'s energy ${v.energyArc}.`, { measured: true });
  if (dna.status !== "complete") return ids;
  const s = dna.signature ?? {}, c = dna.characteristics ?? {};
  put("sound.identity", `${s.label}: ${s.description}`);
  for (const k of ["pace", "vocals", "production"]) if (c[k]) put(`sound.${k}`, `${c[k].label}. ${c[k].detail}`);
  for (const g of dna.genres ?? []) put("sound.genre", `${g.name}: ${g.why}`);
  for (const x of t.sections ?? []) put("structure", `${T(x.start)}–${T(x.end)} ${x.label}: ${x.summary}`, { period: `${x.start}-${x.end}` });
  const E = dna.emotionAndNarrative ?? {};
  for (const e of [...(E.dominantEmotions ?? []), ...(E.secondaryEmotions ?? [])]) put("emotion", `${e.word}: ${e.meaning}`);
  if (E.emotionalContrast?.description) put("emotion.arc", E.emotionalContrast.description);
  const th = E.centralTheme ?? {};
  if (th.statement) put("lyrics.theme", th.statement);
  if (th.languageAccessibility) put("lyrics.understanding", th.languageAccessibility);
  const L = dna.lyrics ?? {};
  if (L.languages?.length) put("lyrics.language", `${name} is sung in ${L.languages.join(" and ")}.`);
  if (L.meaning) put("lyrics.meaning", L.meaning);
  const seen = new Set<string>();
  for (const l of L.lines ?? []) {
    const key = l.text.toLowerCase().replace(/\W+/g, " ").trim(); if (seen.has(key) || l.clarity === "unclear") continue; seen.add(key);
    put("lyrics.line", `At ${T(l.start)}: “${l.text}”${l.translation ? ` (“${l.translation}”)` : ""}${l.clarity === "probable" ? ", as heard, not certain" : ""}.`, { quote: l.text, period: `${l.start}-${l.end}` });
  }
  for (const l of L.hookLines ?? []) put("lyrics.hook", `Hook line “${l.text}”${l.translation ? ` (“${l.translation}”)` : ""}: ${l.why}${l.landsWithoutTranslation ? " It lands without translation." : ""}`, { quote: l.text });
  for (const x of t.recommendedSnippets ?? []) put("moments", `${x.title} (${T(x.start)}–${T(x.end)}, ${x.category}): ${x.musicalCharacter} ${x.emotionMeaning ?? ""}${x.syncCues?.length ? ` Cut points: ${x.syncCues.map((q: any) => `${q.time.toFixed(1)} s ${q.description}`).join("; ")}.` : ""}`, { period: `${x.start}-${x.end}` });
  for (const x of dna.contexts ?? []) put("contexts", `${x.name}: ${x.why}`);
  for (const x of E.experiences ?? []) put("life_moments", `${x.title}: ${x.description}`);
  for (const w of dna.creativeWorlds ?? []) put("visual_worlds", `${w.name}: ${w.aesthetic}`);
  for (const x of dna.comparable?.sound ?? []) put("sounds_like", `Sounds close to “${x.title}” by ${x.artist}: ${x.reason}`);
  return ids;
}
