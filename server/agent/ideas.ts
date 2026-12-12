// Idea cards: a notebook of blocks. The person writes in them; the Dots write into them through these schemas.
// The same shapes are rendered by public/idea.js, so a block a Dot adds looks exactly like one a person adds.
import { z } from "zod";
import { uid } from "../store.ts";

const t = (n: number) => z.string().max(n);
const list = (n = 12, len = 300) => z.array(t(len)).max(n);

export const Block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), style: z.enum(["body", "lead", "heading", "subheading", "quote", "callout"]).optional(), text: t(4000) }),
  z.object({ type: z.literal("pitch"), insight: t(600).optional(), hook: t(400), mechanic: t(400), feel: t(400).optional(), moment: t(300).optional(), why: t(600).optional(), seeding: t(400).optional(), friction: z.enum(["low", "medium", "high"]).optional(), frictionNote: t(300).optional() })
    .describe("The core of a UGC idea: the first-second hook, the repeatable mechanic, the song moment, why it fits, who seeds it and how hard it is to make."),
  z.object({ type: z.literal("snippet"), asset: t(40), start: z.number().min(0), end: z.number(), label: t(60).optional(), card: t(40).optional() })
    .describe("A stretch of the song (seconds into the audio asset) the idea is built on."),
  z.object({ type: z.literal("checklist"), title: t(80).optional(), items: z.array(z.object({ text: t(300), done: z.boolean().optional() })).max(40) }),
  z.object({ type: z.literal("reference"), title: t(160), url: z.string().url().optional(), note: t(500).optional() }),
  z.object({ type: z.enum(["image", "video", "audio"]), asset: t(40), caption: t(200).optional() }),
  z.object({ type: z.literal("divider") }),
  z.object({
    type: z.literal("format"), title: t(80).optional(), premise: t(600), mechanic: t(400),
    stages: z.array(z.object({ name: t(60), desc: t(300), cue: t(60).optional() })).max(8),
    keep: list(8).describe("What every copy keeps."), change: list(8).describe("What each creator makes their own."),
    why: list(6).describe("Reasons people join in."), variations: list(8), difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  }).describe("A repeatable participation format: the stages every video goes through."),
  z.object({
    type: z.literal("script"), title: t(80).optional(), objective: t(400), aspect: z.enum(["9:16", "1:1", "16:9"]).optional(),
    songStart: z.number().min(0).optional().describe("Where in the song the video starts, seconds."), duration: z.number().min(1).max(180),
    events: z.array(z.object({
      start: z.number().min(0), end: z.number(), title: t(80), visual: t(400), text: t(160).optional(),
      framing: t(40).optional(), camera: t(40).optional(), transition: t(40).optional(), sync: z.boolean().optional(),
    })).max(30),
  }).describe("A timed audiovisual script. Event times are seconds into the video."),
  z.object({
    type: z.literal("shots"), title: t(80).optional(),
    shots: z.array(z.object({
      title: t(80), action: t(300), framing: t(40).optional(), movement: t(40).optional(), location: t(120).optional(),
      seconds: z.number().min(0).max(120).optional(), takes: z.number().int().min(1).max(20).optional(), required: z.boolean().optional(), sync: t(160).optional(), done: z.boolean().optional(),
    })).max(40),
  }).describe("What to film: one row per shot."),
]);
export type BlockT = z.infer<typeof Block> & { id?: string };
export const withIds = (blocks: BlockT[]) => blocks.map((b) => ({ ...b, id: b.id || uid() }));

/** An idea card's size on the board: wide enough to read, tall enough for its preview. */
export const IDEA_SIZE = { w: 300, h: 300 };

/** The idea in words, for a Dot reading the board. */
export function describeIdea(i: any, full = false): string {
  const b: any[] = i.blocks ?? [], out: string[] = [];
  for (const x of b) {
    if (x.type === "text" && x.text) out.push(x.text);
    else if (x.type === "pitch") out.push(`${x.insight ? `Insight: ${x.insight} | ` : ""}Hook: ${x.hook} | Mechanic: ${x.mechanic}${x.feel ? ` | Feel: ${x.feel}` : ""}${x.moment ? ` | Moment: ${x.moment}` : ""}${full && x.why ? ` | Why: ${x.why}` : ""}${full && x.seeding ? ` | Seeding: ${x.seeding}` : ""}${x.friction ? ` | Friction: ${x.friction}` : ""}`);
    else if (x.type === "snippet") out.push(`Song ${x.start.toFixed(1)}–${x.end.toFixed(1)} s${x.label ? ` (${x.label})` : ""}`);
    else if (x.type === "format") out.push(full ? `Format: ${x.premise} Mechanic: ${x.mechanic}. Stages: ${x.stages.map((s: any) => `${s.name} (${s.desc})`).join("; ")}. Keep: ${x.keep.join(", ")}. Change: ${x.change.join(", ")}.` : `[format: ${x.mechanic}]`);
    else if (x.type === "script") out.push(full ? `Script (${x.duration}s from song ${x.songStart ?? 0}s): ${x.events.map((e: any) => `${e.start}-${e.end}s ${e.title}: ${e.visual}`).join(" / ")}` : `[script: ${x.events.length} events, ${x.duration}s]`);
    else if (x.type === "shots") out.push(full ? `Shots: ${x.shots.map((s: any) => `${s.title} (${s.action})${s.done ? " ✓" : ""}`).join("; ")}` : `[shot list: ${x.shots.length} shots]`);
    else if (x.type === "checklist") out.push(`Checklist: ${x.items.map((k: any) => (k.done ? "✓ " : "") + k.text).join("; ")}`);
    else if (x.type === "reference") out.push(`Reference: ${x.title}${x.url ? ` <${x.url}>` : ""}`);
    else if (["image", "video", "audio"].includes(x.type)) out.push(`[${x.type} asset=${x.asset}]`);
  }
  const text = out.join(full ? "\n" : " / ");
  return full ? text : text.slice(0, 320) + (text.length > 320 ? "…" : "");
}
