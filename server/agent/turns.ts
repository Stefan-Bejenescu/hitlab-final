// Conversations with the Dots, one thread per board per Dot, and the turns that answer them.
// A turn: the person's message (or a recipe from the sidebar) → the Dot's prompt (board, selection, recent thread) →
// one CLI run with that Dot's tools → the Dot's reply, with the cards it made. One turn at a time per Dot per board.
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { readFileSync as readBin } from "node:fs";
import { DATA, FILES } from "../env.ts";
import { db, board as getBoard, uid } from "../store.ts";
import { emit } from "../events.ts";
import { system, RECIPES, CHAT_EFFORT } from "./dots.ts";
import { describeBoard, describeCard, projectOf, orientation, type Dot, type Turn } from "./tools.ts";
import { openTurn } from "./mcp.ts";
import { runTurn, CliError, MODEL, RUNTIME } from "./cli.ts";

export interface Attachment { kind: string; title?: string; asset?: string; card?: string; url?: string; subtitle?: string }
export interface Message { id: string; from: "human" | "dot"; text: string; at: number; recipe?: string; cards?: string[]; attachments?: Attachment[]; error?: boolean; model?: string }
const DOTS: Dot[] = ["echo", "byte", "cut"];

// ---- threads on disk: data/threads/<board>.json
const file = (b: string) => join(DATA, "threads", `${b}.json`);
const threads = new Map<string, Record<Dot, Message[]>>();
function thread(b: string) {
  let t = threads.get(b);
  if (!t) { t = existsSync(file(b)) ? JSON.parse(readFileSync(file(b), "utf8")) : { echo: [], byte: [], cut: [] }; for (const d of DOTS) t![d] ||= []; threads.set(b, t!); }
  return t!;
}
function store(b: string) { writeFileSync(file(b) + ".tmp", JSON.stringify(thread(b))); renameSync(file(b) + ".tmp", file(b)); }
function post(b: string, dot: Dot, m: Omit<Message, "id" | "at">) {
  const msg: Message = { id: uid(), at: Date.now(), ...m }, l = thread(b)[dot]; l.push(msg); if (l.length > 200) l.splice(0, l.length - 200);
  store(b); emit({ type: "message", board: b, dot, message: msg }); return msg;
}
export const messages = (b: string, dot: Dot) => thread(b)[dot];
/** A line from a Dot that is not a model answer (e.g. "select an idea first"). */
export const note = (b: string, dot: Dot, text: string) => post(b, dot, { from: "dot", text });

// ---- running turns
interface Job { board: string; dot: Dot; text: string; recipe?: string; cards: string[]; attachments: Attachment[] }
const running = new Map<string, { ctl: AbortController; note: string }>(), queues = new Map<string, Job[]>();
const key = (b: string, d: Dot) => `${b}|${d}`;
export const runningNote = (b: string, d: Dot) => running.get(key(b, d))?.note ?? null;

export function ask(j: Job) {
  getBoard(j.board); // throws for an unknown board
  const r = j.recipe ? RECIPES[j.recipe] : undefined;
  if (j.recipe && !r) throw new Error(`There is no recipe ${j.recipe}.`);
  if (r && r.dot !== j.dot) j.dot = r.dot;
  const k = key(j.board, j.dot), q = queues.get(k) ?? [];
  if (q.length >= 3) throw new Error("That Dot already has three requests waiting.");
  const shown = j.text || (r ? `${r.label}${j.cards.length ? ` (${j.cards.map((c) => cardName(j.board, c)).join(", ")})` : ""}` : "");
  const msg = post(j.board, j.dot, { from: "human", text: shown, recipe: r?.label, attachments: j.attachments.length ? j.attachments : undefined });
  q.push(j); queues.set(k, q); if (!running.has(k)) void next(k);
  return { message: msg.id, queued: q.length - (running.has(k) ? 0 : 1) };
}
export function stop(b: string, d: Dot) { const r = running.get(key(b, d)); queues.set(key(b, d), []); if (r) { r.ctl.abort(); return true; } return false; }
const cardName = (b: string, id: string) => { const i = getBoard(b).items.find((x) => x.id === id); return i ? (i.title || i.n || (i.text || "").split("\n")[0] || (i.a && db.assets[i.a]?.name) || i.t).slice(0, 40) : id; };

