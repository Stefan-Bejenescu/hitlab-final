// One Dot turn = one `claude -p` process (Claude Code, signed in to the user's plan), streaming JSON in and out.
// It gets no built-in tools, no settings and no other MCP servers: only Hitlab's tools for that Dot.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "../env.ts";

export const MODEL = env("DOT_MODEL") || "claude-opus-5-5";
const TURN_MS = 20 * 60000;

/** The CLI's environment: the plan sign-in only. No API keys, provider secrets or base-URL overrides. */
function cliEnv(): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(ANTHROPIC|CLAUDE)/i.test(k) && !/KEY|SECRET|TOKEN|PASSWORD/i.test(k)) out[k] = v;
  return out;
}
/** HITLAB_CLAUDE points at another program (a test double, or claude in a custom place). A .js/.ts path runs with Node. */
function launch(args: string[]): ChildProcess {
  const bin = env("HITLAB_CLAUDE") || "claude", cwd = join(tmpdir(), "hitlab-claude"); mkdirSync(cwd, { recursive: true });
  const [cmd, pre] = /\.(m?js|ts)$/.test(bin) ? [process.execPath, [bin]] : [bin, []];
  return spawn(cmd, [...pre, ...args], { cwd, env: cliEnv(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
}

export interface TurnInput { system: string; prompt: string; images?: { data: string; mimeType: string }[]; mcpUrl: string; effort: "low" | "medium" | "high" | "xhigh"; signal: AbortSignal }
export interface TurnEvents { text?: (soFar: string) => void; tool?: (name: string) => void; note?: (text: string) => void }
export class CliError extends Error { kind: string; constructor(kind: string, message: string) { super(message); this.kind = kind; } }

/** Runs one turn to its end and returns the Dot's final words. */
export function runCli(i: TurnInput, on: TurnEvents = {}): Promise<string> {
  const args = ["-p", "--model", MODEL, "--effort", i.effort, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--tools", "", "--mcp-config", JSON.stringify({ mcpServers: { hitlab: { type: "http", url: i.mcpUrl } } }), "--strict-mcp-config", "--allowedTools", "mcp__hitlab",
    "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--system-prompt", i.system];
  const p = launch(args);
  const content = [...(i.images ?? []).map((im) => ({ type: "image", source: { type: "base64", media_type: im.mimeType, data: im.data } })), { type: "text", text: i.prompt }];
  p.stdin!.on("error", () => {});
  p.stdin!.write(JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n");
  return new Promise((ok, no) => {
    let buf = "", err = "", said = "", result: any, done = false;
    const finish = (f: () => void) => { if (done) return; done = true; clearTimeout(late); i.signal.removeEventListener("abort", stop); f(); };
    const stop = () => { p.kill(); finish(() => no(new CliError("stopped", "Stopped."))); };
    const late = setTimeout(() => { p.kill(); finish(() => no(new CliError("timeout", "The turn took longer than 20 minutes and was stopped. What was made so far is on the board."))); }, TURN_MS);
    i.signal.addEventListener("abort", stop, { once: true });
    p.stdout!.setEncoding("utf8").on("data", (d: string) => {
      buf += d;
      for (let k = buf.indexOf("\n"); k >= 0; k = buf.indexOf("\n")) {
        const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); if (!line) continue;
        let e: any; try { e = JSON.parse(line); } catch { continue; }
        if (e.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta") { said += e.event.delta.text; on.text?.(said); }
        else if (e.type === "stream_event" && e.event?.type === "content_block_start" && e.event.content_block?.type === "tool_use") { said = ""; on.tool?.(String(e.event.content_block.name).replace(/^mcp__hitlab__/, "")); }
        else if (e.type === "result") { result = e; p.stdin!.end(); }
      }
    });
    p.stderr!.setEncoding("utf8").on("data", (d: string) => { err = (err + d).slice(-2000); });
    p.on("error", () => finish(() => no(new CliError("missing", "The Claude Code program was not found. Install Claude Code and sign in (run `claude` once in a terminal)."))));
    p.on("close", () => finish(() => {
      if (!result) return no(new CliError(/log ?in|auth|credential/i.test(err) ? "login" : "crashed", /log ?in|auth|credential/i.test(err) ? "Claude Code is not signed in. Run `claude` in a terminal and sign in." : `Claude Code stopped without an answer. ${err.trim().split("\n").at(-1) ?? ""}`.trim()));
      const text = String(result.result ?? "").trim();
      if (result.is_error || result.subtype !== "success") {
        if (/limit|resets/i.test(text)) return no(new CliError("limit", `Your Claude plan has hit its usage limit: ${text}`));
        if (/log ?in|auth|credential|401/i.test(text)) return no(new CliError("login", "Claude Code is not signed in. Run `claude` in a terminal and sign in."));
        if (result.subtype === "error_max_turns") return no(new CliError("turns", "I stopped after too many steps. What I made so far is on the board."));
        return no(new CliError("error", `Claude Code could not finish: ${text.slice(0, 240) || result.subtype}`));
      }
      ok(text);
    }));
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The same turn through Google's Antigravity CLI (`agy`), signed in with the user's Google account. Used when Claude
// Code is at its plan limit (DOT_RUNTIME=auto, the default) or always (DOT_RUNTIME=agy). Its built-in shell, file and
// URL tools are denied: like Claude, it can only use Hitlab's tools for the Dot. It runs Claude models from the
// Antigravity plan by default (AGY_MODEL, without the -low/-medium/-high suffix, which follows the effort).
export const RUNTIME = (env("DOT_RUNTIME") || "auto").toLowerCase() as "auto" | "claude" | "agy";
const AGY_MODEL = env("AGY_MODEL") || "claude-opus-5-5";

export function agyBin() {
  if (env("HITLAB_AGY")) return env("HITLAB_AGY")!;
  const local = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "agy", "bin", "agy.exe") : "";
  return local && existsSync(local) ? local : "agy";
}
export function agyEnv(): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(ANTHROPIC|CLAUDE|GEMINI_API|GOOGLE_API)/i.test(k) && !/KEY|SECRET|TOKEN|PASSWORD/i.test(k)) out[k] = v;
  return out;
}
const AGY_SETTINGS = JSON.stringify({ toolPermission: "request-review", allowNonWorkspaceAccess: false, useG1Credits: false,
  permissions: { allow: ["mcp(hitlab/*)"], deny: ["command(*)", "write_file(*)", "read_file(*)", "read_url(*)", "execute_url(*)"] } });

export function runAgy(i: TurnInput, on: TurnEvents = {}): Promise<string> {
  const effort = i.effort === "xhigh" ? "high" : i.effort, model = `${AGY_MODEL.replace(/-(low|medium|high)$/, "")}-${effort}`;
  const cwd = join(tmpdir(), "hitlab-agy", String(Date.now()) + Math.random().toString(36).slice(2, 6)); mkdirSync(join(cwd, ".agents"), { recursive: true });
  writeFileSync(join(cwd, ".agents", "mcp_config.json"), JSON.stringify({ mcpServers: { hitlab: { serverUrl: i.mcpUrl, timeoutSeconds: 600 } } }));
  const bin = agyBin(), [cmd, pre] = /\.(m?js|ts)$/.test(bin) ? [process.execPath, [bin]] : [bin, []];
  const p = spawn(cmd, [...pre, "--model", model, "--effort", effort, "--input-format", "stream-json", "--output-format", "stream-json", "--disable-slash-commands", "--sandbox", "--settings", AGY_SETTINGS],
    { cwd, env: agyEnv(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  // agy has no system-prompt flag and takes no inline images: the job goes first in the prompt.
  const prompt = `<system_instructions>\n${i.system}\nYour tools are on the MCP server "hitlab": call them with call_mcp_tool. Do not try to read files.\n</system_instructions>\n${i.images?.length ? "(Images attached to this message cannot be shown to you here; ask for a description if you need them.)\n" : ""}${i.prompt}`;
  p.stdin!.on("error", () => {});
  p.stdin!.write(JSON.stringify({ event: "user", message: { content: prompt } }) + "\n");
  return new Promise((ok, no) => {
    let buf = "", err = "", said = "", result: any, done = false;
    const finish = (f: () => void) => { if (done) return; done = true; clearTimeout(late); i.signal.removeEventListener("abort", stop); f(); };
    const stop = () => { p.kill(); finish(() => no(new CliError("stopped", "Stopped."))); };
    const late = setTimeout(() => { p.kill(); finish(() => no(new CliError("timeout", "The turn took longer than 20 minutes and was stopped. What was made so far is on the board."))); }, TURN_MS);
    i.signal.addEventListener("abort", stop, { once: true });
    p.stdout!.setEncoding("utf8").on("data", (d: string) => {
      buf += d;
      for (let k = buf.indexOf("\n"); k >= 0; k = buf.indexOf("\n")) {
        const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); if (!line) continue;
        let e: any; try { e = JSON.parse(line); } catch { continue; }
        const su = e.event === "step_update" ? e.step_update : null;
        if (su?.step_type === "agent_response" && typeof su.text_delta === "string") { said += su.text_delta; on.text?.(said); }
        else if (su && su.step_type !== "agent_response" && su.step_type !== "user_input") said = "";
        else if (e.event === "result" && e.result) { result = e.result; p.stdin!.end(); }
      }
    });
    p.stderr!.setEncoding("utf8").on("data", (d: string) => { err = (err + d).slice(-2000); });
    p.on("error", () => finish(() => no(new CliError("missing", "The Antigravity CLI (agy) was not found. Install it and sign in with Google."))));
    p.on("close", () => finish(() => {
      if (!result) return no(new CliError(/log ?in|auth|oauth|sign in|credential/i.test(err) ? "login" : "crashed", /log ?in|auth|oauth|sign in|credential/i.test(err) ? "Antigravity is not signed in. Run `agy` in a terminal and sign in with Google." : `Antigravity stopped without an answer. ${err.trim().split("\n").at(-1) ?? ""}`.trim()));
      const text = String(result.response ?? "").trim(), msg = result.error?.message || (typeof result.error === "string" ? result.error : "") || text || String(result.status ?? "");
      if (!/^success$/i.test(String(result.status ?? ""))) {
        if (/credit|quota|usage limit|rate limit|exhausted|resets/i.test(msg)) return no(new CliError("limit", `Antigravity is at its usage limit too: ${msg.slice(0, 200)}`));
        return no(new CliError("error", `Antigravity could not finish: ${msg.slice(0, 240)}`));
      }
      ok(text);
    }));
  });
}

/** A Dot turn on the configured runtime. In auto mode a Claude plan limit (or no Claude Code) hands the turn to Antigravity. */
export async function runTurn(i: TurnInput, on: TurnEvents = {}): Promise<string> {
  if (RUNTIME === "agy") return runAgy(i, on);
  try { return await runCli(i, on); }
  catch (e) {
    if (RUNTIME !== "auto" || !(e instanceof CliError) || !["limit", "login", "missing"].includes(e.kind) || i.signal.aborted) throw e;
    on.note?.(e.kind === "limit" ? "Claude is at its plan limit, so this turn runs through Antigravity." : "Claude Code is not available, so this turn runs through Antigravity.");
    try { return await runAgy(i, on); }
    catch (f) { if (f instanceof CliError && (f.kind === "missing" || f.kind === "login")) throw e; throw f; }
  }
}
