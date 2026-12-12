// Media work on this computer: song analysis (librosa), footage analysis (OpenCV), frame sheets, sync and rendering (FFmpeg).
// Every result is cached on the asset, so asking twice costs nothing.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DATA, FFMPEG, FFPROBE, FILES, PYTHON, ROOT } from "./env.ts";
import { db, putAsset, uid, type Asset } from "./store.ts";
import { songDna } from "./knowledge/dna.ts";

function run(cmd: string, args: string[], o: { signal?: AbortSignal; onLine?: (l: string) => void; timeout?: number } = {}): Promise<string> {
  return new Promise((ok, no) => {
    if (!existsSync(cmd)) return no(new Error(`${cmd.split(/[\\/]/).pop()} was not found at ${cmd}. Set its path in .env.`));
    const p = spawn(cmd, args, { windowsHide: true, signal: o.signal });
    let out = "", err = "", buf = "";
    const t = setTimeout(() => p.kill(), o.timeout ?? 10 * 60000);
    p.stdout.setEncoding("utf8").on("data", (d: string) => { out += d; if (o.onLine) { buf += d; for (let k = buf.indexOf("\n"); k >= 0; k = buf.indexOf("\n")) { o.onLine(buf.slice(0, k)); buf = buf.slice(k + 1); } } });
    p.stderr.setEncoding("utf8").on("data", (d: string) => { err = (err + d).slice(-3000); });
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", (code) => { clearTimeout(t); code === 0 ? ok(out) : no(new Error((err.trim().split("\n").filter((l) => !/Warning|warn\(/i.test(l)).at(-1) || `exited with ${code}`).slice(0, 300))); });
  });
}
const python = (script: string, args: string[], o: Parameters<typeof run>[2] = {}) => run(PYTHON, [join(ROOT, "python", script), ...args], o);
const lastJson = (out: string) => { const l = out.trim().split("\n").filter(Boolean); for (let i = l.length - 1; i >= 0; i--) { try { return JSON.parse(l[i]); } catch { /* not json */ } } throw new Error("The analysis gave no result."); };
const fileOf = (a: Asset) => { const f = join(FILES, a.id); if (!existsSync(f)) throw new Error(`The file for ${a.name} is not on this computer yet.`); return f; };

/** Tempo, beats, sections, energy, drops and hook candidates. Cached on the asset. */
export async function analyzeSong(a: Asset, signal?: AbortSignal) {
  if (a.kind !== "audio") throw new Error(`${a.name} is not audio.`);
  if (a.analysis?.v === 2) return withDnaTempo(a);
  const r = JSON.parse(await python("analyze_audio.py", [fileOf(a)], { signal }));
  const analysis = { v: 2, bpm: r.bpm, duration: r.duration, sections: r.sections, drops: r.drops, buildups: r.buildups, hooks: r.hooks, downbeats: r.downbeats, energy: r.energy, energyHop: r.energyHop, method: r.method };
  a.analysis = analysis; if (r.hooks?.[0]) a.hook = r.hooks[0].start; putAsset(a);
  return withDnaTempo(a);
}

/** Tempo trackers often lock onto a related tempo (144 for a song at 108). When the song has a Song DNA, its beat tracking,
 *  which agrees with how the song was heard, sets the tempo and the bar grid; section bounds and hook windows snap to it. */
