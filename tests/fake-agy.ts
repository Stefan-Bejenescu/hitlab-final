// A stand-in for the Antigravity CLI (`agy`) in tests: reads its MCP server from .agents/mcp_config.json in its folder,
// speaks agy's stream-json (step_update / result events), runs the scripted tool calls and answers. FAKE_AGY_FAIL fails it.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2), opt = (k: string) => args[args.indexOf(k) + 1];
const out = (o: unknown) => process.stdout.write(JSON.stringify(o) + "\n");
let input = ""; for await (const k of process.stdin) { input += k; if (input.includes("\n")) break; }
const prompt = JSON.parse(input.split("\n")[0]).message.content as string;
const log: any = { agy: true, model: opt("--model"), effort: opt("--effort"), sandbox: args.includes("--sandbox"), settings: JSON.parse(opt("--settings")), prompt, env: Object.keys(process.env).filter((k) => /ANTHROPIC|KEY|TOKEN|SECRET/i.test(k)), calls: [] as any[] };
if (process.env.FAKE_AGY_FAIL) out({ event: "result", result: { status: "ERROR", error: { message: process.env.FAKE_AGY_FAIL } } });
else {
  const mcp = JSON.parse(readFileSync(join(process.cwd(), ".agents", "mcp_config.json"), "utf8")).mcpServers.hitlab.serverUrl as string;
  let id = 0;
  const rpc = async (method: string, params: unknown = {}) => { const r = await fetch(mcp, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }); const j: any = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; };
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fake-agy", version: "0" } });
  for (const c of JSON.parse(process.env.FAKE_CLAUDE_SCRIPT || readFileSync(process.env.FAKE_CLAUDE_SCRIPT_FILE!, "utf8"))) {
    const r = await rpc("tools/call", { name: c.name, arguments: c.args ?? {} });
    log.calls.push({ name: c.name, isError: !!r.isError, text: r.content.find((x: any) => x.type === "text")?.text?.slice(0, 2000) });
  }
  const said = "Antigravity answered: " + log.calls.map((c: any) => c.name).join(", ");
  out({ event: "step_update", step_update: { step_type: "agent_response", text_delta: said } });
  out({ event: "result", result: { status: "SUCCESS", response: said } });
}
if (process.env.FAKE_CLAUDE_LOG) writeFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(log, null, 1));
for await (const _ of process.stdin) { /* drain */ }
