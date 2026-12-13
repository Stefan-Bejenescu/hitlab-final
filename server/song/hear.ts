// Listening: an audio model hears the song (Gemini, through the Antigravity CLI, which takes audio files) and says what it
// hears — feel, sections, lyrics and their meaning, the moments worth using — against the measurements, so its times and
// sections line up with real bar lines. Claude cannot hear; this is the only stage that does.
// The CLI runs sandboxed in an empty temporary folder holding only the clip, with one permission: reading files there.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env, FFMPEG } from "../env.ts";
import { agyBin, agyEnv } from "../agent/cli.ts";

const MODELS = (env("LISTEN_MODEL") || "gemini-4-neon-medium,gemini-4-neon-low").split(",").map((s) => s.trim()).filter(Boolean);
const SETTINGS = JSON.stringify({ toolPermission: "request-review", allowNonWorkspaceAccess: false, useG1Credits: false,
  permissions: { allow: ["read_file(*)"], deny: ["command(*)", "write_file(*)", "read_url(*)", "execute_url(*)", "mcp(*)"] } });

const str = { type: "string" }, num = { type: "number" }, bool = { type: "boolean" }, strs = { type: "array", items: str };
const obj = (properties: Record<string, any>, required = Object.keys(properties)) => ({ type: "object", properties, required });
const arr = (items: any) => ({ type: "array", items });
const SECTION_LABELS = ["intro", "verse", "pre-chorus", "chorus", "post-chorus", "bridge", "breakdown", "drop", "instrumental", "outro"];
const MOMENT_KINDS = ["hook", "drop", "build", "transition", "loop", "vocal", "intro", "outro"];

export const HEARD_SCHEMA = obj({
  identity: obj({ label: str, tagline: str, description: str }),
  genres: arr(obj({ name: str, why: str })),
  characteristics: obj({ pace: obj({ label: str, detail: str }), vocals: obj({ label: str, detail: str }), production: obj({ label: str, detail: str }) }),
  mood: strs, emotionalArc: str,
  emotions: arr(obj({ word: str, meaning: str, evidence: str, start: num, end: num })),
  theme: obj({ statement: str, perspective: str, whoUnderstands: str }),
  lyrics: obj({
    languages: strs, meaning: str,
    lines: arr(obj({ start: num, end: num, text: str, translation: str, clarity: { type: "string", enum: ["clear", "probable", "unclear"] } })),
    hookLines: arr(obj({ text: str, translation: str, why: str, landsWithoutTranslation: bool })),
  }),
  sections: arr(obj({ start: num, end: num, label: { type: "string", enum: SECTION_LABELS }, feel: str, energy: num, lyricMeaning: str, delivery: str, instrumentation: str, contrast: str, goodFor: str })),
  moments: arr(obj({ title: str, kind: { type: "string", enum: MOMENT_KINDS }, start: num, end: num, contour: str, character: str, feeling: str,
    cutPoints: arr(obj({ time: num, what: str })), suits: strs, participation: str, effort: { type: "string", enum: ["low", "medium", "high"] }, loopable: bool, standalone: bool })),
  scenes: arr(obj({ name: str, why: str })),
  lifeMoments: arr(obj({ title: str, description: str, start: num, end: num })),
  visualWorlds: arr(obj({ name: str, aesthetic: str, environments: strs, communities: strs, cues: strs })),
  soundsLike: arr(obj({ title: str, artist: str, why: str })),
  unsure: strs,
});
export type Heard = any;

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
function measuresForPrompt(m: any) {
  const bars = (m.downbeats ?? []).map((d: number) => d.toFixed(2)).join(", ");
  return [
    `Duration ${m.duration.toFixed(1)} s. Tempo ${m.bpm.toFixed(1)} BPM; a bar lasts ${m.barSeconds.toFixed(2)} s. Bar lines (seconds): ${bars}.`,
    `Measured sections (repetition letters: the same letter means the music repeats; energy 0–1 within this song; vocals = share of bars with singing): ${m.sections.map((s: any) => `${s.label} ${s.start.toFixed(1)}–${s.end.toFixed(1)} energy ${s.energy}${s.vocals != null ? ` vocals ${s.vocals}` : ""}`).join("; ")}.`,
    m.drops?.length ? `Energy jumps on a bar line at: ${m.drops.map((d: any) => d.time.toFixed(1)).join(", ")} s, each after rising bars (${m.buildups.map((b: any) => `${b.start.toFixed(1)}–${b.end.toFixed(1)}`).join(", ")}).` : "No marked energy jumps were measured.",
    `Energy contour by bar (0–9): ${(m.barEnergy ?? []).map((x: number) => Math.round(x * 9)).join("")}. Overall it ${m.energyArc}.`,
    m.lyrics?.lines?.length ? `Machine transcript of the separated vocals (language ${m.lyrics.language}, rough; correct it by ear):\n${m.lyrics.lines.map((l: any) => `${l.start.toFixed(1)}–${l.end.toFixed(1)} ${l.text}`).join("\n")}` : "The machine transcript found no clear words.",
  ].join("\n");
}

