// The Dots' tools. Each Dot gets the shared tools plus its own: Byte researches, Echo listens, Cut sees and edits.
// Tools never write creative content themselves: they read, measure, check and file. The ideas come from the Dot.
import { z } from "zod";
import { db, board as getBoard, addItem, updateItem, linkItems, removeItems, type Item, type Board } from "../store.ts";
import { pack, search as kbSearch, get as kbGet, resolve, type Purpose } from "../knowledge/retrieve.ts";
import { kb, addFact, upsertEntity, upsertSource, addRelation, now } from "../knowledge/db.ts";
import { embedFacts } from "../knowledge/embed.ts";
import { search as webSearch, read as webRead, quoteOnPage } from "../providers/web.ts";
import { reach, songNow, searchSong, soundchartsOn } from "../providers/soundcharts.ts";
import { analyzeSong, analyzeFootage, frameSheet, syncOffset } from "../media.ts";
import { makePlan, describe as describePlan, fromOld, TRANSITIONS, MOVES, GRADES, STYLES, type Plan } from "../edit/plan.ts";
import { renderPlan, reviewSheet } from "../edit/render.ts";
import { editBrief } from "../edit/brief.ts";
import { emit } from "../events.ts";
import { Block, withIds, describeIdea, IDEA_SIZE } from "./ideas.ts";
import { Profile, writeProfile } from "../knowledge/audience.ts";
import { songBrief, songLyrics } from "../knowledge/dna.ts";
import { listenSong, songStatus } from "../song/pipeline.ts";
import { hearClip } from "../song/hear.ts";
import { FILES } from "../env.ts";
import { join } from "node:path";
import { audience as liveAudience } from "../knowledge/cards.ts";
import { SCOPES, searchWiki, readArticle, writeArticle, appendToArticle, evidence as wikiEvidence, wikiMap, addInquiry, closeInquiry, inquiries, clean as prose, article } from "../knowledge/wiki.ts";

export type Dot = "echo" | "byte" | "cut";
export interface Turn { board: string; dot: Dot; signal: AbortSignal; made: Set<string>; step: (text: string, ok?: boolean) => void }
type Out = string | { text: string; image?: { data: string; mimeType: string } };
interface Tool<S extends z.ZodObject<any> = z.ZodObject<any>> { name: string; description: string; input: S; dots: Dot[] | "all"; say: (a: z.infer<S>) => string; run: (t: Turn, a: z.infer<S>) => Promise<Out> }
const tool = <S extends z.ZodObject<any>>(t: Tool<S>) => t as unknown as Tool;

// ---- what is on a board, in words
const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export function projectOf(b: Board) {
  const song = (b.assets || []).map((k) => db.assets[k]).find((a) => a?.kind === "audio");
  const artist = b.artist ? (kb().prepare("SELECT id, name FROM entity WHERE id=?").get(b.artist) as any) : null;
  let songEntity: any = null;
  if (song) { const title = song.name.replace(/^.*?\s[-–]\s/, "").trim(); songEntity = resolve(title, "song"); if (songEntity && artist && !kb().prepare("SELECT 1 FROM relation WHERE subject=? AND object=?").get(songEntity.id, artist.id)) songEntity = null; }
  return { artist, song, songEntity };
}
export function describeCard(i: Item, full = false): string {
  const a = i.a ? db.assets[i.a] : undefined, by = i.by ? ` (by ${i.by})` : "";
  switch (i.t) {
    case "artist": case "label": case "audience": return `${i.t} card${i.k ? ` for ${i.k}` : ""}`;
    case "song": { const x = a?.analysis; return `song "${a?.name}" asset=${a?.id} ${a?.dur ? fmtT(a.dur) : ""}${x ? `, ${Math.round(x.bpm)} BPM, ${x.sections?.length} sections, best hook ${fmtT(x.hooks?.[0]?.start ?? 0)}` : ", not analysed yet"}`; }
    case "part": return `snippet "${i.n}" of asset=${i.a} ${i.s?.toFixed(2)}–${i.e?.toFixed(2)} s${i.lp ? " (loops)" : ""}${i.kind ? `, ${i.kind}` : ""}${by}`;
    case "idea": return `idea${by}${i.kind && i.kind !== "idea" ? ` [${i.kind}]` : ""} "${i.title || "Untitled"}": ${describeIdea(i, full)}${full && i.facts?.length ? `\nRests on: ${i.facts.join(", ")}` : ""}`;
    case "note": { const t = (i.title ? `${i.title}\n` : "") + (i.text || ""); return `idea${by}${i.kind ? ` [${i.kind}]` : ""}: ${full ? t : t.slice(0, 220).replace(/\n/g, " / ")}${!full && t.length > 220 ? "…" : ""}`; }
    case "vid": return `video "${a?.name}" asset=${a?.id} ${a?.dur ? a.dur.toFixed(1) + " s" : ""} ${a?.w ? `${a.w}x${a.h}` : ""}${i.note ? ` — ${full ? i.note : i.note.slice(0, 160)}` : ""}`;
    case "img": return `image "${a?.name}" asset=${a?.id}${i.note ? ` — ${i.note.slice(0, 160)}` : ""}`;
    case "edit": return `edit "${i.title}"${i.plan ? `: ${(i.plan.shots ?? i.plan.clips ?? []).length} shots${i.plan.captions?.length ? `, ${i.plan.captions.length} captions` : ""}, ${i.plan.duration.toFixed(1)} s from ${i.plan.start.toFixed(1)} s of the song` : ""}${i.output ? `, rendered as asset=${i.output}` : i.status === "failed" ? `, render failed: ${i.error}` : ", not rendered"}${full && i.plan?.v === 2 ? `\n${describePlan(i.plan)}` : ""}`;
    default: return i.t;
  }
}
export function describeBoard(b: Board) {
  const items = b.items.filter((i) => i.t !== "link"), name = (id: string) => b.items.find((i) => i.id === id);
  const lines = items.map((i) => `[${i.id}] ${describeCard(i)}`);
  const links = b.items.filter((i) => i.t === "link" && name(i.from) && name(i.to)).map((l) => `${l.from} —${l.n || "links"}→ ${l.to}`);
  return `${lines.join("\n")}${links.length ? `\nLinks:\n${links.join("\n")}` : ""}`;
}
/** What every turn starts from: the map of what is understood (wiki titles and summaries, never fact dumps), the label's
 *  brand rules, which always hold, and the open research questions. Bodies are read on demand with wiki_read. */
