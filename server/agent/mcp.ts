// The Dots' tools reach the Claude Code CLI as an MCP server: one Streamable HTTP endpoint on 127.0.0.1.
// Every turn gets its own unguessable token, valid only while the turn runs, and sees only its Dot's tools.
// Browser origins and other hosts are refused.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { callTool, mcpTools, type Turn } from "./tools.ts";

const MAX_CALLS = 120; // a research loop reads and writes a lot
const turns = new Map<string, { t: Turn; calls: number }>();
let server: Server | undefined, port = 0;
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const ok = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const bad = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function handle(q: IncomingMessage, r: ServerResponse) {
  const send = (status: number, body?: unknown) => { r.writeHead(status, body === undefined ? {} : { "content-type": "application/json" }); r.end(body === undefined ? undefined : JSON.stringify(body)); };
  if (q.headers.host !== `127.0.0.1:${port}` || q.headers.origin) return send(403, { error: "forbidden" });
  const token = (q.url ?? "").split("/")[2] ?? "", key = [...turns.keys()].find((k) => same(k, token)), entry = key ? turns.get(key) : undefined;
  if (!entry) return send(404, { error: "unknown turn" });
  if (q.method === "DELETE") return send(200, {});
  if (q.method === "GET") { // optional server-to-client stream: kept open, nothing to say
    r.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" }); r.write(": ok\n\n");
    const ping = setInterval(() => r.write(": ping\n\n"), 15000); q.on("close", () => { clearInterval(ping); r.end(); }); return;
  }
  if (q.method !== "POST") return send(405, { error: "POST or GET only" });
  let raw = ""; for await (const k of q) { raw += k; if (raw.length > 2e6) return send(413, { error: "too large" }); }
  let m: any; try { m = JSON.parse(raw); } catch { return send(400, bad(null, -32700, "parse error")); }
  if (Array.isArray(m)) return send(400, bad(null, -32600, "batches are not supported"));
  if (m.id === undefined) return send(202);
  switch (m.method) {
    case "initialize": return send(200, ok(m.id, { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "hitlab", version: "1.0" } }));
    case "ping": return send(200, ok(m.id, {}));
    case "tools/list": return send(200, ok(m.id, { tools: mcpTools(entry.t.dot) }));
    case "tools/call":
      if (++entry.calls > MAX_CALLS) return send(200, ok(m.id, { content: [{ type: "text", text: "Too many tool calls in one turn. Finish with what you have." }], isError: true }));
      return send(200, ok(m.id, await callTool(entry.t, String(m.params?.name ?? ""), m.params?.arguments)));
    default: return send(200, bad(m.id, -32601, `method not found: ${m.method}`));
  }
}

async function endpoint() {
  if (server) return port;
  server = createServer((q, r) => { handle(q, r).catch(() => { if (!r.headersSent) { r.writeHead(500); r.end(); } }); });
  await new Promise<void>((done, no) => { server!.once("error", no); server!.listen(0, "127.0.0.1", done); });
  server.unref(); port = (server.address() as any).port; return port;
}
/** Opens a turn's endpoint. Close it when the turn ends. */
export async function openTurn(t: Turn) {
  const token = randomBytes(24).toString("hex"); turns.set(token, { t, calls: 0 });
  return { url: `http://127.0.0.1:${await endpoint()}/mcp/${token}`, close: () => turns.delete(token) };
}