function prompt(file: string, m: any, title: string, artist?: string) {
  return `Use read_file on \`${file}\` in the current directory and listen to the whole recording, "${title}"${artist ? ` by ${artist}` : ""}, closely, start to end. Describe only what you hear in it; leave out what you know about the artist from elsewhere.

Measurements made by software, for reference. They are accurate for time; use them to place what you hear:
${measuresForPrompt(m)}

Answer in the JSON schema. Rules:
- All times are seconds into this file. Start and end sections and moments on the bar lines above (the nearest one).
- sections: contiguous from 0 to ${m.duration.toFixed(1)}, usually 5 to 10 of them; the measured sections are a starting point, split or merge them where your ears say so. For each: what it feels like, its energy (0–1 within this song), what the words in it mean, how the voice delivers them, the instruments, how it contrasts with the section before, and what it is good for in a short vertical video.
- lyrics.lines: the sung words as you hear them, line by line with times, correcting the transcript; translate each line to English. clarity "clear" only when you can make the words out with confidence; never invent lines you cannot hear. hookLines: the lines that carry the song, and whether they land for people who do not speak the language (a chant, a name, a short phrase).
- theme.whoUnderstands: who can follow the words, and what everyone else takes from the song anyway.
- moments: the 4 to 6 stretches most worth using for short videos (the hook, a drop, a build that pays off, a clean loop, a transition point, a vocal moment), each with its contour (how it moves), its musical character, the feeling it gives, the exact cut points (times where a cut, a reveal or a move lands, and what happens in the music there), what kinds of video it suits, what a person filming would do with it, how hard that is, whether it loops cleanly and whether it works on its own.
- emotions, scenes, lifeMoments and visualWorlds come from the sound and the words together: what this music makes people feel, where it gets played, which moments of life it fits and what it looks like.
- soundsLike: 3 to 5 released songs it sounds close to, by title and artist, with what they share.
- unsure: anything you could not tell with confidence.`;
}

function compact(src: string, out: string, start?: number, end?: number) {
  const args = ["-y", "-v", "error", ...(start != null ? ["-ss", String(start)] : []), ...(end != null && start != null ? ["-t", String(end - start)] : []), "-i", src, "-ac", "1", "-ar", "24000", "-b:a", "64k", out];
  return new Promise<void>((ok, no) => { const p = spawn(FFMPEG, args, { windowsHide: true }); p.on("error", no); p.on("close", (c) => (c === 0 ? ok() : no(new Error("FFmpeg could not prepare the audio.")))); });
}

