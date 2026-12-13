// Hitlab's server: the page, the workspace, files, the knowledge cards, and the Dots.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync, createWriteStream, renameSync, rmSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { pipeline } from "node:stream/promises";
import { FILES, PORT, PUBLIC } from "./env.ts";
import { db, ID, putBoard, putAsset, putArtist, deleteThing, uid, board as getBoard } from "./store.ts";
import { subscribe } from "./events.ts";
import { allowed, address } from "./lan.ts";
import * as cards from "./knowledge/cards.ts";
import { search, get } from "./knowledge/retrieve.ts";
import { stats } from "./knowledge/db.ts";
import * as dna from "./knowledge/dna.ts";
import { audienceDna } from "./knowledge/audience.ts";
import * as wiki from "./knowledge/wiki.ts";
import { listenSong, songStatus } from "./song/pipeline.ts";
import { ask, stop, messages, note, runningNote } from "./agent/turns.ts";
import { renderCard, projectOf } from "./agent/tools.ts";
import { RECIPES } from "./agent/dots.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };
const DOTS = new Set(["echo", "byte", "cut"]);
class Http extends Error { code: number; constructor(code: number, m: string) { super(m); this.code = code; } }
const send = (r: ServerResponse, code: number, body: unknown) => { r.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); r.end(JSON.stringify(body)); };
async function body(q: IncomingMessage, max = 20e6) { let s = ""; for await (const k of q) { s += k; if (s.length > max) throw new Http(413, "Too large."); } try { return s ? JSON.parse(s) : {}; } catch { throw new Http(400, "That was not JSON."); } }
const dotOf = (v: unknown) => { const d = v === "dot" ? "byte" : String(v); if (!DOTS.has(d)) throw new Http(400, "Unknown Dot."); return d as "echo" | "byte" | "cut"; };

