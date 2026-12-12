// A stand-in for `claude -p` in tests: speaks the same stream-json, talks to the MCP endpoint it is given,
// and follows a tiny script from FAKE_CLAUDE_SCRIPT (a JSON list of tool calls), then answers.
import { readFileSync } from "node:fs";
const args = process.argv.slice(2), opt = (k: string) => args[args.indexOf(k) + 1];
const mcp = JSON.parse(opt("--mcp-config")).mcpServers.hitlab.url as string;
const out = (o: unknown) => process.stdout.write(JSON.stringify(o) + "\n");
let id = 0;
async function rpc(method: string, params: unknown = {}) {
  const r = await fetch(mcp, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
  const j: any = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
}
let input = ""; for await (const k of process.stdin) { input += k; if (input.includes("\n")) break; }
const user = JSON.parse(input.split("\n")[0]), prompt = user.message.content.at(-1).text as string;
const log: any = { args: { model: opt("--model"), effort: opt("--effort"), tools: opt("--tools"), allowed: opt("--allowedTools"), system: opt("--system-prompt").slice(0, 60) }, prompt, env: Object.keys(process.env).filter((k) => /ANTHROPIC|KEY|TOKEN|SECRET/i.test(k)), images: user.message.content.filter((c: any) => c.type === "image").length, calls: [] as any[] };
out({ type: "system", subtype: "init" });
if (process.env.FAKE_CLAUDE_FAIL) { out({ type: "result", subtype: "success", is_error: true, result: process.env.FAKE_CLAUDE_FAIL }); }
else {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fake", version: "0" } });
  const tools = (await rpc("tools/list")).tools.map((t: any) => t.name); log.tools = tools;
  const script = JSON.parse(process.env.FAKE_CLAUDE_SCRIPT || readFileSync(process.env.FAKE_CLAUDE_SCRIPT_FILE!, "utf8"));
  for (const c of script) {
    out({ type: "stream_event", event: { type: "content_block_start", content_block: { type: "tool_use", name: "mcp__hitlab__" + c.name } } });
    const r = await rpc("tools/call", { name: c.name, arguments: c.args ?? {} });
    log.calls.push({ name: c.name, isError: !!r.isError, text: r.content.find((x: any) => x.type === "text")?.text?.slice(0, 4000), image: r.content.some((x: any) => x.type === "image") });
  }
  const said = "Done: " + log.calls.map((c: any) => c.name + (c.isError ? "!" : "")).join(", ");
  for (const w of said.match(/.{1,12}/g)!) out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: w } } });
  if (process.env.FAKE_CLAUDE_LOG) (await import("node:fs")).writeFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(log, null, 1));
  out({ type: "result", subtype: "success", is_error: false, result: said });
}
// like the CLI: wait for stdin to close
for await (const _ of process.stdin) { /* drain */ }