function runAgy(cwd: string, model: string, text: string, schema: any | null, signal?: AbortSignal, timeoutMs = 8 * 60000): Promise<any> {
  const bin = agyBin(), [cmd, pre] = /\.(m?js|ts)$/.test(bin) ? [process.execPath, [bin]] : [bin, [] as string[]];
  const effort = /-(low|medium|high)$/.exec(model)?.[1] ?? "medium";
  const args = [...pre, "--model", model, "--effort", effort, "--output-format", "json", "--sandbox", "--disable-slash-commands", "--settings", SETTINGS];
  if (schema) { writeFileSync(join(cwd, "schema.json"), JSON.stringify(schema)); args.push("--json-schema", join(cwd, "schema.json")); }
  args.push("-p", text);
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { cwd, env: agyEnv(), windowsHide: true, signal });
    let out = "", err = "";
    const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
    p.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-2000)));
    p.on("error", (e: any) => { clearTimeout(t); no(e.name === "AbortError" ? e : new Error("The Antigravity CLI (agy) was not found. Install it and sign in with Google to let Hitlab listen to songs.")); });
    p.on("close", () => {
      clearTimeout(t);
      let j: any; try { j = JSON.parse(out.trim().split("\n").filter(Boolean).at(-1) ?? ""); } catch { return no(new Error(/log ?in|auth|sign in/i.test(err) ? "Antigravity is not signed in. Run agy in a terminal and sign in with Google." : `Listening gave no answer. ${err.trim().split("\n").at(-1) ?? ""}`.trim())); }
      if (!/^success$/i.test(String(j.status))) return no(new Error(`Listening failed: ${String(j.error?.message ?? j.error ?? j.response ?? j.status).slice(0, 240)}`));
      ok(j);
    });
  });
}
function payload(j: any) {
  if (j.structured_output && typeof j.structured_output === "object") return j.structured_output;
  const t = String(j.response ?? "").trim();
  for (const s of [t, ...[...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]).reverse(), t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)]) { try { const v = JSON.parse(s); if (v && typeof v === "object") return v; } catch { /* next */ } }
  throw new Error("Listening returned no readable result.");
}

async function withModels<T>(f: (model: string) => Promise<T>) {
  let last: any;
  for (const m of MODELS) { try { return await f(m); } catch (e: any) { if (e?.name === "AbortError") throw e; last = e; if (!/model|not (found|available|supported)|unknown/i.test(String(e.message))) throw e; } }
  throw last;
}

/** The whole song, heard against its measurements. */
export async function hear(file: string, m: any, o: { title: string; artist?: string; signal?: AbortSignal }): Promise<Heard> {
  const ws = mkdtempSync(join(tmpdir(), "hitlab-listen-"));
  try {
    await compact(file, join(ws, "track.mp3"));
    const j = await withModels((model) => runAgy(ws, model, prompt("track.mp3", m, o.title, o.artist), HEARD_SCHEMA, o.signal));
    const h = payload(j); h._model = j.model ?? MODELS[0]; return h;
  } finally { rmSync(ws, { recursive: true, force: true }); }
}

/** One stretch of the song, with a question about it: for a Dot that wants to hear a moment for itself. */
export async function hearClip(file: string, start: number, end: number, question: string, o: { title: string; context?: string; signal?: AbortSignal }): Promise<string> {
  const ws = mkdtempSync(join(tmpdir(), "hitlab-clip-"));
  try {
    await compact(file, join(ws, "clip.mp3"), start, end);
    const text = `Use read_file on \`clip.mp3\` in the current directory and listen to it closely. It is ${fmt(start)}–${fmt(end)} of "${o.title}" (times in it start at 0, which is ${start.toFixed(2)} s into the song).${o.context ? `\nContext: ${o.context}` : ""}\nAnswer this from what you hear, plainly, in under 200 words, with times as seconds into the song: ${question}`;
    const j = await withModels((model) => runAgy(ws, model, text, null, o.signal, 4 * 60000));
    return String(j.response ?? "").replace(/\[([^\]]+)\]\(file:[^)]+\)/g, "$1").trim();
  } finally { rmSync(ws, { recursive: true, force: true }); }
}