export function orientation(b: Board) {
  const p = projectOf(b), m = wikiMap({ artist: p.artist?.id, song: p.songEntity?.id });
  const lines = m.articles.map((a) => `- [[${a.slug}]] ${a.title} (${a.scope}): ${a.summary}`);
  const rules = p.artist ? (kb().prepare("SELECT text, status FROM fact WHERE entity=? AND kind='rule' AND status!='rejected' ORDER BY status='approved' DESC LIMIT 16").all(p.artist.id) as any[]) : [];
  const open = inquiries({ about: [p.artist?.id, p.songEntity?.id].filter(Boolean) as string[], limit: 5 });
  return [
    m.total ? `The wiki (${m.total} articles; showing the ones nearest this project). Read any with wiki_read and follow its links:\n${lines.join("\n")}` : "The wiki is empty: nothing has been synthesised yet. Research (Byte) writes it from the structured base and the web.",
    m.wanted.length ? `Linked but not written yet: ${m.wanted.join(", ")}` : "",
    rules.length ? `Brand rules (always hold; "unconfirmed" ones are the team's reading):\n${rules.map((r) => `- ${r.text}${r.status === "proposed" ? " (unconfirmed)" : ""}`).join("\n")}` : "",
    open.length ? `Open research questions:\n${open.map((q: any) => `- #${q.id} ${q.question}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}
const wikiLine = (a: { slug: string; title: string; scope: string; summary: string; about?: string[] }) => `[[${a.slug}]] ${a.title} (${a.scope}${a.about?.length ? ` · ${a.about.join(", ")}` : ""}): ${a.summary}`;
const cardSize = (title: string, text: string) => ({ w: 280, h: Math.min(460, Math.max(130, 64 + Math.ceil(((title ? title.length + 40 : 0) + text.length) / 34) * 20)) });
const asset = (id: string, kinds: string[]) => { const a = db.assets[id]; if (!a) throw new Error(`There is no asset ${id}. Use board_read to see asset ids.`); if (!kinds.includes(a.kind)) throw new Error(`${a.name} is ${a.kind}, not ${kinds.join(" or ")}.`); return a; };
const cardOrAsset = (b: Board, id: string) => b.items.find((i) => i.id === id)?.a ?? id;

export const TOOLS: Tool[] = [
  // ---- shared: the wiki, where understanding lives
  tool({
    name: "wiki_search", dots: "all", say: (a) => `Looking in the wiki: ${a.query}`,
    description: "Searches the wiki: articles that synthesise research into understanding (audience culture, communities and their content conventions, the artist's meaning to different audiences, the song's feel, trends, lessons from campaigns). Search with ideas, not just names. scope: culture, audience, artist, song or label; about: an entity id.",
    input: z.object({ query: z.string().min(2), scope: z.enum(SCOPES).optional(), about: z.string().optional(), limit: z.number().int().min(1).max(20).optional() }),
    async run(_t, a) {
      const hits = await searchWiki(a.query, a);
      return hits.length ? hits.map(wikiLine).join("\n") : `No article about "${a.query}" yet. If it matters, research it (Byte) or commission it (research_commission).`;
    },
  }),
  tool({
    name: "wiki_read", dots: "all", say: (a) => `Reading “${a.slug}”`,
    description: "Reads one wiki article: its prose, the articles it links to ([[slug]], follow the ones that matter), the articles that link to it, and how much evidence it rests on (wiki_evidence shows it).",
    input: z.object({ slug: z.string().min(2) }),
    async run(_t, a) {
      const x = readArticle(a.slug); if (!x) { const near = await searchWiki(a.slug.replace(/-/g, " "), { limit: 5 }); return `There is no article ${a.slug}.${near.length ? ` Nearest:\n${near.map(wikiLine).join("\n")}` : ""}`; }
      return [`# ${x.title}`, `${x.scope}${x.about.length ? ` · about ${x.about.join(", ")}` : ""} · revision ${x.revision}, ${x.updated_by ?? "?"} ${String(x.updated_at ?? "").slice(0, 10)}`, `Summary: ${x.summary}`, "", prose(x.body),
        x.links.length ? `\nLinks to: ${x.links.map((l: any) => `[[${l.slug}]] ${l.title}`).join("; ")}` : "", x.wanted.length ? `Links to unwritten: ${x.wanted.join(", ")}` : "",
        x.backlinks.length ? `Linked from: ${x.backlinks.map((l: any) => `[[${l.slug}]] ${l.title}`).join("; ")}` : "",
        x.evidence.facts ? `Rests on ${x.evidence.facts} facts from ${x.evidence.sources} sources (wiki_evidence to verify).` : "No filed evidence: treat it as interpretation."].filter((l) => l !== "").join("\n");
    },
  }),
  tool({
    name: "wiki_evidence", dots: "all", say: () => "Checking the evidence",
    description: "The facts and sources behind a wiki article, or behind one passage of it (near: a phrase from that passage). Use it when you need to verify a claim, resolve a doubt or dig further, not by habit.",
    input: z.object({ slug: z.string(), near: z.string().optional() }),
    async run(_t, a) {
      const ev = wikiEvidence(a.slug, a.near); if (!ev) return `There is no article ${a.slug}.`;
      return ev.length ? ev.map((f: any) => `{f${f.id}} ${f.entity}: ${f.text}${f.basis !== "sourced" ? ` [${f.basis}]` : ""}${f.quote ? ` — “${String(f.quote).slice(0, 200)}”` : ""}${f.url ? ` <${f.url}>` : ""}`).join("\n") : "No filed evidence for that: it is interpretation.";
    },
  }),
  tool({
    name: "wiki_write", dots: "all", say: (a) => `Writing “${a.title}” in the wiki`,
    description: "Writes or revises a wiki article. Articles are substantial prose that synthesises understanding: what was observed (with its source), what it means, examples, history, connections, and what is only a hypothesis, each said as such. No fixed template: write what the subject needs, in paragraphs, not fact lists. Link related articles in the prose as [[slug]] (also ones not written yet: that marks a gap). Tie passages to filed facts with {f123} markers right after the claim; readers see clean prose. scope: culture (reusable, not tied to one artist), audience, artist, song, label; about: entity ids it concerns (artist:…, song:…). To revise, wiki_read first and pass its revision as base_revision, keep what still holds, and say what changed in note.",
    input: z.object({
      slug: z.string().max(80).optional().describe("Default: from the title."), title: z.string().min(3).max(120), scope: z.enum(SCOPES), about: z.array(z.string()).max(8).optional(),
      summary: z.string().min(40).max(500).describe("Two or three sentences: the understanding in short, for maps and search."),
      body: z.string().min(600).max(40000), base_revision: z.number().int().optional(), note: z.string().max(300).optional(),
    }),
    async run(t, a) {
      const r = writeArticle(a, t.dot); emit({ type: "wiki.changed", slug: r.slug });
      return `${r.created ? "Wrote" : "Revised"} [[${r.slug}]] (revision ${r.revision}).${r.wanted.length ? ` It links to articles not written yet: ${r.wanted.join(", ")}.` : ""}`;
    },
  }),
  tool({
    name: "wiki_append", dots: "all", say: (a) => `Adding to “${a.slug}”`,
    description: "Adds a passage to the end of an existing article without rewriting it: one new observation, a lesson from a campaign, a counter-example, a connection. Same writing rules as wiki_write.",
    input: z.object({ slug: z.string(), passage: z.string().min(80).max(6000), note: z.string().max(300).optional() }),
    async run(t, a) { const r = appendToArticle(a.slug, a.passage, t.dot, a.note); emit({ type: "wiki.changed", slug: r.slug }); return `Added to [[${r.slug}]] (revision ${r.revision}).`; },
  }),
  tool({
    name: "research_commission", dots: "all", say: (a) => `Asking for research: ${a.question.slice(0, 60)}`,
    description: "Puts a question on the research agenda when you meet a gap or a promising lead you cannot settle now. Say what you observed that makes it worth asking (why). Research (Byte) picks it up later. Not for things you can look up yourself in this turn.",
    input: z.object({ question: z.string().min(12).max(400), why: z.string().min(12).max(600), scope: z.enum(SCOPES).optional(), about: z.array(z.string()).max(6).optional(), parent: z.number().int().optional().describe("The inquiry this one grew out of.") }),
    async run(t, a) { const r = addInquiry(a, t.dot); emit({ type: "wiki.changed" }); return r.added ? `On the agenda as #${r.id}.` : `Already on the agenda as #${r.id} (${r.status}).`; },
  }),
  tool({
    name: "research_agenda", dots: ["byte"], say: () => "Reading the research agenda",
    description: "The open research questions (this project's first), with what prompted each, and the wiki articles that are linked but not written yet.",
    input: z.object({}),
    async run(t) {
      const p = projectOf(getBoard(t.board)), q = inquiries({ about: [p.artist?.id, p.songEntity?.id].filter(Boolean) as string[], limit: 25 }), m = wikiMap({ artist: p.artist?.id, song: p.songEntity?.id });
      return `${q.length ? q.map((x: any) => `#${x.id} ${x.question}${x.why ? ` — because ${x.why}` : ""}${x.made_by ? ` (${x.made_by})` : ""}`).join("\n") : "No open questions."}${m.wanted.length ? `\nUnwritten but linked: ${m.wanted.join(", ")}` : ""}`;
    },
  }),
  tool({
    name: "research_close", dots: ["byte"], say: (a) => `Closing question #${a.id}`,
    description: "Closes a research question: done (say what was learned and which articles hold it) or dropped (say why). Put follow-up questions it opened on the agenda with research_commission, parent = this id.",
    input: z.object({ id: z.number().int(), status: z.enum(["done", "dropped"]), outcome: z.string().min(10).max(800), articles: z.array(z.string()).max(10).optional() }),
    async run(_t, a) {
      const missing = (a.articles ?? []).filter((s) => !article(s)); if (missing.length) throw new Error(`These articles do not exist: ${missing.join(", ")}.`);
      closeInquiry(a.id, a); emit({ type: "wiki.changed" }); return `Closed #${a.id}.`;
    },
  }),

  // ---- shared: the structured base, for precise facts
  tool({
    name: "kb_pack", dots: "all", say: (a) => `Reading the record${a.entity ? ` on ${a.entity}` : ""}`,
    description: "The structured record on one entity: overview, brand rules, audiences, songs, and filed facts by topic with their basis and ids. Use it when you need precise, checkable information (numbers, dates, what the label said, past campaign results), or when the wiki has nothing on the subject; the wiki is where the understanding is. Without entity: this project's artist (and the song, if known).",
    input: z.object({ entity: z.string().optional().describe("Entity id such as artist:inna or song:inna/morenito. Default: this project's artist."), purpose: z.enum(["ideation", "research", "overview"]).optional() }),
    async run(t, a) {
      const p = projectOf(getBoard(t.board)), id = a.entity || p.artist?.id; if (!id) return "This board has no artist. Use kb_search to find entities.";
      const main = pack(id, (a.purpose ?? "ideation") as Purpose, a.entity ? 5000 : 6000);
      return !a.entity && p.songEntity ? `${main}\n\n${pack(p.songEntity.id, "ideation", 1500)}` : main;
    },
  }),
  tool({
    name: "kb_search", dots: "all", say: (a) => `Searching the knowledge base: ${a.query}`,
    description: "Ranked search over the structured record: filed facts, artists, songs, campaigns, creators, posts and content formats, with sources. For precise facts and precedents; search with the words a source would use. Filter by type (artist, song, campaign, creator, post, format, audience) or by entity (its facts and what links to it).",
    input: z.object({ query: z.string().min(2), type: z.string().optional(), entity: z.string().optional(), limit: z.number().int().min(1).max(30).optional() }),
    async run(_t, a) {
      const hits = await kbSearch(a.query, a);
      if (!hits.length) return `Nothing found for "${a.query}". Try other words, or research it (Byte).`;
      return hits.map((x) => `${x.kind === "fact" ? `{${x.id}}` : `{${x.id}}`} ${x.name} (${x.type})${x.topic ? ` · ${x.topic}` : ""}${x.basis && x.basis !== "sourced" ? ` [${x.basis}]` : ""}: ${x.text.slice(0, 300)}${x.source ? ` <${x.source}>` : ""}`).join("\n");
    },
  }),
  tool({
    name: "kb_get", dots: "all", say: (a) => `Opening ${a.id}`,
    description: "One entity in full (its facts by topic, relations, ids, open questions), or one fact (f123) with the facts that support it.",
    input: z.object({ id: z.string() }),
    async run(_t, a) {
      const g: any = kbGet(a.id); if (!g) return `There is no ${a.id}.`;
      if (g.fact) return JSON.stringify(g);
      const topics = Object.entries(g.topics as Record<string, any[]>).map(([k, l]) => `## ${k}\n${l.slice(0, 12).map((f) => `- ${f.text}${f.basis !== "sourced" ? ` [${f.basis}]` : ""} {f${f.id}}`).join("\n")}${l.length > 12 ? `\n(+${l.length - 12} more)` : ""}`).join("\n");
      return `# ${g.name} (${g.type}) {${g.id}}\n${g.summary ?? ""}\n${topics}\n## Relations\n${g.relations.slice(0, 40).map((r: any) => `${r.dir === "out" ? "→" : "←"} ${r.predicate} ${r.name} {${r.id}}`).join("\n")}${g.questions.length ? `\n## Not known yet\n${g.questions.map((q: string) => "- " + q).join("\n")}` : ""}`;
    },
  }),
  // ---- shared: the board
  tool({
    name: "board_read", dots: "all", say: () => "Looking at the board",
    description: "Every card on this board with its id, kind and content, and the links between cards. Card ids are in [brackets]; asset ids are asset=…",
    input: z.object({ card: z.string().optional().describe("One card id to read in full.") }),
    async run(t, a) {
      const b = getBoard(t.board);
      if (a.card) { const i = b.items.find((x) => x.id === a.card); return i ? `[${i.id}] ${describeCard(i, true)}${i.facts?.length ? `\nRests on: ${i.facts.join(", ")}` : ""}` : `There is no card ${a.card}.`; }
      return describeBoard(b) || "The board is empty.";
    },
  }),
  tool({
    name: "card_create", dots: "all", say: (a) => `Writing a card: ${a.title}`,
    description: "Puts a plain note card on the board (an insight, an opportunity summary, a research finding). For content ideas use idea_create instead. Title: a short name. Text: the content, plain lines (use '- ' for lists). facts: the knowledge-base fact ids it rests on (f123). near / link_to: a card id to place it beside and connect it to.",
    input: z.object({
      title: z.string().min(2).max(90), text: z.string().min(10).max(4000),
      kind: z.enum(["insight", "opportunity", "note"]).optional(),
      facts: z.array(z.string().regex(/^f\d+$/)).max(20).optional(),
      near: z.string().optional(), link_to: z.string().optional(), link_label: z.string().max(30).optional(),
    }),
    async run(t, a) {
      const b = getBoard(t.board), target = a.link_to || a.near;
      if (target && !b.items.some((i) => i.id === target)) throw new Error(`There is no card ${target} on this board.`);
      const unknown = (a.facts ?? []).filter((f) => !kb().prepare("SELECT 1 FROM fact WHERE id=?").get(Number(f.slice(1))));
      if (unknown.length) throw new Error(`These fact ids do not exist: ${unknown.join(", ")}. Cite only ids you read.`);
      const it = addItem(t.board, { t: "note", title: a.title, text: a.text, kind: a.kind ?? "note", facts: a.facts, ...cardSize(a.title, a.text) }, t.dot, target);
      if (a.link_to) linkItems(t.board, a.link_to, it.id, a.link_label || ({ opportunity: "opportunity", script: "becomes", shots: "shoot", idea: "inspires" } as any)[a.kind ?? "idea"] || "inspires", t.dot);
      t.made.add(it.id); return `Card ${it.id} is on the board.`;
    },
  }),

  tool({
    name: "idea_create", dots: "all", say: (a) => `Writing an idea: ${a.title}`,
    description: "Puts one content idea on the board as an Idea card the team opens and develops. An idea is a concept: the insight it grows from (where the song, a culture and a human motivation meet), the first second, what every copy repeats and what each creator makes their own, why people would make, watch and share it, and how it moves with the music. song_start/song_end (seconds) attach the stretch of the song it lives in so it can be played; production (Echo, Cut, the script and shot list) makes it precise later. draws_on: the wiki articles it comes from. facts: only when a specific claim rests on a filed fact. Ideas are laid out in a grid automatically; link_to connects it to a card.",
    input: z.object({
      title: z.string().min(2).max(80), summary: z.string().min(10).max(600).describe("One or two sentences a person reads first."),
      insight: z.string().min(20).max(600).describe("The understanding it grows from: what about the song, the audience's culture and people's motivations meets here."),
      hook: z.string().min(5).max(400), mechanic: z.string().min(5).max(400),
      feel: z.string().min(10).max(400).optional().describe("How the video moves with the music: the moment's energy and mood, and what happens on screen when the music turns."),
      why: z.string().min(10).max(600).describe("Why people would make it, watch it and share it."), seeding: z.string().max(400).optional(),
      friction: z.enum(["low", "medium", "high"]), friction_note: z.string().max(300).optional(),
      song_start: z.number().min(0).optional(), song_end: z.number().optional(), moment_label: z.string().max(60).optional(),
      kind: z.enum(["idea", "opportunity"]).optional(), tags: z.array(z.string().max(30)).max(6).optional(),
      facts: z.array(z.string().regex(/^f\d+$/)).max(20).optional(), draws_on: z.array(z.string()).max(8).optional(), blocks: z.array(Block).max(8).optional(),
      link_to: z.string().optional(), link_label: z.string().max(30).optional(),
    }),
    async run(t, a) {
      const b = getBoard(t.board), noArticle = (a.draws_on ?? []).filter((s) => !article(s));
      if (noArticle.length) throw new Error(`These wiki articles do not exist: ${noArticle.join(", ")}.`);
      if (a.link_to && !b.items.some((i) => i.id === a.link_to)) throw new Error(`There is no card ${a.link_to} on this board.`);
      const unknown = (a.facts ?? []).filter((f) => !kb().prepare("SELECT 1 FROM fact WHERE id=?").get(Number(f.slice(1))));
      if (unknown.length) throw new Error(`These fact ids do not exist: ${unknown.join(", ")}. Cite only ids you read.`);
      const song = projectOf(b).song, blocks: any[] = [{ type: "text", style: "lead", text: a.summary }];
      if (a.song_start != null && a.song_end != null) {
        if (!song) throw new Error("There is no song on this board to take a moment from.");
        if (!(a.song_end - a.song_start >= 0.5) || (song.dur && a.song_end > song.dur + 0.05)) throw new Error(`song_start/song_end must be a stretch inside the song (0–${song.dur?.toFixed(1)} s).`);
        blocks.push({ type: "snippet", asset: song.id, start: +a.song_start.toFixed(2), end: +a.song_end.toFixed(2), label: a.moment_label });
      }
      blocks.push({ type: "pitch", insight: a.insight, hook: a.hook, mechanic: a.mechanic, moment: a.song_start != null ? `${a.song_start.toFixed(1)}–${a.song_end?.toFixed(1)} s${a.moment_label ? ` · ${a.moment_label}` : ""}` : undefined, feel: a.feel, why: a.why, seeding: a.seeding, friction: a.friction, frictionNote: a.friction_note });
      blocks.push(...(a.blocks ?? []));
      const it = addItem(t.board, { t: "idea", title: a.title, kind: a.kind ?? "idea", tags: a.tags, facts: a.facts, wiki: a.draws_on?.map((s) => article(s)!.slug), blocks: withIds(blocks), ...IDEA_SIZE }, t.dot, a.link_to, "ideas");
      if (a.link_to) linkItems(t.board, a.link_to, it.id, a.link_label || "inspires", t.dot);
      t.made.add(it.id); return `Idea ${it.id} is on the board.`;
    },
  }),
  tool({
    name: "idea_update", dots: "all", say: () => "Developing an idea",
    description: "Develops an Idea card: rename it, add blocks (a format, a timed script, a shot list, a checklist, references), replace a block by its id, or remove one. Read the idea first with board_read(card) to see its block ids. Never remove what a person wrote unless asked.",
    input: z.object({ id: z.string(), title: z.string().max(80).optional(), add: z.array(Block).max(6).optional(), replace: z.object({ block: z.string(), with: Block }).optional(), remove: z.string().optional(), facts: z.array(z.string().regex(/^f\d+$/)).max(20).optional() }),
    async run(t, a) {
      const b = getBoard(t.board), i = b.items.find((x) => x.id === a.id); if (!i || i.t !== "idea") throw new Error(`${a.id} is not an Idea card. Use board_read to find one.`);
      const blocks = [...(i.blocks ?? [])];
      if (a.replace) { const k = blocks.findIndex((x: any) => x.id === a.replace!.block); if (k < 0) throw new Error(`The idea has no block ${a.replace.block}.`); blocks[k] = { ...a.replace.with, id: a.replace.block }; }
      if (a.remove) { const k = blocks.findIndex((x: any) => x.id === a.remove); if (k < 0) throw new Error(`The idea has no block ${a.remove}.`); blocks.splice(k, 1); }
      if (a.add) blocks.push(...withIds(a.add as any));
      const patch: any = { blocks }; if (a.title) patch.title = a.title; if (a.facts) patch.facts = [...new Set([...(i.facts ?? []), ...a.facts])];
      updateItem(t.board, a.id, patch, t.dot); t.made.add(a.id);
      return `Updated ${a.id}: ${blocks.length} blocks (${blocks.map((x: any) => `${x.id}:${x.type}`).join(", ")}).`;
    },
  }),
  tool({
    name: "audience_write", dots: ["byte"], say: () => "Writing the audience segments",
    description: "Saves the artist's Audience DNA segments (shown on the Audience card): 5 to 10 segments, at least one core, then adjacent and potential ones. Each says who they are (demographics, only as far as facts support), what they care about (psychographics), how they use platforms (digitalBehaviour), what content they engage with, and what makes them adopt a song, as listeners (consumers) and as creators. Every segment cites the fact ids it rests on. Never put numbers in that are not in a fact. Replaces the previous segments.",
    input: Profile,
    async run(t, a) {
      const artist = projectOf(getBoard(t.board)).artist; if (!artist) throw new Error("This board has no artist.");
      writeProfile(artist.id, a, t.dot); emit({ type: "audience.changed", entity: artist.id });
      return `Saved ${a.segments.length} segments for ${artist.name}: ${a.segments.map((s) => `${s.name} (${s.type})`).join("; ")}.`;
    },
  }),
  tool({
    name: "card_update", dots: "all", say: () => "Updating a card",
    description: "Rewrites an idea card's title or text, a snippet's name, or a video/image card's note (what is in it). Only change what was asked; never empty a person's card.",
    input: z.object({ id: z.string(), title: z.string().max(90).optional(), text: z.string().max(4000).optional(), note: z.string().max(1200).optional(), name: z.string().max(60).optional() }),
    async run(t, a) {
      const b = getBoard(t.board), i = b.items.find((x) => x.id === a.id); if (!i) throw new Error(`There is no card ${a.id}.`);
      const patch: Record<string, any> = {};
      if (i.t === "note") { if (a.title != null) patch.title = a.title; if (a.text != null) { if (!a.text.trim()) throw new Error("Refusing to empty a card."); patch.text = a.text; } Object.assign(patch, cardSize(patch.title ?? i.title ?? "", patch.text ?? i.text ?? "")); patch.h = Math.max(i.h, patch.h); patch.w = i.w; }
      else if (i.t === "part" && a.name) patch.n = a.name;
      else if ((i.t === "vid" || i.t === "img") && a.note) patch.note = a.note;
      else throw new Error(`Nothing to change on a ${i.t} card with those fields.`);
      updateItem(t.board, a.id, patch, t.dot); t.made.add(a.id); return `Updated ${a.id}.`;
    },
  }),
  tool({
    name: "card_delete", dots: "all", say: (a) => `Removing ${a.cards.length} card${a.cards.length === 1 ? "" : "s"}`,
    description: "Removes cards from the board, with their links. Use it only when the person asked to remove, clear or tidy up cards, and only for the cards they meant (board_read gives the ids); ask if unsure. The project's own cards (label, artist, audience, song) cannot be removed this way.",
    input: z.object({ cards: z.array(z.string()).min(1).max(60), reason: z.string().max(200).optional() }),
    async run(t, a) {
      const b = getBoard(t.board), missing = a.cards.filter((id) => !b.items.some((i) => i.id === id));
      if (missing.length) throw new Error(`There is no card ${missing.join(", ")} on this board. board_read gives the ids.`);
      const own = b.items.filter((i) => a.cards.includes(i.id) && ["label", "artist", "audience", "song"].includes(i.t));
      if (own.length) throw new Error(`${own.map((i) => i.t).join(", ")} ${own.length === 1 ? "is a project card" : "are project cards"}; the person removes ${own.length === 1 ? "it" : "them"} themselves.`);
      const gone = removeItems(t.board, a.cards, t.dot), cards = gone.filter((i) => i.t !== "link");
      return `Removed ${cards.length} card${cards.length === 1 ? "" : "s"}${gone.length > cards.length ? ` and ${gone.length - cards.length} link${gone.length - cards.length === 1 ? "" : "s"}` : ""}.`;
    },
  }),
  tool({
    name: "card_link", dots: "all", say: () => "Connecting cards",
    description: "Draws a labelled arrow from one card to another (e.g. idea → script 'becomes', song → snippet 'excerpt').",
    input: z.object({ from: z.string(), to: z.string(), label: z.string().max(30) }),
    async run(t, a) { const l = linkItems(t.board, a.from, a.to, a.label, t.dot); return l ? "Linked." : "Already linked."; },
  }),

  // ---- Byte: research and live numbers
  tool({
    name: "web_search", dots: ["byte"], say: (a) => `Searching the web: ${a.queries[0]}`,
    description: "Searches the web (Tavily) for up to 5 queries at once and returns pages with snippets. Write specific queries in the language the sources use (Romanian, Spanish …). Then read promising pages with web_read and file what you learn with kb_add_facts.",
    input: z.object({ queries: z.array(z.string().min(3)).min(1).max(5), recent_days: z.number().int().min(1).max(365).optional().describe("Only news from the last N days.") }),
    async run(t, a) {
      const r = await webSearch(a.queries, { days: a.recent_days, signal: t.signal });
      kb().prepare("INSERT INTO research_run(entity, question, queries, pages, added, ran_at) VALUES(?,?,?,?,?,?)").run(projectOf(getBoard(t.board)).artist?.id ?? null, a.queries[0], JSON.stringify(a.queries), r.length, 0, now());
      return r.length ? r.map((x, k) => `${k + 1}. ${x.title} <${x.url}>${x.published ? ` (${x.published.slice(0, 10)})` : ""}\n   ${x.snippet.replace(/\s+/g, " ")}`).join("\n") : "No results.";
    },
  }),
  tool({
    name: "web_read", dots: ["byte"], say: (a) => `Reading ${new URL(a.url).hostname}`,
    description: "The readable text of one web page (first 12,000 characters, or a window around `find`).",
    input: z.object({ url: z.string().url(), find: z.string().optional().describe("A phrase to centre the excerpt on.") }),
    async run(t, a) {
      const p = await webRead(a.url, t.signal); let text = p.text.replace(/\n{3,}/g, "\n\n");
      if (a.find) { const k = text.toLowerCase().indexOf(a.find.toLowerCase()); if (k > 0) text = text.slice(Math.max(0, k - 4000), k + 8000); }
      return `# ${p.title}\n<${p.url}>\n${text.slice(0, 12000)}${text.length > 12000 ? "\n…(cut)" : ""}`;
    },
  }),
  tool({
    name: "kb_add_facts", dots: ["byte"], say: (a) => `Filing ${a.facts.length} facts`,
    description: "Files what research found, so every Dot can reuse it later. One plain sentence per fact. A sourced fact needs the page url and a verbatim quote from it (checked against the page; a quote that is not on the page is refused). Use basis 'inferred' for your own reading of sources (no quote needed, filed as unconfirmed). entity: an existing id, or new_entity to create one (creator, format, campaign, post …).",
    input: z.object({
      entity: z.string().optional(),
      new_entity: z.object({ id: z.string().regex(/^[a-z]+:[a-z0-9:/._-]+$/), type: z.string(), name: z.string(), summary: z.string().optional() }).optional(),
      facts: z.array(z.object({ text: z.string().min(12).max(600), topic: z.string().min(2).max(40), basis: z.enum(["sourced", "inferred"]), url: z.string().url().optional(), quote: z.string().max(500).optional(), period: z.string().max(20).optional() })).min(1).max(20),
      relate: z.array(z.object({ predicate: z.string().regex(/^[A-Z_]+$/), object: z.string() })).max(10).optional(),
    }),
    async run(t, a) {
      let id = a.entity;
      if (a.new_entity) { upsertEntity(a.new_entity); id = a.new_entity.id; }
      if (!id || !kb().prepare("SELECT 1 FROM entity WHERE id=?").get(id)) throw new Error(`Unknown entity ${id ?? "(none)"}. Give an existing id or new_entity.`);
      const out: string[] = [], added: number[] = [];
      for (const f of a.facts) {
        if (f.basis === "sourced") {
          if (!f.url || !f.quote) { out.push(`refused "${f.text.slice(0, 50)}…": a sourced fact needs url and quote`); continue; }
          if (!(await quoteOnPage(f.url, f.quote, t.signal))) { out.push(`refused "${f.text.slice(0, 50)}…": the quote is not on ${f.url}`); continue; }
        }
        const src = f.url ? upsertSource({ url: f.url }) : null;
        const r = addFact({ entity: id, topic: f.topic.toLowerCase().replace(/\s+/g, "_"), text: f.text, basis: f.basis, source: src, quote: f.quote ?? null, period: f.period ?? null, status: f.basis === "sourced" ? "approved" : "proposed", made_by: t.dot });
        out.push(r.added ? `filed f${r.id}` : `already known f${r.id}`); if (r.added) added.push(r.id);
      }
      for (const r of a.relate ?? []) { if (kb().prepare("SELECT 1 FROM entity WHERE id=?").get(r.object)) addRelation(id, r.predicate, r.object, "sourced"); }
      if (added.length) { embedFacts(added).catch(() => {}); kb().prepare("UPDATE research_run SET added = added + ? WHERE id = (SELECT max(id) FROM research_run)").run(added.length); emit({ type: "kb.changed", entity: id }); }
      return out.join("\n");
    },
  }),
  tool({
    name: "market_live", dots: ["byte"], say: () => "Reading live numbers",
    description: "Live numbers from Soundcharts, read now and not stored: the artist's followers and listeners against four weeks ago, the song's streams, TikTok videos and Shazams, and (audience) who follows the artist on Instagram, TikTok and YouTube: ages, gender, countries, cities, interests, engagement. Quote them with 'Source: Soundcharts', the platform and the period; never add platforms together.",
    input: z.object({ song: z.boolean().optional().describe("Also look up this project's song."), audience: z.boolean().optional().describe("Also read the follower demographics per platform.") }),
    async run(t, a) {
      if (!soundchartsOn()) return "Soundcharts is not set up, so there are no live numbers.";
      const p = projectOf(getBoard(t.board)), uuid = p.artist && (kb().prepare("SELECT value FROM ext_id WHERE entity=? AND provider='soundcharts'").get(p.artist.id) as any)?.value;
      const out: any = {}; if (uuid) out.artist = await reach(uuid);
      if (a.song && p.song) { const hit = (await searchSong(`${p.song.name}`))[0]; if (hit) out.song = { ...hit, ...(await songNow(hit.uuid)) }; }
      if (a.audience && p.artist) {
        const L = (await liveAudience(p.artist.id) as any)?.live, top = (l: any[] | undefined, k: string) => (l ?? []).slice(0, 6).map((x) => `${x[k]} ${x.share}%`).join(", ");
        if (L) out.audience = { period: L.period, platforms: Object.fromEntries(Object.entries<any>(L.platforms).filter(([, x]) => x && !x.error).map(([k, x]) => [k, { followers: x.followers, engagementRate: x.engagementRate, ages: top(x.ages, "age"), gender: top(x.genders, "gender"), countries: top(x.countries, "country"), cities: top(x.cities, "city"), interests: (x.interests ?? []).slice(0, 8).join(", ") }])) };
      }
      return JSON.stringify(out);
    },
  }),

  // ---- Echo: the song
  tool({
    name: "song_dna", dots: "all", say: () => "Reading the Song DNA",
    description: "How the song sounds and feels, from the Song DNA (listened to by an audio model and measured): its signature, mood and pace as heard, each section's energy and feel, the moments it recommends with where to cut, the scenes people play it in, the life moments and visual worlds it suggests, and which lyric lines are verified. Read this before any creative work on the song: it is the understanding of the song; song_analysis is only measurements.",
    input: z.object({ song: z.string().optional().describe("Song card id or audio asset id. Default: the project's song.") }),
    async run(t, a) {
      const b = getBoard(t.board), id = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!id) throw new Error("There is no song on this board.");
      const st = songStatus(id);
      if (st.state === "running") return `The song is being processed right now (${st.step}). Wait for it or work from song_analysis for now; say so in your reply.`;
      const x = songBrief(id); if (!x) return "This song has not been listened to yet. song_process starts it (about two minutes); song_analysis gives measurements meanwhile.";
      return JSON.stringify(x);
    },
  }),
  tool({
    name: "song_lyrics", dots: "all", say: () => "Reading the lyrics",
    description: "The song's lyrics as heard: every line with its time, an English translation and how clearly it was heard, the hook lines and whether they land without translation, what the words mean, and who understands them. Quote only 'clear' lines as the lyrics.",
    input: z.object({ song: z.string().optional() }),
    async run(t, a) {
      const b = getBoard(t.board), id = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!id) throw new Error("There is no song on this board.");
      const x = songLyrics(id); return x ? JSON.stringify(x) : "This song has not been listened to yet (song_process).";
    },
  }),
  tool({
    name: "song_listen", dots: "all", say: (a) => `Listening to ${a.start.toFixed(1)}–${a.end.toFixed(1)} s`,
    description: "Plays one stretch of the song (up to 45 s) to an audio model with your question and returns what it hears: a texture, a word, where exactly something lands, whether a loop is clean, how two moments differ. Use it when the Song DNA does not answer something specific about the sound.",
    input: z.object({ start: z.number().min(0), end: z.number(), question: z.string().min(8).max(500), song: z.string().optional() }),
    async run(t, a) {
      const b = getBoard(t.board), id = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!id) throw new Error("There is no song on this board.");
      const s = asset(id, ["audio"]); if (!(a.end > a.start)) throw new Error("end must be after start."); if (a.end - a.start > 45) throw new Error("Listen to 45 seconds or less at a time."); if (s.dur && a.end > s.dur + 0.05) throw new Error(`The song is ${s.dur.toFixed(1)} s long.`);
      const brief: any = songBrief(id), here = (brief?.sections ?? []).filter((x: any) => x.end > a.start && x.start < a.end).map((x: any) => `${x.label} ${x.start}–${x.end}`).join(", ");
      return await hearClip(join(FILES, id), a.start, a.end, a.question, { title: s.name, context: here ? `Sections here: ${here}.` : undefined, signal: t.signal });
    },
  }),
  tool({
    name: "song_process", dots: ["echo"], say: () => "Processing the song",
    description: "Runs the song pipeline: measures it (beat, bars, energy, sections, vocals, a transcript), has an audio model listen to all of it, and files what it learns in the record. Takes a few minutes and runs in the background; when it is done you are asked to write the song's wiki article. again: listen afresh even if it has been listened to.",
    input: z.object({ song: z.string().optional(), again: z.boolean().optional() }),
    async run(t, a) {
      const b = getBoard(t.board), id = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!id) throw new Error("There is no song on this board.");
      asset(id, ["audio"]); const st = songStatus(id);
      if (st.state === "running") return `Already running (${st.step}).`;
      if (st.state === "done" && st.heard && !a.again) return "This song has already been listened to; song_dna and song_lyrics have it. Pass again to listen afresh.";
      void listenSong(id, { board: t.board, force: !!a.again, quiet: false }); return "Started. It takes a few minutes; the team sees the progress on the song card.";
    },
  }),
  tool({
    name: "song_analysis", dots: ["echo", "byte", "cut"], say: () => "Listening to the song",
    description: "The song's measurements: tempo, the bar grid, named sections with energy (and feel, when listened to), drops, build-ups and hook windows, in seconds. Measured by software (Beat This!, librosa), so the times are facts; cut on these bar lines.",
    input: z.object({ song: z.string().optional().describe("Song card id or audio asset id. Default: the project's song.") }),
    async run(t, a) {
      const b = getBoard(t.board), id = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!id) throw new Error("There is no song on this board.");
      const s = asset(id, ["audio"]), x = await analyzeSong(s, t.signal);
      return JSON.stringify({ asset: s.id, name: s.name, bpm: x.bpm, duration: x.duration, sections: x.sections.map((q: any) => ({ label: q.label, start: q.start, end: q.end, energy: q.energy, feel: q.feel })), drops: x.drops, buildups: x.buildups, hooks: x.hooks, barSeconds: +(240 / x.bpm).toFixed(3), bars: x.downbeats, method: x.method });
    },
  }),
  tool({
    name: "snippet_cut", dots: ["echo"], say: (a) => `Cutting “${a.name}”`,
    description: "Marks a stretch of the song as a snippet card the team can play, loop and use. Cut on bar lines from song_analysis. kind: hook, loop, transition, drop, intro, outro, vocal.",
    input: z.object({ song: z.string().optional(), start: z.number().min(0), end: z.number(), name: z.string().min(2).max(50), kind: z.enum(["hook", "loop", "transition", "drop", "intro", "outro", "vocal"]), loop: z.boolean().optional(), why: z.string().max(300).optional() }),
    async run(t, a) {
      const b = getBoard(t.board), id = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!id) throw new Error("There is no song on this board.");
      const s = asset(id, ["audio"]); if (a.end - a.start < 0.5) throw new Error("A snippet must be at least half a second."); if (s.dur && a.end > s.dur + 0.05) throw new Error(`The song is ${s.dur.toFixed(2)} s long.`);
      const songCard = b.items.find((i) => i.t === "song" && i.a === s.id);
      const it = addItem(t.board, { t: "part", a: s.id, s: +a.start.toFixed(3), e: +a.end.toFixed(3), n: a.name, kind: a.kind, lp: a.loop ? 1 : 0, why: a.why, w: 300, h: 148 }, t.dot, songCard?.id);
      if (songCard) linkItems(t.board, songCard.id, it.id, a.kind, t.dot);
      t.made.add(it.id); return `Snippet ${it.id} (${a.start.toFixed(2)}–${a.end.toFixed(2)} s) is on the board.`;
    },
  }),

  // ---- Cut: footage and edits
  tool({
    name: "footage_look", dots: ["cut"], say: () => "Looking at the footage",
    description: "Shows you a video (8 frames across it, with timestamps) or an image, plus measured shots, motion, camera movement, light and sharpness. Describe what you see with card_update(note) on the video card.",
    input: z.object({ asset: z.string().describe("Video/image card id or asset id.") }),
    async run(t, a) {
      const b = getBoard(t.board), x = asset(cardOrAsset(b, a.asset), ["video", "image"]);
      const sheet = await frameSheet(x, 8, t.signal);
      let measured: any = null; if (x.kind === "video") measured = await analyzeFootage(x, t.signal).catch((e) => ({ error: e.message }));
      return { text: JSON.stringify({ asset: x.id, name: x.name, kind: x.kind, duration: x.dur, size: x.w ? `${x.w}x${x.h}` : undefined, frameTimes: sheet.times, measured }), image: { data: sheet.jpeg.toString("base64"), mimeType: "image/jpeg" } };
    },
  }),
  tool({
    name: "sync_find", dots: ["cut"], say: () => "Matching the take to the song",
    description: "Finds where in the song a take filmed to playback starts, from the take's own audio. offset = seconds into the song at the video's first frame; null when unclear.",
    input: z.object({ video: z.string(), song: z.string().optional() }),
    async run(t, a) {
      const b = getBoard(t.board), v = asset(cardOrAsset(b, a.video), ["video"]), sid = a.song ? cardOrAsset(b, a.song) : projectOf(b).song?.id; if (!sid) throw new Error("There is no song on this board.");
      return JSON.stringify(await syncOffset(asset(sid, ["audio"]), v, t.signal));
    },
  }),
  tool({
    name: "edit_brief", dots: ["cut"], say: () => "Reading the script, the song and the footage",
    description: "Everything for an edit in one read: the idea's script (timed events with on-screen text, framing, camera, transitions), its shot list, the song stretch it uses with the beat and bar grid, sections, moments with cut points and lyric lines (all as seconds into the video), and every clip on the board with its note, size and measured shots. Read it first.",
    input: z.object({ idea: z.string().optional().describe("The Idea card the edit makes; default: the selected or only idea with a script.") }),
    async run(t, a) {
      const b = getBoard(t.board), sid = projectOf(b).song?.id; if (!sid) throw new Error("There is no song on this board.");
      const idea = ideaFor(b, a.idea); return JSON.stringify(editBrief(b, idea, sid));
    },
  }),
  tool({
    name: "edit_build", dots: ["cut"], say: (a) => `Editing “${a.title}”`,
    description: `Makes (or, with card, revises) an edit card from your edit decisions. The song plays from start for duration seconds; times are seconds into the video.
shots: in order; each plays from \`in\` seconds of its clip until \`until\` seconds into the video (cuts snap to the nearest beat; the last shot runs to the end). speed 0.25–2 (slow motion below 1). focus {x,y} 0–1: where in the frame to keep when a clip is cropped to fit (a horizontal clip in a vertical video keeps 56% of its width). move: still, push (slow push in), pull (slow pull out), punch (cut in tight), drift (slow pan). transition into the shot: cut, flash (white flash on the cut: drops, reveals), dip (through black: a change of time or place), dissolve (soft, emotional), whip (fast slide: energy). sound 0–1: mix the clip's own sound under the song (speech, a reaction).
captions: on-screen text, short and timed to the music. style hook (the big opening line, centre), caption (a line of story, bottom), label (small caps tag, top), lyric. animate pop, fade, words (word by word), none. They sit in the platforms' safe zones.
lyrics: show the song's heard lyric lines as captions: original, translated (English), both, or off.
look: grade natural, warm, cool, punchy, film or mono; grain and vignette.
Checked against the files and the beat; fix and retry when it reports a problem. Then render_edit.`,
    input: z.object({
      title: z.string().min(2).max(80), idea: z.string().optional(), card: z.string().optional().describe("An edit card to revise instead of making a new one."),
      start: z.number().min(0).optional().describe("Seconds into the song; default the script's songStart."), duration: z.number().min(1).max(180).optional().describe("Default: the script's duration."),
      aspect: z.enum(["9:16", "1:1", "16:9"]).optional(), snap: z.enum(["beat", "bar", "off"]).optional(),
      look: z.object({ grade: z.enum(GRADES).optional(), grain: z.boolean().optional(), vignette: z.boolean().optional() }).optional(),
      lyrics: z.enum(["off", "original", "translated", "both"]).optional(),
      shots: z.array(z.object({ asset: z.string(), in: z.number().min(0), until: z.number().min(0), speed: z.number().optional(), focus: z.object({ x: z.number(), y: z.number() }).optional(), move: z.enum(MOVES).optional(), transition: z.enum(TRANSITIONS).optional(), sound: z.number().min(0).max(1).optional(), note: z.string().max(160).optional() })).min(1).max(60),
      captions: z.array(z.object({ text: z.string().min(1).max(90), start: z.number().min(0), end: z.number(), style: z.enum(STYLES).optional(), position: z.enum(["top", "middle", "bottom"]).optional(), animate: z.enum(["pop", "fade", "words", "none"]).optional() })).max(30).optional(),
    }),
    async run(t, a) {
      const b = getBoard(t.board), sid = projectOf(b).song?.id; if (!sid) throw new Error("There is no song on this board.");
      const idea = a.card ? null : ideaFor(b, a.idea, true), script = (idea?.blocks ?? []).find((x: any) => x.type === "script"), snip = (idea?.blocks ?? []).find((x: any) => x.type === "snippet");
      const prev = a.card ? b.items.find((i) => i.id === a.card && i.t === "edit") : null; if (a.card && !prev) throw new Error(`${a.card} is not an edit card.`);
      const start = a.start ?? prev?.plan?.start ?? script?.songStart ?? snip?.start, duration = a.duration ?? prev?.plan?.duration ?? script?.duration ?? (snip ? snip.end - snip.start : undefined);
      if (start == null || duration == null) throw new Error("Give start and duration (the idea has no script or moment of the song to take them from).");
      const plan = makePlan({ song: sid, start, duration, aspect: a.aspect ?? script?.aspect, snap: a.snap, look: a.look, lyrics: a.lyrics, shots: a.shots.map((s) => ({ ...s, asset: cardOrAsset(b, s.asset) })), captions: a.captions });
      if (prev) { updateItem(t.board, prev.id, { title: a.title, plan, status: null, error: null, output: null }, t.dot); t.made.add(prev.id); return `Edit card ${prev.id} revised:\n${describePlan(plan)}`; }
      const it = addItem(t.board, { t: "edit", title: a.title, plan, w: 300, h: 420 }, t.dot, idea?.id);
      if (idea) linkItems(t.board, idea.id, it.id, "becomes", t.dot);
      t.made.add(it.id); return `Edit card ${it.id}:\n${describePlan(plan)}`;
    },
  }),
  tool({
    name: "render_edit", dots: ["cut"], say: () => "Rendering the video",
    description: "Renders an edit card to an MP4 (1080p, 30 fps, graded, captions burned in, sound levelled for the platforms), shows it on the card, and shows you frames from the result: the middle of each shot and each caption on screen. Look at them: framing, faces cropped, captions over faces or hard to read, a shot that does not belong. Fix with edit_build(card) and render again.",
    input: z.object({ card: z.string() }),
    async run(t, a) {
      const it = await renderCard(t.board, a.card, t.dot, t.signal), v = db.assets[it.output], plan = it.plan as Plan;
      const sheet = await reviewSheet(v, plan, t.signal);
      return { text: `Rendered asset ${v.id} (${v.dur?.toFixed(2)} s). Frames shown: ${sheet.marks.map((m) => `${m.t.toFixed(2)} s ${m.what}`).join("; ")}.${plan.warnings.length ? `\nNotes: ${plan.warnings.join(" ")}` : ""}`, image: { data: sheet.jpeg.toString("base64"), mimeType: "image/jpeg" } };
    },
  }),
];

