// Media work on this computer: song analysis (librosa), footage analysis (OpenCV), frame sheets, sync and rendering (FFmpeg).
// Every result is cached on the asset, so asking twice costs nothing.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DATA, FFMPEG, FFPROBE, FILES, PYTHON, ROOT } from "./env.ts";
import { db, putAsset, uid, type Asset } from "./store.ts";
import { measure, heardOf } from "./song/pipeline.ts";
import { analysisOf } from "./song/build.ts";

export function run(cmd: string, args: string[], o: { signal?: AbortSignal; onLine?: (l: string) => void; timeout?: number; cwd?: string } = {}): Promise<string> {
  return new Promise((ok, no) => {
    if (!existsSync(cmd)) return no(new Error(`${cmd.split(/[\\/]/).pop()} was not found at ${cmd}. Set its path in .env.`));
    const p = spawn(cmd, args, { windowsHide: true, signal: o.signal, cwd: o.cwd });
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
export const fileOf = (a: Asset) => { const f = join(FILES, a.id); if (!existsSync(f)) throw new Error(`The file for ${a.name} is not on this computer yet.`); return f; };

/** Tempo, bars, named sections, drops, builds and hook windows. Measured by the song pipeline (server/song), with the
 *  listening's section names and moments when the song has been listened to. Cached on the asset. */
export async function analyzeSong(a: Asset, signal?: AbortSignal) {
  if (a.kind !== "audio") throw new Error(`${a.name} is not audio.`);
  if (a.analysis?.v === 3) return a.analysis;
  const m = await measure(a, signal), heard = heardOf(a.id);
  a.analysis = analysisOf(m, heard); a.dur ||= m.duration; if (a.analysis.hooks?.[0]) a.hook = a.analysis.hooks[0].start; putAsset(a);
  return a.analysis;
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
  // phones store portrait video as landscape plus a rotation; FFmpeg turns it upright, so report the upright size
  const rot = Math.abs(Number(v?.side_data_list?.find((d: any) => d.rotation != null)?.rotation ?? v?.tags?.rotate ?? 0)) % 180 === 90;
  return { duration: Number(j.format?.duration) || 0, width: rot ? v?.height : v?.width, height: rot ? v?.width : v?.height, hasAudio: !!au };
}

/** Where in the song a take filmed to playback starts, from the take's own audio. */
export async function syncOffset(song: Asset, video: Asset, signal?: AbortSignal) {
  const key = `sync:${song.id}`; if (video[key]) return video[key];
  const r = lastJson(await python("sync_offset.py", [fileOf(song), fileOf(video), FFMPEG, FFPROBE], { signal })).result;
  video[key] = r; putAsset(video); return r;
}
