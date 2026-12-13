// Renders an edit plan with FFmpeg, in one pass:
//   each shot   trimmed, sped, scaled to fill the frame around its focus point, with its camera move (push, pull, punch, drift)
//   joins       cuts, flashes and dips on the cut, dissolves and whips centred on it (the cut point stays on the beat)
//   the picture graded (one of six looks), lightly sharpened, optional vignette and grain, captions burned in (libass)
//   the sound   the song from the edit's start, any shot's own sound mixed in, levelled to -14 LUFS for the platforms
// Output: H.264 High / AAC 48 kHz MP4, 30 fps, fast start.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DATA, FFMPEG, FILES } from "../env.ts";
import { db, putAsset, uid, type Asset } from "../store.ts";
import { fileOf, probe, run } from "../media.ts";
import { ass, FONTS } from "./captions.ts";
import type { Plan } from "./plan.ts";

const f3 = (x: number) => x.toFixed(3);
const GRADE: Record<string, string> = {
  natural: "eq=contrast=1.04:saturation=1.06",
  warm: "eq=contrast=1.05:saturation=1.08,colorbalance=rm=0.05:gm=0.01:bm=-0.05:rh=0.03:bh=-0.03",
  cool: "eq=contrast=1.05:saturation=1.02,colorbalance=rm=-0.04:bm=0.05:bh=0.03",
  punchy: "eq=contrast=1.11:saturation=1.22:gamma=0.98",
  film: "eq=contrast=1.06:saturation=0.88,colorbalance=rs=-0.03:bs=0.04:rh=0.04:bh=-0.04",
  mono: "hue=s=0,eq=contrast=1.12",
};
const XFADE: Record<string, string> = { dissolve: "fade", whip: "smoothleft" };