/** The Idea card an edit is for: the one named, else the only idea with a script (or any idea when there is one). */
function ideaFor(b: Board, id?: string, optional = false): Item | null {
  if (id) { const i = b.items.find((x) => x.id === id); if (!i || i.t !== "idea") throw new Error(`${id} is not an Idea card.`); return i; }
  const ideas = b.items.filter((x) => x.t === "idea"), scripted = ideas.filter((x) => (x.blocks ?? []).some((k: any) => k.type === "script"));
  return scripted.length === 1 ? scripted[0] : ideas.length === 1 ? ideas[0] : optional || !ideas.length ? null : (() => { throw new Error(`Name the idea: ${scripted.map((x) => `${x.id} "${x.title}"`).join(", ") || "none has a script"}.`); })();
}

/** Renders an edit card; used by Cut and by the Render button. */
export async function renderCard(boardId: string, cardId: string, by: string, signal?: AbortSignal) {
  const b = getBoard(boardId), i = b.items.find((x) => x.id === cardId); if (!i || i.t !== "edit" || !i.plan) throw new Error("That is not an edit card.");
  const plan: Plan = i.plan.v === 2 ? i.plan : fromOld(i.plan);
  updateItem(boardId, cardId, { status: "rendering", step: "Starting", error: null }, by);
  try {
    const a = await renderPlan(plan, i.title || "Edit", { signal, onStep: (s) => emit({ type: "edit.progress", board: boardId, card: cardId, step: s }) });
    if (!b.assets.includes(a.id)) b.assets.push(a.id);
    return updateItem(boardId, cardId, { status: "done", step: null, output: a.id, plan }, by);
  } catch (e: any) { updateItem(boardId, cardId, { status: "failed", step: null, error: `Render failed: ${e.message}` }, by); throw e; }
}

