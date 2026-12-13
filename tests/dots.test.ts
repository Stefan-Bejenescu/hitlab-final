// End to end: the real server on a copy of the data, with a stand-in for the Claude Code CLI that calls the Dots' tools
// through the MCP endpoint exactly as the CLI would. No model, no paid calls.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), DATA = mkdtempSync(join(tmpdir(), "hitlab-test-"));
const SCRIPT = join(DATA, "script.json"), LOG = join(DATA, "log.json"), PORT = 4300 + Math.floor(Math.random() * 500), BASE = `http://localhost:${PORT}`;
const BOARD = "a61a9ef3-3aa3", SONG = "3c97d4ae-2d31", SONG_CARD = "5a524c17-9c69";
const FFMPEG = "D:/HackStage/audience-simulator/tools/ffmpeg/ffmpeg.exe";
let server: ChildProcess;

const api = async (path: string, body?: unknown) => { const r = await fetch(BASE + path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j: any = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
async function turn(dot: string, script: unknown[], ask: Record<string, unknown>) {
  writeFileSync(SCRIPT, JSON.stringify(script)); rmSync(LOG, { force: true });
  const before = (await api(`/api/thread?board=${BOARD}&dot=${dot}`)).messages.length;
  await api("/api/ask", { board: BOARD, dot, ...ask });
  for (let k = 0; k < 600; k++) {
    const t = await api(`/api/thread?board=${BOARD}&dot=${dot}`);
    if (t.messages.length >= before + 2 && !t.running) return { reply: t.messages.at(-1), log: existsSync(LOG) ? JSON.parse(readFileSync(LOG, "utf8")) : null };
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("The turn did not finish.");
}
const board = () => api(`/api/boards/${BOARD}`);

before(async () => {
  mkdirSync(join(DATA, "files"), { recursive: true });
  cpSync(join(ROOT, "data", "db.json"), join(DATA, "db.json"));
  cpSync(join(ROOT, "data", "knowledge.db"), join(DATA, "knowledge.db"));
  { // the wiki test starts from an empty wiki and no research agenda, whatever the live wiki holds
    const { DatabaseSync } = await import("node:sqlite"); const k = new DatabaseSync(join(DATA, "knowledge.db"));
    for (const t of ["article", "article_rev", "article_about", "article_link", "article_evidence", "article_vec", "article_fts", "inquiry"]) { try { k.exec(`DELETE FROM ${t}`); } catch { /* not created yet */ } }
    k.close();
  }
  cpSync(join(ROOT, "data", "files", SONG), join(DATA, "files", SONG));
  cpSync(join(ROOT, "data", "dna", "song-dna"), join(DATA, "dna", "song-dna"), { recursive: true });
  // the song's measurements, if this computer has made them (otherwise the test measures it: Beat This!, Demucs, Whisper)
  const measured = join(ROOT, "data", "dna", "listen", `${SONG}.measure.json`);
  if (existsSync(measured)) { mkdirSync(join(DATA, "dna", "listen"), { recursive: true }); cpSync(measured, join(DATA, "dna", "listen", `${SONG}.measure.json`)); }
  // a 6-second test video with a tone, registered as an asset on the board
  execFileSync(FFMPEG, ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=6", "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-f", "mp4", join(DATA, "files", "testclip-0001")]);
  const db = JSON.parse(readFileSync(join(DATA, "db.json"), "utf8"));
  db.assets["testclip-0001"] = { id: "testclip-0001", kind: "video", name: "Test clip", type: "video/mp4", made: Date.now(), dur: 6, w: 640, h: 360 };
  const B = db.boards[BOARD]; delete B.ideaZone; // start from the project's own cards, whatever the live board holds now
  B.items = B.items.filter((i: any) => ["label", "artist", "song", "audience"].includes(i.t) || i.t === "link");
  const kept = new Set(B.items.filter((i: any) => i.t !== "link").map((i: any) => i.id)); B.items = B.items.filter((i: any) => i.t !== "link" || (kept.has(i.from) && kept.has(i.to)));
  db.boards[BOARD].assets.push("testclip-0001");
  db.boards[BOARD].items.push({ id: "clipcard-0001", t: "vid", a: "testclip-0001", x: 0, y: 600, w: 260, h: 146 });
  writeFileSync(join(DATA, "db.json"), JSON.stringify(db));
  server = spawn(process.execPath, [join(ROOT, "server", "main.ts")], { env: { ...process.env, HITLAB_DATA: DATA, PORT: String(PORT), HITLAB_CLAUDE: join(ROOT, "tests", "fake-claude.ts"), HITLAB_AGY: join(ROOT, "tests", "fake-agy.ts"), FAKE_CLAUDE_SCRIPT_FILE: SCRIPT, FAKE_CLAUDE_LOG: LOG, FAKE_LISTEN_LOG: join(DATA, "listen.json"), ANTHROPIC_BASE_URL: "http://should-not-leak" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((ok) => server.stdout!.on("data", (d) => String(d).includes("running") && ok()));
});
after(() => { server?.kill(); });

test("the CLI gets only the Dot's tools, no secrets, and the job in its prompt", async () => {
  const { reply, log } = await turn("byte", [{ name: "kb_pack" }, { name: "board_read" }], { recipe: "ideas" });
  assert.equal(reply.from, "dot"); assert.ok(!reply.error, reply.text);
  assert.equal(log.args.tools, ""); assert.equal(log.args.allowed, "mcp__hitlab"); assert.equal(log.args.effort, "high");
  assert.deepEqual(log.env, [], "no API keys or Anthropic settings reach the CLI");
  assert.ok(log.tools.includes("web_search") && log.tools.includes("kb_add_facts") && !log.tools.includes("snippet_cut") && !log.tools.includes("edit_build"));
  assert.match(log.prompt, /<job>[\s\S]*Suggest three content ideas/); assert.match(log.prompt, /<knowledge>[\s\S]*Brand rules/); assert.match(log.prompt, /Artist: INNA \{artist:inna\}/);
  assert.match(log.calls[0].text, /INNA/); assert.ok(log.calls[0].text.length > 3000, "the artist pack is substantial");
  assert.match(log.calls[1].text, /song "INNA - Morenito"/);
});

test("Echo measures the song and cuts snippets onto the board, linked to the song", async () => {
  const { reply, log } = await turn("echo", [{ name: "song_analysis" }, { name: "snippet_cut", args: { start: 40, end: 52, name: "The hook", kind: "hook", why: "drop" } }, { name: "snippet_cut", args: { start: 40, end: 400, name: "Too long", kind: "loop" } }], { recipe: "moments" });
  assert.ok(!log.calls[0].isError, log.calls[0].text);
  const a = JSON.parse(log.calls[0].text); assert.ok(a.bpm > 60 && a.bpm < 200); assert.ok(a.sections.length >= 2); assert.ok(a.hooks.length >= 1);
  assert.ok(!log.calls[1].isError); assert.ok(log.calls[2].isError, "a snippet past the end of the song is refused"); assert.match(log.calls[2].text, /136/);
  assert.equal(reply.cards.length, 1);
  const b = await board(), part = b.items.find((i: any) => i.id === reply.cards[0]);
  assert.equal(part.t, "part"); assert.equal(part.by, "echo"); assert.equal(part.s, 40);
  assert.ok(b.items.some((i: any) => i.t === "link" && i.from === SONG_CARD && i.to === part.id));
  assert.ok(!log.tools.includes("web_search"));
});

test("Byte fills the board with grounded Idea cards in a grid; invented facts and moments are refused", async () => {
  const inna = await api("/api/kb/get?id=artist:inna"), hit = "f" + (Object.values(inna.topics)[0] as any)[0].id;
  const idea = (n: number, extra: Record<string, unknown> = {}) => ({ name: "idea_create", args: { title: `Idea ${n}`, summary: `A grounded idea number ${n}.`, insight: "Her fans grew up dancing to her in Romanian clubs.", hook: "Two dancers mirror each other.", mechanic: "Mirror the move on the drop.", feel: "Bouncy and confident; the mirror flips on the chorus hit.", why: "Her audience dances.", friction: "low", facts: [hit], song_start: 10, song_end: 22, moment_label: "Drop", tags: ["dance"], ...extra } });
  const { reply, log } = await turn("byte", [
    { name: "kb_search", args: { query: "dance challenge", type: "format" } },
    idea(0, { facts: ["f99999999"] }),
    idea(0, { song_end: 999 }),
    ...[1, 2, 3, 4, 5, 6].map((n) => idea(n)),
  ], { text: "", recipe: "ideate" });
  assert.match(log.prompt, /up to twelve Idea cards/);
  assert.ok(log.calls[1].isError); assert.match(log.calls[1].text, /do not exist/);
  assert.ok(log.calls[2].isError); assert.match(log.calls[2].text, /inside the song/);
  assert.ok(log.calls.slice(3).every((c: any) => !c.isError), JSON.stringify(log.calls.slice(3)));
  assert.equal(reply.cards.length, 6);
  const b = await board(), ideas = reply.cards.map((id: string) => b.items.find((i: any) => i.id === id));
  assert.ok(ideas.every((i: any) => i.t === "idea" && i.by === "byte" && i.facts[0] === hit));
  assert.deepEqual(ideas[0].blocks.map((x: any) => x.type), ["text", "snippet", "pitch"]);
  assert.equal(ideas[0].blocks[1].asset, SONG);
  // four across, then a new row: no two ideas overlap
  assert.equal(new Set(ideas.slice(0, 4).map((i: any) => i.y)).size, 1); assert.ok(ideas[4].y > ideas[0].y);
  for (const a of ideas) for (const o of b.items) if (o !== a && o.t !== "link") assert.ok(a.x + a.w <= o.x || a.x >= o.x + o.w || a.y + a.h <= o.y || a.y >= o.y + o.h, `${a.title} overlaps ${o.id}`);

  // develop one: Byte adds a format and a script inside the idea, and the board describes it in full
  const id = ideas[0].id;
  const dev = await turn("byte", [
    { name: "board_read", args: { card: id } },
    { name: "idea_update", args: { id, add: [
      { type: "format", premise: "Mirror the drop", mechanic: "mirror", stages: [{ name: "Setup", desc: "Two people face each other" }], keep: ["the drop"], change: ["the place"], why: ["easy"], variations: [] },
      { type: "script", objective: "Make people try it", duration: 12, songStart: 10, events: [{ start: 0, end: 4, title: "Hook", visual: "Faces close", sync: true }] },
    ] } },
    { name: "idea_update", args: { id: SONG_CARD, title: "x" } },
  ], { text: "", recipe: "develop", cards: [id] });
  assert.match(dev.log.calls[0].text, /Hook: Two dancers mirror/);
  assert.ok(!dev.log.calls[1].isError, dev.log.calls[1].text); assert.ok(dev.log.calls[2].isError);
  const after = (await board()).items.find((i: any) => i.id === id);
  assert.deepEqual(after.blocks.map((x: any) => x.type), ["text", "snippet", "pitch", "format", "script"]);
  assert.ok(after.blocks.every((x: any) => x.id));
});

test("Dots read the song's feel from its Song DNA, and remove cards only when asked, for good", async () => {
  const { reply, log } = await turn("byte", [{ name: "song_dna", args: {} }, { name: "board_read", args: {} }], { text: "How does the song feel?" });
  assert.ok(!reply.error, reply.text);
  const brief = JSON.stringify(log); assert.match(brief, /\\"signature\\":/); assert.match(brief, /\\"emotions\\":\[/); assert.doesNotMatch(brief, /waveformPeaks|embedding/);
  // a stale page: it loaded the board before the Dot deleted anything
  const stale = await board(); delete stale.assetData;
  const ideas = stale.items.filter((i: any) => i.t === "idea"), two = ideas.slice(0, 2).map((i: any) => i.id), song = stale.items.find((i: any) => i.t === "song").id;
  assert.ok(two.length === 2, "the ideation test leaves ideas on the board");
  const r = await turn("byte", [{ name: "card_delete", args: { cards: [song] } }, { name: "card_delete", args: { cards: two } }], { text: "Remove those two ideas." });
  assert.ok(!r.reply.error, r.reply.text); assert.match(JSON.stringify(r.log), /project card/);
  const after = await board(); assert.ok(!after.items.some((i: any) => two.includes(i.id))); assert.ok(after.items.some((i: any) => i.id === song));
  assert.ok(!after.items.some((i: any) => i.t === "link" && (two.includes(i.from) || two.includes(i.to))));
  await fetch(`${BASE}/api/boards/${BOARD}`, { method: "PUT", body: JSON.stringify({ ...stale, removed: [] }) });
  assert.ok(!(await board()).items.some((i: any) => two.includes(i.id)), "a stale save must not bring deleted cards back");
});

test("Byte writes the Audience DNA segments, each citing real facts", async () => {
  const inna = await api("/api/kb/get?id=artist:inna"), f = "f" + (Object.values(inna.topics)[0] as any)[0].id;
  const seg = (name: string, type: string, facts = [f]) => ({ name, type, summary: `People in the ${name} segment.`, demographics: ["Mostly 18-24 on TikTok"], psychographics: ["Proud of a local star"], digitalBehaviour: ["Watch TikTok at night"], contentPreferences: ["Dance clips"], musicAdoptionDrivers: { consumers: ["A hook they can sing"], creators: ["An easy move"] }, facts });
  const { reply, log } = await turn("byte", [
    { name: "audience_write", args: { segments: [seg("Home crowd", "core", ["f99999999"]), seg("Nostalgists", "adjacent"), seg("Latin fans", "potential")] } },
    { name: "audience_write", args: { segments: [seg("Home crowd", "core"), seg("Nostalgists", "adjacent"), seg("Latin fans", "potential")], gaps: ["No TikTok sound data"] } },
  ], { text: "", recipe: "audience" });
  assert.ok(!reply.error, reply.text);
  assert.match(JSON.stringify(log), /These fact ids do not exist: f99999999/);
  const d = await api("/api/dna/audience/artist%3Ainna");
  assert.equal(d.profile.by, "byte"); assert.deepEqual(d.segments.map((s: any) => s.type), ["core", "adjacent", "potential"]);
  assert.equal(d.segments[0].evidence[0].id, f); assert.deepEqual(d.profile.gaps, ["No TikTok sound data"]);
});

test("Dots think from the wiki: articles link, revise safely and keep their evidence behind them; research questions loop", async () => {
  const inna = await api("/api/kb/get?id=artist:inna"), fact = (Object.values(inna.topics)[0] as any)[0];
  const prose = (more: string) => `${more} Romanian listeners in their twenties met INNA as the soundtrack of their first nights out, so for them her music is less a current release than a memory of a whole era. That reading is an interpretation of what fans write under her old videos, not a measured fact. ${"It shows in how they talk about the late 2000s, in the pride of a Romanian act charting abroad, and in a nostalgia that is half joke and half sincere. ".repeat(3)}`;
  const one = await turn("byte", [
    { name: "wiki_write", args: { title: "INNA across her audiences", scope: "artist", about: ["artist:inna"], summary: "What INNA means differs by audience: a memory of a whole era at home, a current club name abroad.", body: prose(`At home she is a memory {f${fact.id}}; see [[romanian-2000s-club-nostalgia]] and [[club-kids-abroad]].`) } },
    { name: "wiki_write", args: { title: "INNA across her audiences", scope: "artist", summary: "A second writer who did not read the first one at all.", body: prose("Overwrite.") } },
    { name: "wiki_write", args: { title: "Romanian 2000s club nostalgia", scope: "culture", summary: "Why the late-2000s Romanian club era is a shared, half-ironic memory for people now in their late twenties.", body: prose("The era is back as a joke and a feeling, see [[inna-across-her-audiences]].") } },
    { name: "wiki_write", args: { title: "Nobody", scope: "artist", about: ["artist:nobody-at-all"], summary: "An article about an entity that is not in the structured base.", body: prose("x") } },
    { name: "wiki_read", args: { slug: "inna-across-her-audiences" } },
    { name: "wiki_evidence", args: { slug: "inna-across-her-audiences" } },
    { name: "wiki_append", args: { slug: "romanian-2000s-club-nostalgia", passage: "A counter-example: on TikTok the same era is also mocked by teenagers who never lived it, which is a different, outsider nostalgia." } },
    { name: "wiki_search", args: { query: "nostalgia for the club era" } },
    { name: "research_commission", args: { question: "Which Romanian internet communities keep the late-2000s club era alive, and how do they post about it?", why: "Followers aged 25-34 dominate and the nostalgia article has no communities in it yet.", about: ["artist:inna"] } },
    { name: "research_agenda", args: {} },
  ], { text: "", recipe: "deepen" });
  const c = one.log.calls;
  assert.match(one.log.prompt, /<job>[\s\S]*Deepen the team's understanding/); assert.match(one.log.prompt, /The wiki is empty/);
  assert.ok(!c[0].isError, c[0].text); assert.match(c[0].text, /club-kids-abroad/, "a link to an unwritten article is a gap");
  assert.ok(c[1].isError); assert.match(c[1].text, /already exists at revision 1/);
  assert.ok(!c[2].isError, c[2].text); assert.ok(c[3].isError); assert.match(c[3].text, /do not exist/);
  assert.match(c[4].text, /Linked from: \[\[romanian-2000s-club-nostalgia\]\]/); assert.match(c[4].text, /Rests on 1 facts/); assert.doesNotMatch(c[4].text, /\{f\d+\}/, "evidence markers stay out of the prose");
  assert.ok(c[5].text.includes(fact.text.slice(0, 40)));
  assert.match(c[6].text, /revision 2/); assert.match(c[7].text, /romanian-2000s-club-nostalgia/);
  assert.match(c[8].text, /On the agenda as #(\d+)/); assert.match(c[9].text, /keep the late-2000s club era alive[\s\S]*because Followers/);
  const q = Number(/#(\d+)/.exec(c[8].text)![1]);

  // the next turn starts from the map, not from facts; ideas grow from articles that exist
  const two = await turn("byte", [
    { name: "research_close", args: { id: q, status: "done", outcome: "Found the communities; they are in the nostalgia article.", articles: ["romanian-2000s-club-nostalgia"] } },
    { name: "idea_create", args: { title: "Back to 2009", summary: "A look from 2009 turns into tonight's on the chorus.", insight: "For this audience the song is a memory of their first nights out.", hook: "A 2009 photo held to the camera.", mechanic: "Old photo, then the same pose today.", why: "Everyone has the photo and wants to show how far they came.", friction: "low", draws_on: ["no-such-article"] } },
    { name: "idea_create", args: { title: "Back to 2009", summary: "A look from 2009 turns into tonight's on the chorus.", insight: "For this audience the song is a memory of their first nights out.", hook: "A 2009 photo held to the camera.", mechanic: "Old photo, then the same pose today.", why: "Everyone has the photo and wants to show how far they came.", friction: "low", draws_on: ["romanian-2000s-club-nostalgia"] } },
  ], { text: "One idea from the nostalgia article." });
  assert.match(two.log.prompt, /<knowledge>[\s\S]*\[\[inna-across-her-audiences\]\] INNA across her audiences \(artist\)/);
  assert.match(two.log.prompt, /Linked but not written yet: club-kids-abroad/);
  assert.doesNotMatch(two.log.prompt.split("<board>")[0], /\{f\d+\}/, "no fact dumps in the turn's context");
  assert.ok(!two.log.calls[0].isError); assert.ok(two.log.calls[1].isError); assert.ok(!two.log.calls[2].isError, two.log.calls[2].text);
  const idea = (await board()).items.find((i: any) => i.id === two.reply.cards[0]);
  assert.deepEqual(idea.wiki, ["romanian-2000s-club-nostalgia"]); assert.match(idea.blocks.find((b: any) => b.type === "pitch").insight, /first nights out/);

  // what the page reads
  const w = await api(`/api/wiki?board=${BOARD}`);
  assert.ok(w.about.includes("artist:inna")); assert.equal(w.articles.length, 2); assert.equal(w.agenda.length, 0); assert.equal(w.closed[0].id, q);
  const a = await api("/api/wiki/a/inna-across-her-audiences");
  assert.doesNotMatch(a.body, /\{f\d+\}/); assert.equal(a.evidence.items.length, 1); assert.equal(a.backlinks[0].slug, "romanian-2000s-club-nostalgia");
});

test("Cut edits a script, the song and the clips into a finished video, and checks the render", async () => {
  const before = await board(), idea = before.items.find((i: any) => i.t === "idea"); assert.ok(idea, "the ideation test leaves ideas");
  const scripted = await turn("byte", [{ name: "idea_update", args: { id: idea.id, add: [{ type: "script", objective: "Stop the scroll on the balcony line", duration: 6, songStart: 40, aspect: "9:16", events: [{ start: 0, end: 2.2, title: "Hook", visual: "A face, close", text: "POV: you saw him from the balcony" }, { start: 2.2, end: 6, title: "Payoff", visual: "The reveal on the drop", sync: true, transition: "flash" }] }] } }], { text: "Script it." });
  assert.ok(scripted.log, JSON.stringify(scripted.reply)); assert.ok(!scripted.log.calls[0].isError, scripted.log.calls[0].text);
  const shots = (until2: number) => [{ asset: "clipcard-0001", in: 0.5, until: 2.2, move: "push" }, { asset: "testclip-0001", in: 1, until: until2, transition: "flash", move: "punch", focus: { x: 0.3, y: 0.5 } }, { asset: "testclip-0001", in: 3.5, until: 6, transition: "dissolve", sound: 0.3 }];
  const { reply, log } = await turn("cut", [
    { name: "footage_look", args: { asset: "clipcard-0001" } },
    { name: "card_update", args: { id: "clipcard-0001", note: "Colour bars, static camera." } },
    { name: "edit_brief", args: { idea: idea.id } },
    { name: "edit_build", args: { title: "Too long", idea: idea.id, start: 40, duration: 12, shots: [{ asset: "testclip-0001", in: 0, until: 12 }] } },
    { name: "edit_build", args: { title: "Clash", idea: idea.id, start: 40, duration: 6, shots: shots(4.4), captions: [{ text: "One", start: 0, end: 2, style: "caption" }, { text: "Two", start: 1, end: 3, style: "caption" }] } },
    { name: "edit_build", args: { title: "Test edit", idea: idea.id, start: 40, duration: 6, look: { grade: "warm", vignette: true }, lyrics: "translated", shots: shots(4.3), captions: [{ text: "POV: you saw him from the balcony", start: 0.1, end: 2.2, style: "hook", animate: "words" }, { text: "summer 2026", start: 0.2, end: 3, style: "label" }] } },
  ], { recipe: "edit", cards: [idea.id] });
  assert.ok(!log.calls[0].isError, log.calls[0].text); assert.ok(log.calls[0].image, "Cut sees the frames");
  assert.ok(JSON.parse(log.calls[0].text).measured.shots.length >= 1);
  assert.match(log.prompt, /<job>[\s\S]*Open strong/);
  const brief = JSON.parse(log.calls[2].text);
  assert.equal(brief.idea.card, idea.id); assert.ok(brief.script.events.length >= 1); assert.ok(brief.song.bars.length >= 2 && brief.song.bars.every((x: number) => x >= -0.01));
  assert.ok(brief.footage.some((f: any) => f.card === "clipcard-0001" && f.note === "Colour bars, static camera."));
  assert.ok(log.calls[3].isError); assert.match(log.calls[3].text, /clip is 6\.00 s long/);
  assert.ok(log.calls[4].isError); assert.match(log.calls[4].text, /overlap/);
  assert.ok(!log.calls[5].isError, log.calls[5].text); assert.match(log.calls[5].text, /in by flash/); assert.match(log.calls[5].text, /Text .* hook\/middle: "POV/);
  const editId = reply.cards.find((id: string) => id !== "clipcard-0001");
  let b = await board(); assert.equal(b.items.find((i: any) => i.id === "clipcard-0001").note, "Colour bars, static camera.");
  const card = b.items.find((i: any) => i.id === editId); assert.equal(card.plan.v, 2);
  const beats = new Set(b.assetData[SONG].analysis.beats.map((x: number) => (x - card.plan.start).toFixed(2)));
  assert.ok(beats.has(card.plan.shots[0].end.toFixed(2)), `the first cut (${card.plan.shots[0].end}) lands on a beat`);
  assert.ok(b.items.some((i: any) => i.t === "link" && i.from === idea.id && i.to === editId));
  // Cut renders and sees the result
  const r1 = await turn("cut", [{ name: "render_edit", args: { card: editId } }], { text: "Render it." });
  assert.ok(r1.log, JSON.stringify(r1.reply)); assert.ok(!r1.log.calls[0].isError, r1.log.calls[0].text); assert.ok(r1.log.calls[0].image, "Cut sees frames of its render"); assert.match(r1.log.calls[0].text, /shot 1/);
  b = await board(); const e = b.items.find((i: any) => i.id === editId); assert.equal(e.status, "done", e.error);
  const r = await fetch(`${BASE}/files/${e.output}`, { headers: { range: "bytes=0-99" } }); assert.equal(r.status, 206);
  const info = JSON.parse(execFileSync(FFMPEG.replace("ffmpeg.exe", "ffprobe.exe"), ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", join(DATA, "files", e.output)], { encoding: "utf8" }));
  const v = info.streams.find((x: any) => x.codec_type === "video"); assert.equal(v.width, 1080); assert.equal(v.height, 1920);
  assert.ok(info.streams.some((x: any) => x.codec_type === "audio")); assert.ok(Math.abs(Number(info.format.duration) - 6) < 0.15, `duration ${info.format.duration}`);
  // the Render button still renders an edit card from before (clips end to end)
  const old = await api(`/api/boards/${BOARD}`); delete old.assetData;
  old.items.push({ id: "oldedit-0001", t: "edit", title: "Old edit", x: 0, y: 900, w: 300, h: 330, plan: { song: SONG, start: 40, duration: 4, width: 1080, height: 1920, clips: [{ asset: "testclip-0001", in: 0, out: 2, at: 0 }, { asset: "testclip-0001", in: 3, out: 5, at: 2 }] } });
  await fetch(`${BASE}/api/boards/${BOARD}`, { method: "PUT", body: JSON.stringify(old) });
  await api("/api/render", { board: BOARD, card: "oldedit-0001" });
  for (let k = 0; k < 300; k++) { b = await board(); const o = b.items.find((i: any) => i.id === "oldedit-0001"); if (o.status === "done" || o.status === "failed") break; await new Promise((r) => setTimeout(r, 200)); }
  const o = b.items.find((i: any) => i.id === "oldedit-0001"); assert.equal(o.status, "done", o.error);
});

test("the song pipeline measures and listens to a song, and the team can read, quote and hear it", async () => {
  writeFileSync(SCRIPT, "[]");
  const st0 = await api(`/api/songs/${SONG}/listen`, { board: BOARD, again: true }); assert.equal(st0.state, "running");
  let st: any; for (let k = 0; k < 3000; k++) { st = await api(`/api/songs/${SONG}`); if (st.state !== "running") break; await new Promise((r) => setTimeout(r, 200)); }
  assert.equal(st.state, "done", st.error); assert.equal(st.heard, true);
  const L = JSON.parse(readFileSync(join(DATA, "listen.json"), "utf8"));
  assert.ok(L.sandbox && L.schema); assert.deepEqual(L.env, [], "no secrets reach the listening CLI");
  assert.deepEqual(L.settings.permissions.allow, ["read_file(*)"]); assert.ok(L.settings.permissions.deny.includes("command(*)") && L.settings.permissions.deny.includes("write_file(*)"));
  assert.deepEqual(L.files.sort(), ["schema.json", "track.mp3"], "the listener's folder holds only the song");
  assert.match(L.prompt, /Bar lines \(seconds\): 0\.\d+/); assert.match(L.prompt, /Tempo 10[67]\.\d BPM/);
  const d = await api(`/api/dna/song/${SONG}`);
  assert.equal(d.version, 7); assert.equal(d.signature.label, "Sunlit Latin-pop flirt"); assert.ok(Math.abs(d.temporal.bpm - 107.5) < 1.5, `tempo ${d.temporal.bpm}`);
  const S = d.temporal.sections; assert.equal(S[0].start, 0); assert.equal(S.at(-1).end, d.temporal.duration);
  for (let k = 1; k < S.length; k++) assert.equal(S[k].start, S[k - 1].end, "sections are contiguous");
  const bars = new Set(d.temporal.downbeats.map((x: number) => Math.round(x * 100) / 100));
  const drop = d.temporal.recommendedSnippets[0]; assert.ok(bars.has(drop.start), `the moment starts on a bar line (${drop.start})`); assert.equal(drop.syncCues[0].time, 44.5);
  assert.equal(S.find((x: any) => x.kind === "chorus").label, "Chorus 1");
  // the team reads it, quotes the lyrics and listens to a stretch itself
  for (let k = 0; k < 600 && (await api(`/api/thread?board=${BOARD}&dot=echo`)).running; k++) await new Promise((r) => setTimeout(r, 100));
  const { reply, log } = await turn("echo", [{ name: "song_dna" }, { name: "song_lyrics" }, { name: "song_listen", args: { start: 40, end: 52, question: "What lands on the downbeat at 44.5 s?" } }, { name: "song_listen", args: { start: 0, end: 90, question: "Too long a stretch to hear" } }, { name: "song_analysis" }, { name: "kb_search", args: { query: "Pídeme lo que quieras" } }], { text: "How does the song feel, and what does it say?" });
  assert.ok(!reply.error, reply.text);
  assert.match(log.calls[0].text, /Sunlit Latin-pop flirt/); assert.match(log.calls[0].text, /song_lyrics has every line/);
  const ly = JSON.parse(log.calls[1].text); assert.equal(ly.lines.length, 3); assert.equal(ly.hookLines[1].landsWithoutTranslation, true);
  assert.match(log.calls[2].text, /kick and bass land together/); assert.ok(log.calls[3].isError, "45 seconds at most");
  const an = JSON.parse(log.calls[4].text); assert.ok(an.sections.some((x: any) => x.label === "Chorus 1" && x.feel)); assert.ok(an.bars.length > 40);
  assert.match(log.calls[5].text, /Pídeme lo que quieras/, "the lyric lines are in the record");
  const lis = JSON.parse(readFileSync(join(DATA, "listen.json"), "utf8")); assert.deepEqual(lis.files, ["clip.mp3"]); assert.match(lis.prompt, /0:40\.0–0:52\.0/);
});

test("a person's save keeps a Dot's newer cards, and a failed CLI shows as an error", async () => {
  const stale = await board(); stale.rev = stale.items.find((i: any) => i.by === "byte")._r - 1; stale.items = stale.items.filter((i: any) => i.by !== "byte"); delete stale.assetData;
  const r = await fetch(`${BASE}/api/boards/${BOARD}`, { method: "PUT", body: JSON.stringify(stale) }).then((x) => x.json());
  assert.equal(r.merged, true); assert.ok((await board()).items.some((i: any) => i.by === "byte"));
  // even a page that claims the latest revision cannot erase cards it does not list as removed; a listed card does go
  const now = await board(), dotCards = now.items.filter((i: any) => i.by === "byte").map((i: any) => i.id); delete now.assetData;
  const put = (b: any) => fetch(`${BASE}/api/boards/${BOARD}`, { method: "PUT", body: JSON.stringify(b) }).then((x) => x.json());
  await put({ ...now, items: now.items.filter((i: any) => i.by !== "byte"), removed: [] });
  assert.deepEqual((await board()).items.filter((i: any) => i.by === "byte").map((i: any) => i.id), dotCards);
  const again = await board(); delete again.assetData;
  await put({ ...again, items: again.items.filter((i: any) => i.id !== dotCards[0]), removed: [dotCards[0]] });
  const after = await board(); assert.ok(!after.items.some((i: any) => i.id === dotCards[0])); assert.equal(after.items.filter((i: any) => i.by === "byte").length, dotCards.length - 1);
  assert.ok(!after.items.some((i: any) => i.t === "link" && (i.from === dotCards[0] || i.to === dotCards[0])));
  // Claude at its plan limit: the turn moves to Antigravity, with the same tools and no secrets; if that fails too, the person sees why
  const restart = async (extra: Record<string, string>) => {
    server.kill();
    server = spawn(process.execPath, [join(ROOT, "server", "main.ts")], { env: { ...process.env, HITLAB_DATA: DATA, PORT: String(PORT), HITLAB_CLAUDE: join(ROOT, "tests", "fake-claude.ts"), HITLAB_AGY: join(ROOT, "tests", "fake-agy.ts"), FAKE_CLAUDE_SCRIPT_FILE: SCRIPT, FAKE_CLAUDE_LOG: LOG, FAKE_CLAUDE_FAIL: "You've hit your weekly limit · resets Dec 15", ...extra }, stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((ok) => server.stdout!.on("data", (d) => String(d).includes("running") && ok()));
  };
  await restart({});
  const moved = await turn("byte", [{ name: "board_read", args: {} }], { text: "hello", recipe: "ideate" });
  assert.ok(!moved.reply.error, moved.reply.text); assert.match(moved.reply.text, /Antigravity answered: board_read/); assert.equal(moved.reply.model, "antigravity");
  assert.equal(moved.log.model, "claude-opus-5-5-high"); assert.equal(moved.log.effort, "high"); assert.ok(moved.log.sandbox);
  assert.deepEqual(moved.log.settings.permissions.allow, ["mcp(hitlab/*)"]); assert.ok(moved.log.settings.permissions.deny.includes("command(*)"));
  assert.deepEqual(moved.log.env, []); assert.match(moved.log.prompt, /^<system_instructions>\n[\s\S]*You are Byte/); assert.match(moved.log.prompt, /up to twelve Idea cards/);
  assert.ok(!moved.log.calls[0].isError);
  await restart({ FAKE_AGY_FAIL: "Quota exhausted for this week" });
  const { reply } = await turn("byte", [], { text: "hello" });
  assert.equal(reply.error, true); assert.match(reply.text, /usage limit too/);
});
