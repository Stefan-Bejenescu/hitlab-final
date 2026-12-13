// On-screen text as an ASS subtitle file, burned in by libass: bold, outlined type in the platforms' safe zones (clear of
// TikTok's and Reels' buttons and caption area), with a pop, a fade or a word-by-word reveal.
import type { Plan, PlanCaption } from "./plan.ts";

export const FONTS = ["seguibl.ttf", "segoeuib.ttf", "segoeuiz.ttf"]; // Segoe UI Black, Bold, Bold Italic (Windows)
const ts = (s: number) => { const cs = Math.max(0, Math.round(s * 100)); return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`; };
const esc = (s: string) => s.replace(/\\/g, "＼").replace(/[{}]/g, (c) => (c === "{" ? "(" : ")")).replace(/\n/g, "\\N");

export function ass(p: Plan) {
  const W = p.width, H = p.height, k = W / 1080, tall = H > W;
  const px = (n: number) => Math.round(n * k);
  // safe zones: vertical video keeps text out of the top 12% and the bottom 24% (the platforms' own UI)
  const top = tall ? Math.round(H * 0.13) : px(60), bottom = tall ? Math.round(H * 0.25) : px(70), side = Math.round(W * 0.08);
  // Style: Name, Fontname, Fontsize, Primary, Secondary, Outline, Back, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
  const st = (name: string, font: string, size: number, o: { outline: number; shadow: number; box?: boolean; italic?: boolean; back?: string; spacing?: number }) =>
    `Style: ${name},${font},${px(size)},&H00FFFFFF,&H00FFFFFF,&H00000000,${o.back ?? "&H64000000"},-1,${o.italic ? -1 : 0},0,0,100,100,${o.spacing ?? 0},0,${o.box ? 3 : 1},${px(o.outline)},${px(o.shadow)},2,${side},${side},${bottom},1`;
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${st("hook", "Segoe UI Black", 106, { outline: 7, shadow: 3, spacing: 1 })}
${st("caption", "Segoe UI Black", 82, { outline: 6, shadow: 2 })}
${st("lyric", "Segoe UI", 68, { outline: 4, shadow: 2, italic: true })}
${st("label", "Segoe UI Black", 48, { outline: 14, shadow: 0, box: true, back: "&H00000000", spacing: 2 })}
${st("sub", "Segoe UI", 50, { outline: 3, shadow: 1, italic: true })}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const align = (c: PlanCaption) => ({ top: 8, middle: 5, bottom: 2 })[c.position];
  const margin = (c: PlanCaption) => (c.position === "top" ? top : c.position === "bottom" ? bottom : 0);
  const lines: string[] = [];
  for (const c of p.captions) {
    const dur = (c.end - c.start) * 1000, text = c.style === "label" ? c.text.toUpperCase() : c.text;
    let tag = `\\an${align(c)}`, f = Math.round(Math.min(180, dur * 0.15)), g = Math.round(Math.min(140, dur * 0.15)); // short stamps barely fade, so they read at full strength
    if (c.animate === "pop") tag += `\\fad(${Math.min(60, f)},${g})\\fscx72\\fscy72\\t(0,130,\\fscx106\\fscy106)\\t(130,210,\\fscx100\\fscy100)`;
    else if (c.animate === "fade") tag += `\\fad(${f},${f})`;
    else if (c.animate === "words") tag += `\\fad(0,${g})`;
    let body = esc(text);
    if (c.animate === "words") { // each word appears in turn, in place (the line is laid out once, so nothing jumps)
      const words = text.split(/\s+/), step = Math.min(320, (dur * 0.6) / Math.max(1, words.length));
      body = words.map((w, i) => `{\\alpha&HFF&\\t(${Math.round(i * step)},${Math.round(i * step + 70)},\\alpha&H00&)}${esc(w)}`).join(" ");
    }
    const sub = c.sub ? `\\N{\\rsub\\an${align(c)}}${esc(c.sub)}` : "";
    lines.push(`Dialogue: ${c.style === "hook" ? 2 : 1},${ts(c.start)},${ts(c.end)},${c.style},,0,0,${margin(c)},,{${tag}}${body}${sub}`);
  }
  return head + lines.join("\n") + "\n";
}
