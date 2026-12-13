// A stand-in for the Antigravity CLI (`agy`) in tests: reads its MCP server from .agents/mcp_config.json in its folder,
// speaks agy's stream-json (step_update / result events), runs the scripted tool calls and answers. FAKE_AGY_FAIL fails it.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2), opt = (k: string) => args[args.indexOf(k) + 1];
const out = (o: unknown) => process.stdout.write(JSON.stringify(o) + "\n");
// listening (one-shot, `-p`): answers as an audio model would, after checking it was sandboxed and given only the clip
if (args.includes("-p")) {
  const { readdirSync } = await import("node:fs");
  const files = readdirSync(process.cwd()), settings = JSON.parse(opt("--settings")), text = opt("-p");
  const L = { sandbox: args.includes("--sandbox"), files, settings, prompt: text, schema: args.includes("--json-schema"), model: opt("--model"), env: Object.keys(process.env).filter((k) => /ANTHROPIC|KEY|TOKEN|SECRET/i.test(k)) };
  if (process.env.FAKE_LISTEN_LOG) writeFileSync(process.env.FAKE_LISTEN_LOG, JSON.stringify(L, null, 1));
  if (process.env.FAKE_AGY_FAIL) { out({ status: "ERROR", error: { message: process.env.FAKE_AGY_FAIL } }); process.exit(0); }
  if (!L.schema) { out({ status: "SUCCESS", response: "At 44.5 s the full beat drops in under the chorus: kick and bass land together on the downbeat." }); process.exit(0); }
  const sec = (start: number, end: number, label: string, feel: string) => ({ start, end, label, feel, energy: 0.6, lyricMeaning: "She tells him she will give him whatever he asks.", delivery: "Breathy, close", instrumentation: "Reggaeton beat, synth plucks", contrast: "Opens up", goodFor: "A reveal" });
  out({ status: "SUCCESS", model: opt("--model"), structured_output: {
    identity: { label: "Sunlit Latin-pop flirt", tagline: "A summer come-on with a dembow heartbeat", description: "A bright reggaeton-pop song sung in Spanish by a female lead." },
    genres: [{ name: "Latin pop", why: "Spanish vocal hooks over a pop structure" }, { name: "Reggaeton", why: "Dembow rhythm throughout" }],
    characteristics: { pace: { label: "Mid-tempo sway", detail: "About 107 BPM, made for hips not jumps" }, vocals: { label: "Female lead, group chorus", detail: "Close and breathy verses, a chanted chorus" }, production: { label: "Clean and warm", detail: "Plucks, guitar, dembow drums" } },
    mood: ["flirtatious", "sunny", "confident"], emotionalArc: "From an invitation to a celebration.",
    emotions: [{ word: "Flirtatious", meaning: "Playful invitation", evidence: "The breathy verse delivery", start: 8.9, end: 28.9 }, { word: "Euphoric", meaning: "Release in the chorus", evidence: "The full beat and group voices", start: 44.5, end: 62.2 }],
    theme: { statement: "Desire offered without conditions", perspective: "A woman addressing the man she saw from her balcony", whoUnderstands: "Spanish speakers follow it; everyone gets 'Morenito' and the chant." },
    lyrics: { languages: ["Spanish"], meaning: "She saw him from the balcony and offers him anything he asks for.",
      lines: [{ start: 30, end: 34, text: "Morenito, desde ese momento", translation: "Morenito, since that moment", clarity: "clear" }, { start: 34, end: 38, text: "Pídeme lo que quieras, yo te lo daré", translation: "Ask me for whatever you want, I'll give it to you", clarity: "clear" }, { start: 63, end: 66, text: "Los lentos perfumes que me marean", translation: "The slow perfumes that make me dizzy", clarity: "probable" }],
      hookLines: [{ text: "Pídeme lo que quieras, yo te lo daré", translation: "Ask me for whatever you want, I'll give it to you", why: "The promise the whole song turns on", landsWithoutTranslation: false }, { text: "Morenito", translation: "Dark-haired one", why: "A name anyone can sing", landsWithoutTranslation: true }] },
    sections: [sec(0, 8.9, "intro", "A warm, sparse opening"), sec(8.9, 28.9, "verse", "Close and flirty"), sec(28.9, 44.5, "pre-chorus", "Lifting"), sec(44.5, 62.2, "chorus", "Full and euphoric"), sec(62.2, 80.0, "verse", "Back to the flirt"), sec(80.0, 115.6, "chorus", "Big"), sec(115.6, 136.0, "chorus", "The last lift")],
    moments: [{ title: "The Morenito drop", kind: "drop", start: 44.3, end: 62.4, contour: "Rises, then lands", character: "Full beat in", feeling: "Release", cutPoints: [{ time: 44.5, what: "the beat drops on the downbeat" }], suits: ["transition", "reveal"], participation: "Cut to the reveal on the drop", effort: "low", loopable: false, standalone: true }],
    scenes: [{ name: "Beach bar sunset", why: "Warm, slow-hip groove" }], lifeMoments: [{ title: "Getting ready to go out", description: "Mirror, outfit, the chorus hits", start: 44.5, end: 62.2 }],
    visualWorlds: [{ name: "Balcony summer", aesthetic: "Sun-bleached, golden-hour", environments: ["balcony", "street below"], communities: ["summer travellers"], cues: ["the drop at 44.5 s"] }],
    soundsLike: [{ title: "Despacito", artist: "Luis Fonsi", why: "Mid-tempo Latin-pop seduction" }], unsure: ["Some second-verse words"] } });
  process.exit(0);
}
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
