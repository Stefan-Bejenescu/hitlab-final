// The edit plan: what Cut decides (shots, captions, the look) made exact. Cut points snap to the song's beats, every shot is
// checked against its file, captions against each other and reading speed, and the song's lyrics can be laid in as captions.
// Times in the plan are seconds into the video; the song plays from `start`.
import { db } from "../store.ts";
import { songDna } from "../knowledge/dna.ts";

export const TRANSITIONS = ["cut", "flash", "dip", "dissolve", "whip"] as const;
export const MOVES = ["still", "push", "pull", "punch", "drift"] as const;
export const GRADES = ["natural", "warm", "cool", "punchy", "film", "mono"] as const;
export const STYLES = ["hook", "caption", "lyric", "label"] as const;
export type Transition = (typeof TRANSITIONS)[number];

export interface ShotSpec { asset: string; in: number; until: number; speed?: number; focus?: { x: number; y: number }; move?: (typeof MOVES)[number]; transition?: Transition; sound?: number; note?: string }
export interface CaptionSpec { text: string; start: number; end: number; style?: (typeof STYLES)[number]; position?: "top" | "middle" | "bottom"; animate?: "pop" | "fade" | "words" | "none" }
export interface EditSpec {
  song: string; start: number; duration: number; aspect?: "9:16" | "1:1" | "16:9"; snap?: "beat" | "bar" | "off";
  look?: { grade?: (typeof GRADES)[number]; grain?: boolean; vignette?: boolean };
  lyrics?: "off" | "original" | "translated" | "both"; shots: ShotSpec[]; captions?: CaptionSpec[];
}
export interface PlanShot extends Required<Omit<ShotSpec, "until" | "note">> { kind: "video" | "image"; at: number; end: number; out: number; tdur: number; note?: string }
export interface PlanCaption extends Required<Omit<CaptionSpec, "text">> { text: string; sub?: string; from: "cut" | "lyrics" }
export interface Plan { v: 2; song: string; start: number; duration: number; width: number; height: number; fps: 30; snap: string; look: { grade: string; grain: boolean; vignette: boolean }; lyrics: string; shots: PlanShot[]; captions: PlanCaption[]; warnings: string[] }

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const SIZE = { "9:16": [1080, 1920], "1:1": [1080, 1080], "16:9": [1920, 1080] } as const;
/** How long each transition takes; flash and dip happen on a cut, dissolve and whip overlap the two shots. */
export const TDUR: Record<Transition, number> = { cut: 0, flash: 0, dip: 0, dissolve: 0.3, whip: 0.24 };

/** The beat grid of a song, in song seconds: beats and downbeats from the measured analysis. */
export function grid(songId: string) {
  const a = db.assets[songId]?.analysis; return { beats: (a?.beats ?? []) as number[], bars: (a?.downbeats ?? []) as number[], bpm: a?.bpm as number | undefined };
}
const nearest = (l: number[], t: number) => l.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), l[0] ?? t);