export const toolsFor = (dot: Dot) => TOOLS.filter((t) => t.dots === "all" || t.dots.includes(dot));
function clean(s: any): any {
  if (Array.isArray(s)) return s.map(clean);
  if (!s || typeof s !== "object") return s;
  const o: any = {}; for (const [k, v] of Object.entries(s)) { if (k === "$schema" || k === "propertyNames" || k === "format") continue; o[k] = clean(v); } return o;
}
export const mcpTools = (dot: Dot) => toolsFor(dot).map((t) => ({ name: t.name, description: t.description, inputSchema: clean(z.toJSONSchema(t.input)) }));

/** Runs one tool call for a turn. Errors go back to the model as tool errors so it can correct itself. */
export async function callTool(t: Turn, name: string, args: unknown) {
  const def = toolsFor(t.dot).find((x) => x.name === name);
  if (!def) return { content: [{ type: "text", text: `${name} is not one of your tools.` }], isError: true };
  const parsed = def.input.safeParse(args ?? {});
  if (!parsed.success) return { content: [{ type: "text", text: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}` }], isError: true };
  t.step(def.say(parsed.data));
  try {
    const out = await def.run(t, parsed.data);
    if (typeof out === "string") return { content: [{ type: "text", text: out.slice(0, 60000) }] };
    return { content: [{ type: "text", text: out.text.slice(0, 60000) }, ...(out.image ? [{ type: "image", data: out.image.data, mimeType: out.image.mimeType }] : [])] };
  } catch (e: any) {
    if (t.signal.aborted) throw e;
    t.step(`${def.say(parsed.data)}: ${String(e.message).slice(0, 120)}`, false);
    return { content: [{ type: "text", text: String(e?.message ?? e).slice(0, 2000) }], isError: true };
  }
}
