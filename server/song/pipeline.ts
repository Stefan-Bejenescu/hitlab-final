// The song pipeline: measure → listen → reconcile → remember. One job per song at a time, with progress for the page.
//
//   measure   python/measure_song.py (Beat This!, librosa, Demucs, faster-whisper): tempo, bars, energy, sections, vocals, a
//             rough transcript. Local, ~1 minute; cached.
//   listen    an audio model hears the whole song against those measurements (hear.ts); cached.
//   reconcile heard times on the measured bar grid (build.ts): the asset's analysis and the Song DNA.
//   remember  the song entity and its facts in the structured record (remember.ts); then Echo writes the song's wiki
//             article from it (the "listen" recipe) on the board the song came from.
// Without the listening model (no agy, not signed in), the song is still measured and transcribed, and says so.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { DATA, FFMPEG, FILES, env } from "../env.ts";
import { db, putAsset, type Asset } from "../store.ts";
import { emit } from "../events.ts";
import { hear } from "./hear.ts";
import { analysisOf, dnaOf } from "./build.ts";
import { remember, songEntity } from "./remember.ts";
import { kb } from "../knowledge/db.ts";

export const ML_PYTHON = env("MEDIA_ML_PYTHON") || "D:/hackstage-hitlab/services/audio-intelligence/.venv/Scripts/python.exe";
const DIR = join(DATA, "dna", "listen"), DNA = join(DATA, "dna", "song-dna");
const cache = (id: string, k: string) => join(DIR, `${id}.${k}.json`);
const load = (f: string) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; } catch { return null; } };
const save = (f: string, v: unknown) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, JSON.stringify(v)); };
const fileOf = (a: Asset) => { const f = join(FILES, a.id); if (!existsSync(f)) throw new Error(`The file for ${a.name} is not on this computer.`); return f; };

export interface Status { asset: string; state: "idle" | "running" | "done" | "failed"; step?: string; error?: string; heard?: boolean; at?: number }
const jobs = new Map<string, { status: Status; promise: Promise<Status> }>();
export function songStatus(asset: string): Status {
  const j = jobs.get(asset); if (j) return j.status;
  const d = load(join(DNA, `${asset}.json`));
  return d ? { asset, state: "done", heard: d.status === "complete" } : { asset, state: "idle" };
}

const STEPS: Record<string, string> = { decoding: "Reading the audio", beats: "Finding the beat and the bars", energy: "Measuring the energy", sections: "Finding the sections", "separating vocals": "Separating the vocals", "transcribing lyrics": "Transcribing the lyrics" };

/** Measurements only (cached): what song_analysis needs, without listening. */
export async function measure(a: Asset, signal?: AbortSignal, onStep?: (s: string) => void): Promise<any> {
  const hit = load(cache(a.id, "measure")); if (hit?.v === 3) return hit;
  const out = await new Promise<string>((ok, no) => {
    if (!existsSync(ML_PYTHON)) return no(new Error(`The audio models' Python was not found at ${ML_PYTHON}. Set MEDIA_ML_PYTHON in .env.`));
    const p = spawn(ML_PYTHON, [join(import.meta.dirname, "..", "..", "python", "measure_song.py"), fileOf(a), FFMPEG], { windowsHide: true, signal, env: { ...process.env, HF_HUB_OFFLINE: "1", PYTHONUTF8: "1", TRANSFORMERS_OFFLINE: "1" } });
    let buf = "", last = "", err = "";
    const t = setTimeout(() => p.kill(), 15 * 60000);
    p.stdout.setEncoding("utf8").on("data", (d: string) => { buf += d; for (let k = buf.indexOf("\n"); k >= 0; k = buf.indexOf("\n")) { const l = buf.slice(0, k); buf = buf.slice(k + 1); if (!l.trim()) continue; last = l; try { const j = JSON.parse(l); if (j.step) onStep?.(STEPS[j.step] ?? j.step); } catch { /* not json */ } } });
    p.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-3000)));
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", () => { clearTimeout(t); if (buf.trim()) last = buf.trim(); ok(last || err); });
  });
  let j: any; try { j = JSON.parse(out); } catch { throw new Error(`Measuring the song failed: ${out.trim().split("\n").at(-1)?.slice(0, 240)}`); }
  if (j.error || !j.result) throw new Error(`Measuring the song failed: ${j.error ?? "no result"}`);
  save(cache(a.id, "measure"), j.result); return j.result;
}

/** The cached listening of a song, if it has been listened to. */
export const heardOf = (id: string) => load(cache(id, "heard"));
const titleOf = (a: Asset) => a.name.replace(/^.*?\s[-–]\s/, "").trim() || a.name;

/** Runs the whole pipeline for a song (or joins the run already going). board: where the song is used (its artist; Echo's
 *  wiki article is written there). force: listen again even if a listening is cached. */
export function listenSong(assetId: string, o: { board?: string; force?: boolean; quiet?: boolean } = {}): Promise<Status> {
  const running = jobs.get(assetId); if (running && running.status.state === "running") return running.promise;
  const a = db.assets[assetId]; if (!a || a.kind !== "audio") throw new Error(`There is no song ${assetId}.`);
  const status: Status = { asset: assetId, state: "running", step: "Starting", at: Date.now() };
  const step = (s: string) => { status.step = s; emit({ type: "song.progress", asset: assetId, step: s }); };
  const promise = (async () => {
    try {
      const b = o.board ? db.boards[o.board] : Object.values(db.boards).find((x) => x.assets?.includes(assetId));
      const artist = b?.artist ? (kb().prepare("SELECT id, name FROM entity WHERE id=?").get(b.artist) as any) : null;
      const title = titleOf(a);
      if (o.force) { for (const k of ["heard"]) save(cache(assetId, k), null); }
      const m = await measure(a, undefined, step);
      a.analysis = analysisOf(m, null); a.dur ||= m.duration; putAsset(a);
      let h = o.force ? null : load(cache(assetId, "heard")), listenError: string | undefined;
      if (!h) {
        step("Listening to the song");
        try { h = await hear(fileOf(a), m, { title, artist: artist?.name }); save(cache(assetId, "heard"), h); }
        catch (e: any) { listenError = String(e.message || e); }
      }
      step("Writing what it heard");
      a.analysis = analysisOf(m, h); if (a.analysis.hooks?.[0]) a.hook = a.analysis.hooks[0].start; putAsset(a);
      const dna = dnaOf(a, m, h, { title, artist: artist?.name });
      if (listenError) (dna as any).unknowns = [`Not listened to: ${listenError}`];
      save(join(DNA, `${assetId}.json`), dna);
      const entity = songEntity(title, artist); remember(entity, a.name, dna);
      emit({ type: "kb.changed", entity }); emit({ type: "asset", asset: a });
      Object.assign(status, { state: "done", step: undefined, heard: !!h, error: listenError, at: Date.now() });
      emit({ type: "song.done", asset: assetId, heard: !!h, error: listenError });
      if (h && b && !o.quiet) { const { ask } = await import("../agent/turns.ts"); try { ask({ board: b.id, dot: "echo", text: "", recipe: "listen", cards: [], attachments: [] }); } catch { /* Echo is busy; the person can ask */ } }
      return status;
    } catch (e: any) {
      Object.assign(status, { state: "failed", step: undefined, error: String(e.message || e), at: Date.now() });
      emit({ type: "song.failed", asset: assetId, error: status.error }); return status;
    }
  })();
  jobs.set(assetId, { status, promise }); return promise;
}