/** Applies it to every measured song, so the board and the song cards show the right tempo too. */
export const fixTempos = () => { for (const a of Object.values(db.assets)) if (a.kind === "audio" && a.analysis?.v === 2) withDnaTempo(a); };
function withDnaTempo(a: Asset) {
  const x = a.analysis, T = (songDna(a.id) as any)?.temporal;
  if (!x || x.tempoFrom === "song-dna" || !T?.bpm || !(T.downbeats?.length > 4) || Math.abs(T.bpm - x.bpm) / T.bpm < 0.03) return x;
  const D: number[] = T.downbeats, bar = 240 / T.bpm, dur = x.duration, r = (t: number) => +t.toFixed(3);
  const snap = (t: number) => D.reduce((b, d) => (Math.abs(d - t) < Math.abs(b - t) ? d : b), D[0]);
  const fixed = {
    ...x, bpm: +T.bpm.toFixed(2), downbeats: D, tempoFrom: "song-dna", measuredBpm: x.bpm,
    sections: x.sections.map((q: any, i: number) => ({ ...q, start: i === 0 ? q.start : r(snap(q.start)), end: i === x.sections.length - 1 ? q.end : r(snap(q.end)) })).filter((q: any) => q.end - q.start > bar / 2),
    hooks: x.hooks.map((h: any) => { const st = snap(h.start); return { ...h, start: r(st), end: r(Math.min(dur, st + 8 * bar)) }; }),
    method: `${x.method}; tempo and bars from the Song DNA's beat tracking (the tracker had ${x.bpm} BPM)`,
  };
  a.analysis = fixed; if (fixed.hooks?.[0]) a.hook = fixed.hooks[0].start; putAsset(a);
  return fixed;
}

/** Shots, motion, camera, light and sharpness for a video. Cached on the asset. */
export async function analyzeFootage(a: Asset, signal?: AbortSignal) {
  if (a.kind !== "video") throw new Error(`${a.name} is not a video.`);
  if (a.footage) return a.footage;
  const dir = join(DATA, "cache", "shots"); mkdirSync(dir, { recursive: true });
  const r = lastJson(await python("analyze_footage.py", [fileOf(a), dir, a.id], { signal })).result;
  a.footage = { width: r.width, height: r.height, fps: r.fps, duration: r.duration, shots: r.shots.map((s: any) => ({ id: s.id, start: s.start, end: s.end, camera: s.camera, motion: s.motion, brightness: s.brightness, sharpness: s.sharpness, peak: s.peak, warnings: s.warnings })) };
  putAsset(a); return a.footage;
}