/** The song's lyric lines inside the edit, as captions (Song DNA v7, lines heard clearly or probably). */
export function lyricCaptions(songId: string, start: number, duration: number, mode: string): PlanCaption[] {
  if (mode === "off") return [];
  const d: any = songDna(songId), lines = d?.version >= 7 ? d.lyrics?.lines ?? [] : [];
  return lines.filter((l: any) => l.clarity !== "unclear" && !/^\[/.test(l.text) && l.end > start + 0.2 && l.start < start + duration - 0.3).map((l: any) => {
    const s = Math.max(0, l.start - start), e = Math.min(duration, Math.max(l.end - start, s + 1.2));
    const main = mode === "translated" ? l.translation || l.text : l.text, sub = mode === "both" && l.translation && l.translation !== l.text ? l.translation : undefined;
    return { text: main, sub, start: r3(s), end: r3(e), style: "lyric", position: "bottom", animate: "fade", from: "lyrics" } as PlanCaption;
  });
}

/** Makes Cut's spec exact, or throws with what to change. */
export function makePlan(spec: EditSpec): Plan {
  const song = db.assets[spec.song]; if (!song || song.kind !== "audio") throw new Error("song must be the id of an audio asset on this board.");
  const warnings: string[] = [], snap = spec.snap ?? "beat", G = grid(spec.song), D = spec.duration;
  if (!spec.shots.length) throw new Error("An edit needs at least one shot.");
  if (!(D >= 1 && D <= 180)) throw new Error("duration must be 1–180 seconds.");
  let start = spec.start;
  if (snap !== "off" && G.bars.length) { const b = nearest(G.bars, start); if (Math.abs(b - start) < 0.2) start = r3(b); }
  if (start < 0 || (song.dur && start + D > song.dur + 0.05)) throw new Error(`The edit (${start.toFixed(2)}–${(start + D).toFixed(2)} s of the song) runs past its end (${song.dur?.toFixed(2)} s).`);

  // cut points: each shot ends at `until` (seconds into the video), snapped to the grid; the last one ends with the video
  const lines = snap === "bar" ? G.bars : snap === "beat" ? G.beats : [];
  let at = 0; const shots: PlanShot[] = [];
  spec.shots.forEach((s, k) => {
    const a = db.assets[s.asset]; if (!a || (a.kind !== "video" && a.kind !== "image")) throw new Error(`Shot ${k + 1}: ${s.asset} is not a video or image on this board.`);
    let end = k === spec.shots.length - 1 ? D : s.until;
    if (k < spec.shots.length - 1 && lines.length) { const g = nearest(lines, start + end) - start; if (Math.abs(g - end) < (snap === "bar" ? 0.6 : 0.25)) end = g; }
    end = r3(Math.min(D, end));
    if (!(end - at >= 0.25)) throw new Error(`Shot ${k + 1} would last ${(end - at).toFixed(2)} s (from ${at.toFixed(2)} to ${end.toFixed(2)} s): a shot needs at least 0.25 s. Check the order of the until times.`);
    if (k === spec.shots.length - 1 && Math.abs(s.until - D) > 0.3) warnings.push(`The last shot runs to the end of the video (${D} s), not to ${s.until} s.`);
    const speed = a.kind === "image" ? 1 : s.speed ?? 1; if (!(speed >= 0.25 && speed <= 2)) throw new Error(`Shot ${k + 1}: speed must be 0.25–2.`);
    const out = r3(s.in + (end - at) * speed);
    if (a.kind === "video" && a.dur && out > a.dur + 0.05) throw new Error(`Shot ${k + 1}: it needs ${((end - at) * speed).toFixed(2)} s of ${a.name} from ${s.in} s, but the clip is ${a.dur.toFixed(2)} s long. Start it at ${Math.max(0, a.dur - (end - at) * speed).toFixed(2)} s or earlier, speed it down, or end the shot sooner.`);
    const tr = k === 0 ? "cut" : s.transition ?? "cut";
    shots.push({ asset: s.asset, kind: a.kind, in: r3(s.in), out, at: r3(at), end, speed, focus: { x: clamp(s.focus?.x ?? 0.5), y: clamp(s.focus?.y ?? 0.5) }, move: s.move ?? "still", transition: tr, tdur: TDUR[tr], sound: a.kind === "video" ? clamp(s.sound ?? 0) : 0, note: s.note });
    at = end;
  });
  // overlapping transitions need room on both sides
  shots.forEach((s, k) => {
    if (!s.tdur) return; const prev = shots[k - 1], room = Math.min(prev.end - prev.at, s.end - s.at) / 2;
    if (room < s.tdur) { s.tdur = r3(Math.max(0, room)); if (s.tdur < 0.1) { warnings.push(`Shot ${k + 1}: too short for a ${s.transition}; it cuts instead.`); s.transition = "cut"; s.tdur = 0; } }
  });
  for (const s of shots) if (s.sound && s.speed !== 1) { warnings.push(`A shot with its own sound plays at normal speed only; ${db.assets[s.asset]?.name}'s sound is left out.`); s.sound = 0; }

  // captions
  const caps: PlanCaption[] = (spec.captions ?? []).map((c, k) => {
    // burned-in captions are drawn with a text font: colour emoji would come out as empty boxes
    const raw = c.text.trim(), text = raw.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s{2,}/g, " ").trim();
    if (text !== raw) warnings.push(`Caption ${k + 1}: emoji left out ("${text}"); burned-in captions cannot draw them.`);
    if (!text) throw new Error(`Caption ${k + 1} is empty${raw ? " without its emoji" : ""}.`);
    if (text.length > 90) throw new Error(`Caption ${k + 1} is ${text.length} characters: keep on-screen text under 90 (it is read in a second or two).`);
    const s = r3(Math.max(0, c.start)), e = r3(Math.min(D, c.end)); if (!(e - s >= 0.4)) throw new Error(`Caption ${k + 1} ("${text}") needs at least 0.4 s on screen.`);
    const cps = text.length / (e - s); if (cps > 20 && c.animate !== "words") warnings.push(`Caption ${k + 1} ("${text.slice(0, 30)}") is on screen for ${(e - s).toFixed(1)} s: ${Math.round(cps)} characters a second is hard to read (aim under 17).`);
    return { text, start: s, end: e, style: c.style ?? "caption", position: c.position ?? (c.style === "hook" ? "middle" : c.style === "label" ? "top" : "bottom"), animate: c.animate ?? (c.style === "hook" ? "pop" : "fade"), from: "cut" };
  });
  for (let i = 0; i < caps.length; i++) for (let j = i + 1; j < caps.length; j++) {
    const A = caps[i], B = caps[j]; if (A.position === B.position && A.start < B.end - 0.05 && B.start < A.end - 0.05) throw new Error(`Captions ${i + 1} and ${j + 1} overlap in the same place (${A.position}, ${Math.max(A.start, B.start).toFixed(1)} s). Move one or change its timing.`);
  }
  const lyr = lyricCaptions(spec.song, start, D, spec.lyrics ?? "off");
  if (spec.lyrics && spec.lyrics !== "off" && !lyr.length) warnings.push("No lyric lines were heard clearly in this stretch of the song, so none are shown.");
  // lyrics give way to Cut's own bottom captions
  const lyrics = lyr.filter((l) => !caps.some((c) => c.position === "bottom" && c.start < l.end && l.start < c.end));
  if (lyrics.length < lyr.length) warnings.push(`${lyr.length - lyrics.length} lyric line(s) are hidden where your bottom captions are.`);
  const [width, height] = SIZE[spec.aspect ?? "9:16"];
  return { v: 2, song: spec.song, start, duration: r3(D), width, height, fps: 30, snap, look: { grade: spec.look?.grade ?? "natural", grain: !!spec.look?.grain, vignette: !!spec.look?.vignette }, lyrics: spec.lyrics ?? "off", shots, captions: [...caps, ...lyrics].sort((a, b) => a.start - b.start), warnings };
}
function clamp(x: number) { return Math.max(0, Math.min(1, Number(x) || 0)); }

