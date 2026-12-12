// Paths and settings. .env is read once at start; secrets stay in this process and never reach the browser or the CLI.
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = process.env.HITLAB_DATA || join(ROOT, "data");
export const FILES = join(DATA, "files");
export const PUBLIC = join(ROOT, "public");
for (const d of [DATA, FILES, join(DATA, "threads"), join(DATA, "renders"), join(DATA, "cache")]) mkdirSync(d, { recursive: true });

let file: Record<string, string> = {};
try { file = parseEnv(readFileSync(join(ROOT, ".env"), "utf8")) as Record<string, string>; } catch { /* no .env: everything optional */ }
/** A setting from the environment first, then .env. */
export const env = (k: string): string | undefined => (process.env[k] ?? file[k])?.trim() || undefined;

export const PORT = Number(env("PORT") || 4180);
/** Tools for media work. Each is optional; the tool that needs it says so when it is missing. */
export const FFMPEG = env("FFMPEG") || "D:/HackStage/audience-simulator/tools/ffmpeg/ffmpeg.exe";
export const FFPROBE = env("FFPROBE") || "D:/HackStage/audience-simulator/tools/ffmpeg/ffprobe.exe";
export const PYTHON = env("MEDIA_PYTHON") || "D:/HackStage/campaign-studio/.venv/Scripts/python.exe";
