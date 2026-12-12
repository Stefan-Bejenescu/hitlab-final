// The workspace: boards (with their cards) and assets, in one JSON file written atomically.
// Board items are the single truth for what is on a board; agents read and write them through here.
import { existsSync, readFileSync, renameSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { DATA, FILES } from "./env.ts";
import { emit } from "./events.ts";

export interface Item { id: string; t: string; x: number; y: number; w: number; h: number; [k: string]: any }
export interface Board { id: string; name: string; artist?: string; project?: number; assets: string[]; items: Item[]; made: number; edited: number; [k: string]: any }
export interface Asset { id: string; kind: "audio" | "image" | "video" | "file"; name: string; type: string; made: number; dur?: number; [k: string]: any }
/** artists: what the team types on an Artist DNA page (calendar, logistics, the label's direction), by artist slug. */
interface Db { workspace: { name: string }; boards: Record<string, Board>; assets: Record<string, Asset>; artists: Record<string, ArtistNotes> }
export interface ArtistNotes { id: string; events: { date?: string; title?: string; kind?: string; [k: string]: unknown }[]; logistics: Record<string, unknown>; direction: string }

const DB = join(DATA, "db.json");
export const db: Db = existsSync(DB) ? JSON.parse(readFileSync(DB, "utf8")) : { workspace: { name: "Hitlab" }, boards: {}, assets: {}, artists: {} };
db.artists ??= {};
db.boards ||= {}; db.assets ||= {}; db.workspace ||= { name: "Hitlab" };

let timer: NodeJS.Timeout | undefined;
export function save(now = false) {
  clearTimeout(timer);
  const write = () => { writeFileSync(DB + ".tmp", JSON.stringify(db)); renameSync(DB + ".tmp", DB); };
  if (now) write(); else timer = setTimeout(write, 150);
}
process.on("exit", () => { if (timer) { clearTimeout(timer); writeFileSync(DB + ".tmp", JSON.stringify(db)); renameSync(DB + ".tmp", DB); } });

export const uid = () => { const h = randomBytes(6).toString("hex"); return h.slice(0, 8) + "-" + h.slice(8); };
export const ID = /^[a-z0-9-]{3,40}$/;

/** Every change to a board raises its revision; items remember the revision that last touched them on the server. */
const bump = (b: Board, ...items: Item[]) => { b.rev = (b.rev || 0) + 1; for (const i of items) i._r = b.rev; b.edited = Date.now(); };
/**
 * A save from the page. The page sends the whole board as it last saw it (rev). Cards a Dot added or changed after that
 * revision are kept rather than overwritten, so a person's save never erases a Dot's work. Returns whether anything was merged.
 */
export function putBoard(b: Board & { removed?: string[] }, from = "you") {
  const old = db.boards[b.id]; let merged = false;
  // The page lists what the person deleted. Anything else the server has and the page did not send is kept.
  const removed = Array.isArray(b.removed) ? new Set(b.removed.filter((x) => typeof x === "string")) : null; delete b.removed;
  if (old && removed) {
    const sent = new Set(b.items.map((i) => i.id));
    for (const o of old.items) if (!sent.has(o.id) && !removed.has(o.id)) { b.items.push(o); merged = true; }
  }
  if (old && b.rev != null) {
    const seen = b.rev, mine = new Map(b.items.map((i) => [i.id, i]));
    for (const o of old.items) {
      if (!((o._r ?? 0) > seen)) continue;
      const k = b.items.findIndex((i) => i.id === o.id);
      if (k < 0) b.items.push(o); else b.items[k] = { ...o, x: mine.get(o.id)!.x, y: mine.get(o.id)!.y, w: mine.get(o.id)!.w, h: mine.get(o.id)!.h };
      merged = true;
    }
  }
  // cards a Dot deleted after the revision this page last saw stay deleted
  const gone = (old as any)?.gone ?? {}; if (b.rev != null) { const n = b.items.length; b.items = b.items.filter((i) => !(gone[i.id] > (b.rev as number))); if (b.items.length < n) merged = true; }
  (b as any).gone = (old as any)?.gone;
  b.items = b.items.filter((i) => i.t !== "link" || (b.items.some((x) => x.id === i.from) && b.items.some((x) => x.id === i.to)));
  if (old) { const kept = new Set(b.items.map((i) => i.id)), gone = old.items.filter((o) => o.by && o.by !== "you" && !kept.has(o.id)); if (gone.length) console.log(`[save] ${from} removed ${gone.length} Dot card(s) from ${b.id} (page saw rev ${b.rev}, server at ${old.rev}; cards at ${gone.map((g) => g._r).join(",")})`); }
  b.ideaZone ??= old?.ideaZone; b.rev = old?.rev ?? 0; bump(b); db.boards[b.id] = b; save();
  emit({ type: "board.changed", board: b.id, from });
  return { rev: b.rev, merged };
}
/** Saves the team's notes for an artist page. */
export function putArtist(a: ArtistNotes) {
  if (!/^[a-z0-9-]{1,60}$/.test(a.id) || !Array.isArray(a.events) || a.events.length > 300 || JSON.stringify(a).length > 200_000) throw new Error("These artist notes are not valid.");
  db.artists[a.id] = { id: a.id, events: a.events, logistics: a.logistics && typeof a.logistics === "object" ? a.logistics : {}, direction: String(a.direction ?? "").slice(0, 20000) }; save();
}
/** Saves an asset, keeping what the server measured (analysis, footage, sync) when the page sends an older copy. */
export function putAsset(a: Asset) { db.assets[a.id] = { ...db.assets[a.id], ...a }; save(); }
export function deleteThing(kind: "boards" | "assets", id: string) {
  delete db[kind][id]; if (kind === "assets") rmSync(join(FILES, id), { force: true }); save();
}

// ---- what agents do to a board. Every change is announced so the open page redraws.
export function board(id: string) { const b = db.boards[id]; if (!b) throw new Error(`There is no board ${id}.`); return b; }

/** A free spot right of everything, so new cards never land on top of old ones. */
function freeSpot(b: Board, w: number, h: number, near?: Item) {
  const solid = b.items.filter((i) => i.t !== "link");
  if (near) {
    for (let k = 0; k < 40; k++) {
      const x = near.x + near.w + 40 + (k % 4) * (w + 24), y = near.y + Math.floor(k / 4) * (h + 24);
      if (solid.every((i) => x + w <= i.x || x >= i.x + i.w || y + h <= i.y || y >= i.y + i.h)) return [x, y];
    }
  }
  const right = solid.length ? Math.max(...solid.map((i) => i.x + i.w)) : 0, top = solid.length ? Math.min(...solid.map((i) => i.y)) : 0;
  return [right + 60, top];
}

/** Ideas a Dot writes fill a grid, four across, below the project's cards: a batch of twelve reads as a wall, not a line. */
function gridSpot(b: Board, w: number, h: number) {
  const solid = b.items.filter((i) => i.t !== "link");
  if (!b.ideaZone) {
    const base = solid.filter((i) => i.t !== "idea"), x = base.length ? Math.min(...base.map((i) => i.x)) : 0, y = base.length ? Math.max(...base.map((i) => i.y + i.h)) + 140 : 0;
    b.ideaZone = { x, y };
  }
  const { x: x0, y: y0 } = b.ideaZone, cw = w + 32, ch = h + 32;
  for (let k = 0; k < 400; k++) {
    const x = x0 + (k % 4) * cw, y = y0 + Math.floor(k / 4) * ch;
    if (solid.every((i) => x + w <= i.x || x >= i.x + i.w || y + h <= i.y || y >= i.y + i.h)) return [x, y];
  }
  return freeSpot(b, w, h);
}

export function addItem(boardId: string, o: Partial<Item> & { t: string }, from: string, near?: string, zone?: "ideas") {
  const b = board(boardId), w = o.w ?? 260, h = o.h ?? 170, anchor = near ? b.items.find((i) => i.id === near) : undefined;
  const [x, y] = o.x != null && o.y != null ? [o.x, o.y] : zone === "ideas" && !(anchor && anchor.t !== "song") ? gridSpot(b, w, h) : freeSpot(b, w, h, anchor);
  const it: Item = { ...o, id: uid(), x, y, w, h, by: from } as Item;
  b.items.push(it); bump(b, it); save(); emit({ type: "board.changed", board: b.id, from });
  return it;
}
export function updateItem(boardId: string, id: string, patch: Record<string, any>, from: string) {
  const b = board(boardId), it = b.items.find((i) => i.id === id); if (!it) throw new Error(`There is no card ${id} on this board.`);
  for (const k of ["id", "t", "x", "y"]) delete patch[k];
  Object.assign(it, patch); bump(b, it); save(); emit({ type: "board.changed", board: b.id, from });
  return it;
}
/** A Dot removes cards (and the links to them). Each removal is remembered with its revision, so a page that has not seen it
 *  yet cannot bring the card back with its next save. */
export function removeItems(boardId: string, ids: string[], from: string) {
  const b = board(boardId), drop = new Set(ids);
  const gone = b.items.filter((i) => drop.has(i.id) || (i.t === "link" && (drop.has((i as any).from) || drop.has((i as any).to))));
  if (!gone.length) return [];
  b.items = b.items.filter((i) => !gone.includes(i)); bump(b);
  const g = (b as any).gone ??= {}; for (const i of gone) g[i.id] = b.rev;
  const keys = Object.keys(g); if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete g[k];
  save(); emit({ type: "board.changed", board: b.id, from });
  return gone;
}
export function linkItems(boardId: string, from: string, to: string, label: string, by: string) {
  const b = board(boardId);
  if (!b.items.some((i) => i.id === from) || !b.items.some((i) => i.id === to)) throw new Error("Both cards must be on the board.");
  if (b.items.some((i) => i.t === "link" && i.from === from && i.to === to)) return null;
  const l = { id: uid(), t: "link", from, to, n: label.slice(0, 40) } as any as Item;
  b.items.push(l); bump(b, l); save(); emit({ type: "board.changed", board: b.id, from: by });
  return l;
}
