// One server-sent event stream for the page: Dot activity, messages and board changes.
import type { ServerResponse } from "node:http";

const listeners = new Set<ServerResponse>();
export type Event = { type: string; [k: string]: any };

export function subscribe(res: ServerResponse) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  res.write(": hi\n\n");
  listeners.add(res);
  const ping = setInterval(() => res.write(": ping\n\n"), 20000);
  res.on("close", () => { clearInterval(ping); listeners.delete(res); });
}
export function emit(e: Event) {
  const line = `data: ${JSON.stringify({ ...e, at: Date.now() })}\n\n`;
  for (const r of listeners) r.write(line);
}