async function next(k: string) {
  const q = queues.get(k); const j = q?.shift(); if (!j) return;
  const ctl = new AbortController(), state = { ctl, note: "Thinking…" }; running.set(k, state);
  const r = j.recipe ? RECIPES[j.recipe] : undefined;
  emit({ type: "turn.started", board: j.board, dot: j.dot, note: r ? `${r.label}…` : "Thinking…" });
  const made = new Set<string>();
  const turn: Turn = { board: j.board, dot: j.dot, signal: ctl.signal, made, step: (text, ok = true) => { state.note = text; emit({ type: "turn.progress", board: j.board, dot: j.dot, note: text, step: { text, ok } }); } };
  const mcp = await openTurn(turn);
  try {
    const { prompt, images } = buildPrompt(j);
    let last = 0, via = RUNTIME === "agy" ? "antigravity" : MODEL;
    const text = await runTurn({ system: system(j.dot), prompt, images, mcpUrl: mcp.url, effort: r?.effort ?? CHAT_EFFORT, signal: ctl.signal }, {
      text: (s) => { if (Date.now() - last < 600) return; last = Date.now(); const tail = s.trim().split("\n").at(-1)?.slice(-110); if (tail) { state.note = tail; emit({ type: "turn.progress", board: j.board, dot: j.dot, note: tail }); } },
      note: (s) => { via = "antigravity"; turn.step(s); },
    });
    post(j.board, j.dot, { from: "dot", text: text || (made.size ? "Done." : "I had nothing to add."), cards: [...made], model: via, recipe: r?.label });
  } catch (e: any) {
    const stopped = e instanceof CliError && e.kind === "stopped";
    post(j.board, j.dot, { from: "dot", text: stopped ? `Stopped.${made.size ? " What I made so far is on the board." : ""}` : String(e.message || e), cards: [...made], error: !stopped });
  } finally {
    mcp.close(); running.delete(k); emit({ type: "turn.ended", board: j.board, dot: j.dot });
    if (queues.get(k)?.length) void next(k);
  }
}

/** The turn's prompt: the job first, then what is on the board, what is selected, and the recent conversation. */
function buildPrompt(j: Job) {
  const b = getBoard(j.board), p = projectOf(b), r = j.recipe ? RECIPES[j.recipe] : undefined;
  const selected = j.cards.map((id) => b.items.find((i) => i.id === id)).filter(Boolean).map((i) => `[${i!.id}] ${describeCard(i!, true)}`);
  const attached = j.attachments.map((a) => a.card ? `card [${a.card}]` : a.asset ? `${a.kind} asset=${a.asset} "${a.title ?? ""}"` : a.title).filter(Boolean);
  const past = thread(j.board)[j.dot].slice(-13, -1).map((m) => `${m.from === "human" ? "Person" : "You"}: ${m.text.slice(0, 1200)}`).join("\n");
  const project = `Project: "${b.name}". Artist: ${p.artist ? `${p.artist.name} {${p.artist.id}}` : "none set"}. Song: ${p.song ? `"${p.song.name}" asset=${p.song.id}${p.song.dur ? `, ${p.song.dur.toFixed(1)} s` : ""}` : "none yet"}${p.songEntity ? ` {${p.songEntity.id}}` : ""}.`;
  const parts = [
    r ? `<job>\n${r.text}\n</job>` : "",
    `<project>\n${project}\n</project>`,
    `<knowledge>\n${orientation(b)}\n</knowledge>`,
    `<board>\n${describeBoard(b) || "(empty)"}\n</board>`,
    selected.length ? `<selected>\n${selected.join("\n")}\n</selected>` : "",
    attached.length ? `<attached>\n${attached.join("\n")}\n</attached>` : "",
    past ? `<earlier>\n${past}\n</earlier>` : "",
    j.text ? `<message>\n${j.text}\n</message>` : r ? "<message>\nGo ahead.\n</message>" : "",
  ].filter(Boolean);
  // attached images are shown to the Dot directly
  const images = j.attachments.filter((a) => a.kind === "image" && a.asset && db.assets[a.asset]).slice(0, 4).flatMap((a) => {
    try { const buf = readBin(join(FILES, a.asset!)); return buf.length < 4.5e6 ? [{ data: buf.toString("base64"), mimeType: db.assets[a.asset!].type || "image/jpeg" }] : []; } catch { return []; }
  });
  return { prompt: parts.join("\n\n"), images };
}