function file(q: IncomingMessage, r: ServerResponse, path: string, type: string, extra: Record<string, string> = {}) {
  const size = statSync(path).size, range = /bytes=(\d*)-(\d*)/.exec(q.headers.range || "");
  const head = { "content-type": type, "accept-ranges": "bytes", ...extra };
  if (range) {
    const start = range[1] ? +range[1] : Math.max(0, size - +range[2]), end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
    if (start >= size || start > end) { r.writeHead(416, { "content-range": `bytes */${size}` }); return r.end(); }
    r.writeHead(206, { ...head, "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
    return createReadStream(path, { start, end }).pipe(r);
  }
  r.writeHead(200, { ...head, "content-length": size }); createReadStream(path).pipe(r);
}
async function upload(q: IncomingMessage, id: string) {
  const tmp = join(FILES, `${id}.${uid()}.tmp`);
  try { await pipeline(q, createWriteStream(tmp)); renameSync(tmp, join(FILES, id)); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}
const kindOf = (type: string) => type.startsWith("audio/") ? "audio" : type.startsWith("video/") ? "video" : type.startsWith("image/") ? "image" : "file";

async function route(q: IncomingMessage, r: ServerResponse, u: URL) {
  const p = u.pathname, m = q.method;
  if (p === "/api/db" && m === "GET") return send(r, 200, db);
  if (p === "/api/events") return subscribe(r);

  // workspace things: boards and assets as JSON, files as bytes
  let x = /^\/api\/(boards|assets|files|artists)\/([^/]+)$/.exec(p);
  if (x) {
    const [, kind, id] = x; if (!ID.test(id)) throw new Http(400, "Bad id.");
    if (kind === "boards" && m === "GET") { const b = getBoard(id); return send(r, 200, { ...b, assetData: Object.fromEntries(b.assets.filter((k) => db.assets[k]).map((k) => [k, db.assets[k]])) }); }
    if (kind === "artists") { if (m !== "PUT") throw new Http(405, "PUT."); const v = await body(q); if (v.id !== id) throw new Http(400, "The id does not match."); try { putArtist(v); } catch (e: any) { throw new Http(400, e.message); } return send(r, 200, { ok: true }); }
    if (m === "DELETE") { if (kind === "files") throw new Http(405, "Delete the asset instead."); deleteThing(kind as any, id); return send(r, 200, { ok: true }); }
    if (m !== "PUT") throw new Http(405, "PUT, GET or DELETE.");
    if (kind === "files") { await upload(q, id); return send(r, 200, { ok: true }); }
    const v = await body(q); if (v.id !== id) throw new Http(400, "The id does not match.");
    if (kind === "boards") {
      if (!Array.isArray(v.items)) throw new Http(400, "A board needs items."); v.assets ||= []; v.made ||= Date.now();
      const out = putBoard(v);
      // a song just added to a board goes through the song pipeline on its own (older songs start from their Song DNA page)
      for (const k of v.assets) { const a = db.assets[k]; if (a?.kind === "audio" && Date.now() - (a.made || 0) < 30 * 60000 && songStatus(k).state === "idle" && existsSync(join(FILES, k))) void listenSong(k, { board: id }); }
      return send(r, 200, out);
    }
    putAsset(v); return send(r, 200, { ok: true });
  }
  // the song pipeline: status, and starting it (again: listen afresh)
  x = /^\/api\/songs\/([a-z0-9-]+)(\/listen)?$/.exec(p);
  if (x) {
    if (!db.assets[x[1]] || db.assets[x[1]].kind !== "audio") throw new Http(404, "There is no such song.");
    if (!x[2] && m === "GET") return send(r, 200, songStatus(x[1]));
    if (x[2] && m === "POST") { const v = await body(q).catch(() => ({})); void listenSong(x[1], { board: typeof v.board === "string" && db.boards[v.board] ? v.board : undefined, force: !!v.again }); return send(r, 200, songStatus(x[1])); }
    throw new Http(405, "GET, or POST …/listen.");
  }
  // a file attached in chat: one request, the asset comes back
  if (p === "/api/upload" && m === "PUT") {
    const id = uid(), name = (u.searchParams.get("name") || "file").slice(0, 120), type = String(q.headers["content-type"] || "application/octet-stream");
    await upload(q, id);
    const a = { id, name: name.replace(/\.[^.]+$/, ""), type, kind: kindOf(type) as any, made: Date.now(), size: statSync(join(FILES, id)).size }; putAsset(a);
    return send(r, 200, a);
  }
  x = /^\/files\/([a-z0-9-]+)$/.exec(p);
  if (x && m === "GET") {
    const a = db.assets[x[1]], f = join(FILES, x[1]); if (!a || !existsSync(f)) throw new Http(404, "No such file.");
    return file(q, r, f, a.type || "application/octet-stream", { "content-security-policy": "sandbox; default-src 'none'", "x-content-type-options": "nosniff", "cache-control": "private, max-age=86400" });
  }

  // knowledge for the cards
  if (p.startsWith("/api/kb/") && m === "GET") {
    const k = p.slice(8);
    if (k === "roster") return send(r, 200, await cards.roster());
    if (k === "label") return send(r, 200, await cards.label());
    if (k === "stats") return send(r, 200, stats());
    if (k === "search") return send(r, 200, await search(u.searchParams.get("q") || "", { type: u.searchParams.get("type") || undefined, limit: 20 }));
    if (k === "get") { const g = get(u.searchParams.get("id") || ""); if (!g) throw new Http(404, "Not found."); return send(r, 200, g); }
    const y = /^(artist|audience)\/(.+)$/.exec(k);
    if (y) { const e = decodeURIComponent(y[2]); const v = y[1] === "artist" ? await cards.artist(e) : await cards.audience(e); if (!v) throw new Http(404, "Not in the knowledge base."); return send(r, 200, v); }
    throw new Http(404, "Unknown.");
  }

  // the wiki: articles, one article with its neighbourhood, evidence and history, and the research agenda
  if (p.startsWith("/api/wiki") && m === "GET") {
    if (p === "/api/wiki") { const bid = u.searchParams.get("board"), pj = bid && ID.test(bid) ? projectOf(getBoard(bid)) : null; return send(r, 200, { about: pj ? [pj.artist?.id, pj.songEntity?.id].filter(Boolean) : [], articles: wiki.listArticles(), stats: wiki.wikiStats(), wanted: wiki.wikiMap().wanted, agenda: wiki.inquiries({ limit: 60 }), closed: wiki.inquiries({ status: "done", limit: 20 }) }); }
    if (p === "/api/wiki/search") return send(r, 200, await wiki.searchWiki(u.searchParams.get("q") || "", { limit: 20 }));
    const y = /^\/api\/wiki\/a\/([a-z0-9-]+)$/.exec(p);
    if (y) { const a = wiki.readArticle(y[1]); if (!a) throw new Http(404, "No such article."); return send(r, 200, { ...a, body: wiki.clean(a.body), evidence: { ...a.evidence, items: wiki.evidence(a.slug) }, history: wiki.history(a.slug) }); }
    throw new Http(404, "Unknown.");
  }

  // the expanded Artist and Song DNA pages, and the pictures and previews they look up
  if (p.startsWith("/api/dna/") && m === "GET") {
    const k = p.slice(9), a = (n: string) => (u.searchParams.get(n) || "").slice(0, 160);
    let y = /^artist\/(.+)$/.exec(k);
    if (y) { const v = await dna.artistDna(decodeURIComponent(y[1])); if (!v) throw new Http(404, "Not in the knowledge base."); return send(r, 200, v); }
    if (k === "label") { const v = await dna.labelDna(); if (!v) throw new Http(404, "No label in the knowledge base."); return send(r, 200, v); }
    y = /^audience\/(.+)$/.exec(k);
    if (y) { const v = await audienceDna(decodeURIComponent(y[1])); if (!v) throw new Http(404, "Not in the knowledge base."); return send(r, 200, v); }
    y = /^song\/([a-z0-9-]+)$/i.exec(k);
    if (y) { const v = dna.songDna(y[1]); if (!v) throw new Http(404, "This song has no Song DNA yet."); return send(r, 200, v); }
    if (k === "face") return send(r, 200, await dna.face(a("n")));
    if (k === "preview") return send(r, 200, await dna.preview(a("a"), a("t") || undefined));
    if (k === "photo") return send(r, 200, await dna.photo(a("q")));
    if (k === "eras") return send(r, 200, await dna.eraCovers(a("a"), a("y")));
    if (k === "album") return send(r, 200, await dna.albumPreview(a("id")));
    if (k === "visuals") return send(r, 200, dna.visuals(a("a")));
    throw new Http(404, "Unknown.");
  }

  // the Dots
  if (p === "/api/ask" && m === "POST") {
    const v = await body(q), text = String(v.text ?? "").trim().slice(0, 8000);
    if (!text && !v.recipe) throw new Http(400, "Say something.");
    if (v.recipe && !RECIPES[v.recipe]) throw new Http(400, `There is no recipe ${v.recipe}.`);
    const cardsIn = (Array.isArray(v.cards) ? v.cards : []).filter((c: unknown) => typeof c === "string").slice(0, 12);
    const att = (Array.isArray(v.attachments) ? v.attachments : []).slice(0, 8).map((a: any) => ({ kind: String(a.kind || "file"), title: a.title && String(a.title).slice(0, 120), asset: a.asset && String(a.asset), card: a.card && String(a.card), subtitle: a.subtitle && String(a.subtitle).slice(0, 80) }));
    return send(r, 200, ask({ board: String(v.board), dot: dotOf(v.recipe ? RECIPES[v.recipe].dot : v.dot), text, recipe: v.recipe, cards: [...cardsIn, ...att.filter((a: any) => a.card).map((a: any) => a.card)], attachments: att }));
  }
  if (p === "/api/stop" && m === "POST") { const v = await body(q); return send(r, 200, { stopped: stop(String(v.board), dotOf(v.dot)) }); }
  if (p === "/api/note" && m === "POST") { const v = await body(q); getBoard(String(v.board)); return send(r, 200, note(String(v.board), dotOf(v.dot), String(v.text).slice(0, 500))); }
  if (p === "/api/thread" && m === "GET") { const b = String(u.searchParams.get("board")), d = dotOf(u.searchParams.get("dot")); getBoard(b); return send(r, 200, { messages: messages(b, d), running: runningNote(b, d) }); }
  if (p === "/api/render" && m === "POST") {
    const v = await body(q); getBoard(String(v.board));
    renderCard(String(v.board), String(v.card), "you").catch(() => {}); // the card shows progress and errors
    return send(r, 202, { started: true });
  }
  if (p.startsWith("/api/")) throw new Http(404, "Unknown address.");

  // the page
  if (m !== "GET" && m !== "HEAD") throw new Http(405, "GET only.");
  const f = normalize(join(PUBLIC, p === "/" ? "index.html" : decodeURIComponent(p)));
  if (!f.startsWith(PUBLIC) || !existsSync(f) || statSync(f).isDirectory()) throw new Http(404, "Not found.");
  r.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  createReadStream(f).pipe(r);
}

const server = createServer(async (q, r) => {
  const u = new URL(q.url || "/", "http://x");
  if (!allowed(q, r, u)) return;
  try { await route(q, r, u); }
  catch (e: any) { if (r.headersSent) return r.end(); send(r, e instanceof Http ? e.code : /^There is no /.test(e?.message) ? 404 : 500, { error: String(e?.message || e) }); }
});
server.listen(PORT, address, () => console.log(`Hitlab is running at http://localhost:${PORT}`));