/** One JPEG with frames from across the clip, labelled with their times, for a Dot to look at. */
export async function frameSheet(a: Asset, n = 8, signal?: AbortSignal): Promise<{ jpeg: Buffer; times: number[] }> {
  const f = fileOf(a);
  if (a.kind === "image") return { jpeg: await scaled(f, signal), times: [] };
  const dur = a.dur || (await probe(f)).duration || 10, times = Array.from({ length: n }, (_, i) => +((dur * (i + 0.5)) / n).toFixed(2));
  const out = join(DATA, "cache", `${a.id}-sheet.jpg`);
  if (!existsSync(out) || statSync(out).size < 1000) {
    const cols = 4, rows = Math.ceil(n / cols), fps = n / dur;
    await run(FFMPEG, ["-y", "-v", "error", "-i", f, "-vf", `fps=${fps.toFixed(5)},scale=320:-2,drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.5,tile=${cols}x${rows}`, "-frames:v", "1", "-q:v", "4", out], { signal, timeout: 120000 })
      .catch(() => run(FFMPEG, ["-y", "-v", "error", "-i", f, "-vf", `fps=${fps.toFixed(5)},scale=320:-2,tile=${cols}x${rows}`, "-frames:v", "1", "-q:v", "4", out], { signal, timeout: 120000 }));
  }
  return { jpeg: readFileSync(out), times };
}
async function scaled(f: string, signal?: AbortSignal) {
  const out = join(DATA, "cache", `img-${uid()}.jpg`);
  await run(FFMPEG, ["-y", "-v", "error", "-i", f, "-vf", "scale='min(1280,iw)':-2", "-q:v", "4", out], { signal, timeout: 60000 });
  return readFileSync(out);
}
export async function probe(f: string) {
  const j = JSON.parse(await run(FFPROBE, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", f], { timeout: 30000 }));
  const v = j.streams?.find((s: any) => s.codec_type === "video"), au = j.streams?.find((s: any) => s.codec_type === "audio");
  return { duration: Number(j.format?.duration) || 0, width: v?.width, height: v?.height, hasAudio: !!au };
}

/** Where in the song a take filmed to playback starts, from the take's own audio. */
export async function syncOffset(song: Asset, video: Asset, signal?: AbortSignal) {
  const key = `sync:${song.id}`; if (video[key]) return video[key];
  const r = lastJson(await python("sync_offset.py", [fileOf(song), fileOf(video), FFMPEG, FFPROBE], { signal })).result;
  video[key] = r; putAsset(video); return r;
}

export interface Clip { asset: string; in: number; out: number; note?: string }
export interface EditPlan { song: string; start: number; duration: number; clips: (Clip & { at: number })[]; width: number; height: number }
/** Checks a cut list against the files and lays the clips end to end. Throws with a reason the Dot can fix. */
export function planEdit(o: { song: string; start: number; clips: Clip[]; aspect?: "9:16" | "1:1" | "16:9" }): EditPlan {
  const song = db.assets[o.song]; if (!song || song.kind !== "audio") throw new Error("song must be the id of an audio asset on this board.");
  if (!o.clips.length) throw new Error("An edit needs at least one clip.");
  let at = 0; const clips = o.clips.map((c, k) => {
    const a = db.assets[c.asset]; if (!a || (a.kind !== "video" && a.kind !== "image")) throw new Error(`Clip ${k + 1}: ${c.asset} is not a video or image asset.`);
    const len = c.out - c.in; if (!(len >= 0.2)) throw new Error(`Clip ${k + 1}: out must be at least 0.2 s after in.`);
    if (a.kind === "video" && a.dur && c.out > a.dur + 0.05) throw new Error(`Clip ${k + 1}: ${a.name} is only ${a.dur.toFixed(2)} s long.`);
    const r = { ...c, at: +at.toFixed(3) }; at += len; return r;
  });
  if (o.start < 0 || (song.dur && o.start + at > song.dur + 0.05)) throw new Error(`The edit runs past the end of the song (${song.dur?.toFixed(1)} s).`);
  const [w, h] = { "9:16": [1080, 1920], "1:1": [1080, 1080], "16:9": [1920, 1080] }[o.aspect ?? "9:16"];
  return { song: o.song, start: o.start, duration: +at.toFixed(3), clips, width: w, height: h };
}

/** Renders an edit: every clip cropped to fill the frame, joined, with the song underneath. Returns the new video asset. */
export async function render(plan: EditPlan, title: string, signal?: AbortSignal): Promise<Asset> {
  const { width: W, height: H } = plan, inputs: string[] = [], chains: string[] = [];
  plan.clips.forEach((c, k) => {
    const a = db.assets[c.asset], len = (c.out - c.in).toFixed(3);
    if (a.kind === "image") inputs.push("-loop", "1", "-t", len, "-i", fileOf(a));
    else inputs.push("-ss", c.in.toFixed(3), "-t", len, "-i", fileOf(a));
    chains.push(`[${k}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,format=yuv420p,setsar=1,trim=duration=${len},setpts=PTS-STARTPTS[v${k}]`);
  });
  const song = db.assets[plan.song], n = plan.clips.length;
  inputs.push("-ss", plan.start.toFixed(3), "-t", plan.duration.toFixed(3), "-i", fileOf(song));
  const filter = `${chains.join(";")};${plan.clips.map((_, k) => `[v${k}]`).join("")}concat=n=${n}:v=1:a=0[v];[${n}:a]afade=t=out:st=${Math.max(0, plan.duration - 0.4).toFixed(3)}:d=0.4[a]`;
  const id = uid(), out = join(FILES, id);
  await run(FFMPEG, ["-y", "-v", "error", ...inputs, "-filter_complex", filter, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-f", "mp4", out], { signal, timeout: 15 * 60000 });
  const asset: Asset = { id, kind: "video", name: title, type: "video/mp4", made: Date.now(), dur: plan.duration, w: W, h: H, rendered: true };
  // a poster frame for the card
  try { const th = join(DATA, "cache", `${id}.jpg`); await run(FFMPEG, ["-y", "-v", "error", "-ss", "0.5", "-i", out, "-frames:v", "1", "-vf", "scale=360:-2", th], { timeout: 30000 }); asset.thumb = "data:image/jpeg;base64," + readFileSync(th).toString("base64"); } catch { /* no poster */ }
  putAsset(asset); return asset;
}
