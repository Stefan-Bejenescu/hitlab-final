// Who may talk to the server. This computer always may, at http://localhost:4180.
// LAN=on (with LAN_KEY of 10+ characters) also lets in other devices on the same home network, once they open the private link shown at /lan.
import { networkInterfaces } from "node:os";
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { env } from "./env.ts";

const KEY = env("LAN_KEY") || "", LAN = env("LAN") === "on" && KEY.length >= 10;
const isLocal = (h: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h);
const HOME = /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/;
const hash = (v: unknown) => createHash("sha256").update(String(v)).digest(), same = (k: unknown) => timingSafeEqual(hash(k), hash(KEY));
const page = (res: ServerResponse, code: number, x: string) => {
  res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
  res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Hitlab</title><body style="font:500 20px/1.5 Figtree,system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 24px">${x}`);
};
export const address = LAN ? "0.0.0.0" : "127.0.0.1";

/** true when the request may go on; otherwise it has been answered. */
export function allowed(req: IncomingMessage, res: ServerResponse, url: URL) {
  const host = req.headers.host || "", origin = req.headers.origin?.replace(/^http:\/\//, ""), ip = (req.socket.remoteAddress || "").replace("::ffff:", "");
  const here = ip === "127.0.0.1" || ip === "::1";
  const no = () => { res.writeHead(403); res.end(); return false; };
  if (here && isLocal(host)) {
    if (origin && origin !== host) return no();
    if (url.pathname !== "/lan") return true;
    const ips = Object.entries(networkInterfaces()).flatMap(([n, l]) => (/vEthernet|WSL|VirtualBox|VMware/i.test(n) ? [] : l ?? [])).filter((i) => i.family === "IPv4" && !i.internal && HOME.test(i.address));
    page(res, 200, LAN ? `Open this once on your phone or laptop, on the same Wi-Fi:${ips.map((i) => `<p><b>http://${i.address}:${req.socket.localPort}/?key=${KEY}</b>`).join("")}<p style="color:#6b6b6b;font-size:16px">Keep it to yourself. Anyone with this link on your network can change your boards.` : "Other devices are switched off. Set LAN=on and a LAN_KEY of 10+ characters in .env, then restart.");
    return false;
  }
  if (!LAN || !HOME.test(ip) || !HOME.test(host.replace(/:\d+$/, "")) || (origin && origin !== host)) return no();
  if (same((/(?:^|; )hitlab=([^;]+)/.exec(req.headers.cookie || "") || [])[1])) return true;
  if (req.method === "GET" && url.pathname === "/" && same(url.searchParams.get("key"))) {
    res.writeHead(302, { location: "/", "cache-control": "no-store", "referrer-policy": "no-referrer", "set-cookie": `hitlab=${KEY}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000` }); res.end(); return false;
  }
  page(res, 403, "This Hitlab is private.<br>On the computer it runs on, open localhost:4180/lan to get the link."); return false;
}
