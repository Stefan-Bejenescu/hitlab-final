// What an editor needs before cutting, in one read: the script (from the Idea card), the song stretch with its beat grid,
// sections, moments and lyrics (as video times), and the footage with what is known about each clip.
import { db, type Board, type Item } from "../store.ts";
import { songDna } from "../knowledge/dna.ts";
import { describeIdea } from "../agent/ideas.ts";
import { grid } from "./plan.ts";

const r2 = (x: number) => Math.round(x * 100) / 100;

export function editBrief(b: Board, idea: Item | null, songId: string) {
  const blocks: any[] = idea?.blocks ?? [], script = blocks.find((x) => x.type === "script"), snippet = blocks.find((x) => x.type === "snippet"), shots = blocks.find((x) => x.type === "shots");
  const song = db.assets[songId], G = grid(songId);
  // the stretch: the script's own timing, else the idea's moment of the song, else the song's best hook window
  let start = script?.songStart ?? snippet?.start ?? song.analysis?.hooks?.[0]?.start ?? 0;
  let duration = script?.duration ?? (snippet ? snippet.end - snippet.start : 15);
  if (song.dur && start + duration > song.dur) duration = Math.max(1, song.dur - start);
  const end = start + duration, rel = (t: number) => r2(t - start), inside = (t: number) => t >= start - 0.01 && t <= end + 0.01;
  const d: any = songDna(songId), T = d?.temporal ?? {};
  const footage = b.items.filter((i) => (i.t === "vid" || i.t === "img") && db.assets[i.a]).map((i) => {
    const a = db.assets[i.a], f = a.footage;
    return {
      card: i.id, asset: a.id, name: a.name, kind: a.kind, duration: a.dur ? r2(a.dur) : undefined, size: a.w ? `${a.w}x${a.h}${a.h > a.w ? " (vertical)" : a.w > a.h ? " (horizontal: crop around a focus point)" : ""}` : undefined,
      note: i.note || "not looked at yet: footage_look it", synced: a[`sync:${songId}`]?.offset != null ? `filmed to the song: its first frame is ${a[`sync:${songId}`].offset} s into the song` : undefined,
      shots: f?.shots?.map((s: any) => `${r2(s.start)}–${r2(s.end)} ${s.camera ?? ""} motion ${s.motion ?? "?"}${s.warnings?.length ? ` (${s.warnings.join(", ")})` : ""}`.trim()),
    };
  });
  return {
    idea: idea ? { card: idea.id, title: idea.title, about: describeIdea(idea, true) } : null,
    script: script ? { objective: script.objective, aspect: script.aspect ?? "9:16", duration: script.duration, events: script.events.map((e: any) => ({ start: e.start, end: e.end, title: e.title, visual: e.visual, text: e.text, framing: e.framing, camera: e.camera, transition: e.transition, onTheBeat: e.sync })) } : null,
    shotList: shots?.shots?.map((s: any) => `${s.title}: ${s.action}${s.framing ? ` (${s.framing})` : ""}`),
    song: {
      asset: songId, name: song.name, start: r2(start), duration: r2(duration), bpm: G.bpm ? r2(G.bpm) : undefined, beatSeconds: G.bpm ? r2(60 / G.bpm) : undefined,
      note: "All times below are seconds into the video (0 = the song at `start`). Cuts snap to the nearest beat.",
      bars: G.bars.filter(inside).map(rel), beats: G.beats.filter(inside).map(rel),
      sections: (T.sections ?? []).filter((s: any) => s.end > start && s.start < end).map((s: any) => ({ label: s.label, from: rel(Math.max(start, s.start)), to: rel(Math.min(end, s.end)), energy: s.energy, feel: s.summary })),
      moments: (T.recommendedSnippets ?? []).filter((m: any) => m.end > start && m.start < end).map((m: any) => ({ title: m.title, from: rel(Math.max(start, m.start)), to: rel(Math.min(end, m.end)), feeling: m.emotionMeaning, cutOn: (m.syncCues ?? []).filter((c: any) => inside(c.time)).map((c: any) => `${rel(c.time)} ${c.description}`) })),
      lyrics: d?.version >= 7 ? (d.lyrics?.lines ?? []).filter((l: any) => l.end > start && l.start < end).map((l: any) => ({ from: rel(Math.max(start, l.start)), to: rel(Math.min(end, l.end)), text: l.text, translation: l.translation, clarity: l.clarity })) : undefined,
    },
    footage,
  };
}