export async function renderPlan(p: Plan, title: string, o: { signal?: AbortSignal; onStep?: (s: string) => void } = {}): Promise<Asset> {
  const W = p.width, H = p.height, n = p.shots.length, tmp = mkdtempSync(join(tmpdir(), "hitlab-edit-"));
  try {
    o.onStep?.("Preparing the shots");
    const info = await Promise.all(p.shots.map((s) => probe(fileOf(db.assets[s.asset]))));
    // a transition overlaps two shots by d: d/2 more of each, where the clips have it
    const d = p.shots.map((s, k) => {
      if (!k || !s.tdur) return 0; let x = s.tdur; const a = p.shots[k - 1], A = db.assets[a.asset], B = db.assets[s.asset];
      if (B.kind === "video") x = Math.min(x, (2 * s.in) / s.speed);
      if (A.kind === "video") x = Math.min(x, (2 * ((info[k - 1].duration || A.dur || a.out) - a.out)) / a.speed);
      return x >= 0.1 ? x : 0;
    });
    const inputs: string[] = [], chains: string[] = [], audio: string[] = [];
    p.shots.forEach((s, k) => {
      const a = db.assets[s.asset], head = d[k] / 2, tail = (d[k + 1] ?? 0) / 2, slot = s.end - s.at, len = slot + head + tail;
      if (a.kind === "image") inputs.push("-loop", "1", "-framerate", "30", "-t", f3(len + 0.1), "-i", fileOf(a));
      else inputs.push("-ss", f3(Math.max(0, s.in - head * s.speed)), "-t", f3(len * s.speed + 0.1), "-i", fileOf(a));
      const iw = info[k].width || a.w || W, ih = info[k].height || a.h || H, cover = Math.max(W / iw, H / ih);
      const bw = iw * cover, bh = ih * cover, fx = s.focus.x, fy = s.focus.y, L = f3(len);
      const zoom = { still: "1", punch: "1.12", push: `(1+0.08*t/${L})`, pull: `(1.08-0.08*t/${L})`, drift: "1.08" }[s.move];
      const sc = /t/.test(zoom) ? `scale=w='2*trunc(${bw.toFixed(1)}*${zoom}/2+1)':h='2*trunc(${bh.toFixed(1)}*${zoom}/2+1)':eval=frame:flags=bicubic`
        : `scale=${2 * Math.ceil((bw * Number(zoom)) / 2)}:${2 * Math.ceil((bh * Number(zoom)) / 2)}:flags=lanczos`;
      const x = s.move === "drift" ? `(iw-${W})*min(1,max(0,${fx - 0.06}+0.12*t/${L}))` : `(iw-${W})*${fx}`;
      const fades = [s.transition === "flash" ? "fade=t=in:st=0:d=0.16:color=white" : "", s.transition === "dip" ? "fade=t=in:st=0:d=0.14" : "", p.shots[k + 1]?.transition === "dip" ? `fade=t=out:st=${f3(len - 0.14)}:d=0.14` : ""].filter(Boolean);
      chains.push(`[${k}:v]setpts=(PTS-STARTPTS)/${s.speed},fps=30,${sc},crop=${W}:${H}:'${x}':'(ih-${H})*${fy}',setsar=1,format=yuv420p,trim=duration=${L},setpts=PTS-STARTPTS,settb=1/30${fades.length ? "," + fades.join(",") : ""}[v${k}]`);
      if (s.sound > 0 && info[k].hasAudio) audio.push(`[${k}:a]atrim=start=${f3(head)}:duration=${f3(slot)},asetpts=PTS-STARTPTS,aresample=48000,volume=${s.sound.toFixed(2)},adelay=${Math.round(s.at * 1000)}:all=1[s${k}]`);
    });
    // join: a cut concatenates, a dissolve or whip crossfades centred on the cut point
    let acc = "v0", accLen = p.shots[0].end - p.shots[0].at + (d[1] ?? 0) / 2;
    for (let k = 1; k < n; k++) {
      const s = p.shots[k], len = s.end - s.at + d[k] / 2 + (d[k + 1] ?? 0) / 2, out = `j${k}`;
      if (d[k]) chains.push(`[${acc}][v${k}]xfade=transition=${XFADE[s.transition] ?? "fade"}:duration=${f3(d[k])}:offset=${f3(accLen - d[k])}[${out}]`);
      else chains.push(`[${acc}][v${k}]concat=n=2:v=1:a=0,settb=1/30[${out}]`);
      accLen = accLen + len - d[k]; acc = out;
    }
    // the picture as a whole: grade, sharpen, vignette, grain, captions
    const post = [GRADE[p.look.grade] ?? GRADE.natural, "unsharp=5:5:0.35:5:5:0", p.look.vignette ? "vignette=PI/5.5" : "", p.look.grain ? "noise=alls=7:allf=t+u" : ""].filter(Boolean);
    if (p.captions.length) {
      writeFileSync(join(tmp, "captions.ass"), ass(p), "utf8"); mkdirSync(join(tmp, "fonts"));
      for (const f of FONTS) { const src = join(process.env.WINDIR || "C:/Windows", "Fonts", f); if (existsSync(src)) copyFileSync(src, join(tmp, "fonts", f)); }
      post.push("subtitles=captions.ass:fontsdir=fonts");
    }
    chains.push(`[${acc}]${post.join(",")},trim=duration=${f3(p.duration)},format=yuv420p[vout]`);
    // the sound
    const song = db.assets[p.song];
    inputs.push("-ss", f3(p.start), "-t", f3(p.duration + 0.05), "-i", fileOf(song));
    const fadeOut = Math.min(0.35, p.duration / 4);
    chains.push(`[${n}:a]aresample=48000,afade=t=in:d=0.02,afade=t=out:st=${f3(p.duration - fadeOut)}:d=${f3(fadeOut)}[song]`, ...audio);
    const mix = audio.length ? `[song]${audio.map((x) => x.slice(x.lastIndexOf("["))).join("")}amix=inputs=${audio.length + 1}:normalize=0:duration=first,` : "[song]";
    chains.push(`${mix}loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);
    writeFileSync(join(tmp, "graph.txt"), chains.join(";\n"));
    if (process.env.HITLAB_KEEP_EDIT) writeFileSync(join(tmp, "args.json"), JSON.stringify(inputs));
    o.onStep?.("Rendering");
    const id = uid(), out = join(FILES, id);
    await run(FFMPEG, ["-y", "-v", "error", ...inputs, "-/filter_complex", "graph.txt", "-map", "[vout]", "-map", "[aout]", "-t", f3(p.duration),
      "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-maxrate", "10M", "-bufsize", "20M", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", "30", "-g", "60",
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-f", "mp4", out], { signal: o.signal, timeout: 20 * 60000, cwd: tmp });
    const asset: Asset = { id, kind: "video", name: title, type: "video/mp4", made: Date.now(), dur: p.duration, w: W, h: H, rendered: true };
    try { const th = join(DATA, "cache", `${id}.jpg`); await run(FFMPEG, ["-y", "-v", "error", "-ss", f3(Math.min(p.duration / 3, 2)), "-i", out, "-frames:v", "1", "-vf", "scale=360:-2", th], { timeout: 30000 }); asset.thumb = "data:image/jpeg;base64," + readFileSync(th).toString("base64"); } catch { /* no poster */ }
    putAsset(asset); return asset;
  } finally { if (!process.env.HITLAB_KEEP_EDIT) rmSync(tmp, { recursive: true, force: true }); else console.log("[edit] kept", tmp); }
}

/** Frames from a rendered edit for Cut to check: the middle of every shot, and every caption while it is on screen. */
export async function reviewSheet(video: Asset, p: Plan, signal?: AbortSignal) {
  let marks = [...p.shots.map((s, k) => ({ t: (s.at + s.end) / 2, what: `shot ${k + 1}` })), ...p.captions.filter((c) => c.from === "cut").map((c) => ({ t: Math.min(c.end - 0.05, c.start + Math.max(0.45, (c.end - c.start) / 2)), what: `"${c.text.slice(0, 40)}"` }))]
    .sort((a, b) => a.t - b.t).filter((m, i, l) => !i || m.t - l[i - 1].t > 0.25);
  // at most 16 frames, spread across the whole video (a fast cut has many short shots; the ending matters most)
  while (marks.length > 16) { let k = 1, gap = Infinity; for (let i = 1; i < marks.length - 1; i++) { const g = marks[i + 1].t - marks[i - 1].t; if (g < gap) { gap = g; k = i; } } marks.splice(k, 1); }
  const tmp = mkdtempSync(join(tmpdir(), "hitlab-review-"));
  try {
    const cols = Math.min(4, marks.length), rows = Math.ceil(marks.length / cols), w = p.width > p.height ? 480 : 270;
    const sel = marks.map((m) => `lt(prev_t\\,${f3(m.t)})*gte(t\\,${f3(m.t)})`).join("+");
    await run(FFMPEG, ["-y", "-v", "error", "-i", fileOf(video), "-vf", `select='${sel}',scale=${w}:-2,drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.55,tile=${cols}x${rows}:padding=4`, "-frames:v", "1", "-q:v", "4", "sheet.jpg"], { signal, timeout: 120000, cwd: tmp });
    return { jpeg: readFileSync(join(tmp, "sheet.jpg")), marks };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