/** An edit card from before (clips laid end to end) as a plan. */
export function fromOld(p: any): Plan {
  return makePlan({ song: p.song, start: p.start, duration: p.duration, aspect: p.width > p.height ? "16:9" : p.width === p.height ? "1:1" : "9:16", snap: "off", shots: p.clips.map((c: any) => ({ asset: c.asset, in: c.in, until: c.at + (c.out - c.in), note: c.note })) });
}

/** A short, readable account of a plan, for the Dot and the card. */
export function describe(p: Plan) {
  const t = (x: number) => x.toFixed(2);
  return [
    `${p.duration.toFixed(2)} s, ${p.width}x${p.height}, song ${t(p.start)}–${t(p.start + p.duration)} s, ${p.look.grade} grade${p.look.grain ? ", grain" : ""}${p.look.vignette ? ", vignette" : ""}.`,
    ...p.shots.map((s, k) => `Shot ${k + 1} ${t(s.at)}–${t(s.end)}: ${db.assets[s.asset]?.name} ${t(s.in)}–${t(s.out)} s${s.speed !== 1 ? ` at ${s.speed}x` : ""}, ${s.move}${k ? `, in by ${s.transition}` : ""}${s.sound ? `, own sound ${Math.round(s.sound * 100)}%` : ""}`),
    ...p.captions.map((c) => `Text ${t(c.start)}–${t(c.end)} ${c.style}/${c.position}: "${c.text}"${c.sub ? ` / "${c.sub}"` : ""}`),
    ...p.warnings.map((w) => `Note: ${w}`),
  ].join("\n");
}
