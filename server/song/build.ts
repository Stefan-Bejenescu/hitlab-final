// Reconciling: the measurements say when, the listening says what. Heard times snap to the measured bar lines; sections keep
// the listener's names and feel; the result is (1) the asset's analysis (tempo, sections, hooks: what the board and the edit
// tools use), and (2) the Song DNA, written in the shape the Song DNA page and the Dots' song_dna brief read.
import type { Heard } from "./hear.ts";

const r2 = (x: number) => Math.round(x * 100) / 100;
const clamp01 = (x: any) => Math.max(0, Math.min(1, Number(x) || 0));
export const snapTo = (grid: number[], t: number) => (grid.length ? grid.reduce((b, d) => (Math.abs(d - t) < Math.abs(b - t) ? d : b), grid[0]) : t);
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Heard sections on the bar grid, contiguous from 0 to the end; measured sections when nothing was heard. */
function sectionsOf(m: any, h: Heard | null) {
  const D: number[] = m.downbeats ?? [], dur = m.duration, bar = m.barSeconds;
  const energyAt = (a: number, b: number) => { const e = m.energy ?? [], k = m.energyHop || 0.1, s = e.slice(Math.floor(a / k), Math.max(Math.floor(a / k) + 1, Math.floor(b / k))); return s.length ? r2(s.reduce((x: number, y: number) => x + y, 0) / s.length) : 0.5; };
  const src = h?.sections?.length ? [...h.sections].sort((a: any, b: any) => a.start - b.start) : m.sections.map((s: any) => ({ ...s, label: s.label }));
  const out: any[] = [];
  for (const s of src) {
    const start = out.length ? out[out.length - 1].end : 0, endRaw = Math.min(dur, Math.max(Number(s.end) || 0, start + bar / 2));
    const end = endRaw >= dur - bar / 2 ? dur : r2(snapTo(D, endRaw));
    if (end - start < bar / 2) continue;
    out.push({ ...s, start: r2(start), end: r2(end), energy: energyAt(start, end), heardEnergy: s.energy != null && h ? clamp01(s.energy) : undefined });
  }
  if (out.length) out[out.length - 1].end = dur;
  const count: Record<string, number> = {};
  return out.map((s, i) => { const L = String(s.label || "section"); count[L] = (count[L] ?? 0) + 1; return { ...s, id: `sec_${i + 1}`, name: `${cap(L)}${count[L] > 1 || src.filter((x: any) => x.label === L).length > 1 ? ` ${count[L]}` : ""}` }; });
}

function momentsOf(m: any, h: Heard | null) {
  const D: number[] = m.downbeats ?? [], dur = m.duration, bar = m.barSeconds;
  const list = h?.moments?.length ? h.moments : m.hooks.map((x: any, i: number) => ({ title: `Measured hook window ${i + 1}`, kind: "hook", start: x.start, end: x.end, character: "Highest-energy 8-bar window by measurement", cutPoints: [] }));
  return list.map((x: any, i: number) => {
    const start = r2(snapTo(D, Math.max(0, Number(x.start) || 0))), end = r2(Math.min(dur, Math.max(start + bar, snapTo(D, Number(x.end) || start + 8 * bar))));
    return { ...x, id: `snip_${i + 1}`, start, end, cutPoints: (x.cutPoints ?? []).filter((c: any) => c.time >= start - 0.5 && c.time <= end + 0.5).map((c: any) => ({ ...c, time: r2(c.time) })) };
  });
}

/** What the board and the tools read on the asset: the bar grid, named sections, drops, builds and hook windows. */
export function analysisOf(m: any, h: Heard | null) {
  const sections = sectionsOf(m, h), moments = momentsOf(m, h);
  const hooks = moments.filter((x: any) => x.kind === "hook" || x.kind === "drop").map((x: any) => ({ start: x.start, end: x.end, label: x.title }));
  return {
    v: 3, bpm: m.bpm, duration: m.duration, barSeconds: m.barSeconds, downbeats: m.downbeats, beats: m.beats, energy: m.energy, energyHop: m.energyHop,
    sections: sections.map((s: any) => ({ label: s.name, kind: s.label, start: s.start, end: s.end, energy: s.energy, feel: s.feel })),
    drops: m.drops, buildups: m.buildups, hooks: hooks.length ? hooks : m.hooks, heard: !!h,
    method: m.method + (h ? `; listened to by ${h._model ?? "an audio model"} (sections, moments and lyrics as heard, snapped to bar lines)` : "; not listened to yet"),
  };
}

/** The Song DNA, in the shape the Song DNA page reads (version 7: measured + heard, no Music Flamingo). */
export function dnaOf(asset: { id: string; name: string }, m: any, h: Heard | null, o: { title: string; artist?: string }) {
  const sections = sectionsOf(m, h), moments = momentsOf(m, h), H = h ?? {};
  const ly = H.lyrics ?? {}, lines = (ly.lines ?? []).map((l: any) => ({ ...l, start: r2(l.start), end: r2(l.end) }));
  const words = (H.mood ?? []).map((w: string, i: number, a: string[]) => ({ label: w, score: r2(1 - i / Math.max(1, a.length) * 0.6) }));
  const em = (H.emotions ?? []).map((e: any) => ({ word: e.word, meaning: e.meaning, vocalEvidence: e.evidence, productionEvidence: e.evidence, timestampStart: r2(e.start ?? 0), timestampEnd: r2(e.end ?? m.duration), basis: "audio-observed" }));
  return {
    version: 7, status: h ? "complete" : "measured", songId: asset.id, title: o.title, artist: o.artist ?? "", analyzedAt: new Date().toISOString(),
    methodology: {
      perceptualModel: h ? `${h._model ?? "Gemini"} via the Antigravity CLI (listened to the whole song against the measurements)` : "not listened to yet",
      foundationalModels: "Beat This! (beats and bars), Demucs htdemucs (vocal stem), faster-whisper (transcript of the vocal stem)",
      computationalEngine: "librosa (energy, spectral balance, sections by repetition)", synthesisModel: h ? "reconciled in Hitlab: heard times snapped to measured bar lines" : "", pipelineVersion: 7,
      note: "Times, tempo and bars are measured. Feel, section names, lyric corrections, translations and moments are what the listening model heard: a reading, not a measurement.",
    },
    foundational: {
      source: { songId: asset.id, duration: m.duration }, vocalStatus: m.vocalBars ? (m.vocalBars.filter(Boolean).length / Math.max(1, m.vocalBars.length) > 0.3 ? "prominent" : "sparse") : "unknown",
      vocalActivityRatio: m.vocalBars ? r2(m.vocalBars.filter(Boolean).length / Math.max(1, m.vocalBars.length)) : null,
      leadVocals: H.characteristics?.vocals ? { role: H.characteristics.vocals.label, delivery: H.characteristics.vocals.detail } : null,
      languages: ly.languages ?? (m.lyrics?.language ? [m.lyrics.language] : []), lyricQuotes: [],
      transcript: m.lyrics ? { status: "ok", language: m.lyrics.language, languageProbability: m.lyrics.languageProbability, snippet: (m.lyrics.lines ?? []).map((l: any) => l.text).join(" ").slice(0, 400) } : null,
      conflicts: [],
    },
    verifiedMeasurements: { duration: m.duration, bpm: m.bpm, beatCount: m.beats?.length, onsetRatePerSec: m.onsetRatePerSec, percussiveShare: m.percussiveShare, lowBandRatio: m.lowBandRatio, vocalBandRatio: m.vocalBandRatio, highBandRatio: m.highBandRatio, spectralCentroidHz: m.spectralCentroidHz, energyArc: m.energyArc, energyThirds: m.energyThirds, dynamicContrast: m.dynamicContrast },
    signature: H.identity ?? { label: "Not listened to yet", tagline: "", description: "Only measured so far." },
    genres: H.genres ?? [], characteristics: H.characteristics ?? {},
    contexts: (H.scenes ?? []).map((s: any) => ({ name: s.name, why: s.why, evidence: "audio-observed", basis: s.why })),
    comparable: { sound: (H.soundsLike ?? []).map((s: any) => ({ title: s.title, artist: s.artist, reason: s.why, similarity: s.why, basis: "heard", verified: false })), mood: [], positioning: [] },
    emotionAndNarrative: {
      dominantEmotions: em.slice(0, 2), secondaryEmotions: em.slice(2),
      centralTheme: { statement: H.theme?.statement, perspective: H.theme?.perspective, languageAccessibility: H.theme?.whoUnderstands,
        lyricEvidence: (ly.hookLines ?? []).map((l: any) => ({ line: l.text, translation: l.translation, why: l.why, landsWithoutTranslation: l.landsWithoutTranslation })) },
      emotionalContrast: { description: H.emotionalArc }, songVsListenerNote: H.emotionalArc,
      experiences: (H.lifeMoments ?? []).map((x: any) => ({ title: x.title, description: x.description, timestampStart: r2(x.start ?? 0), timestampEnd: r2(x.end ?? m.duration), basis: "inferred" })),
    },
    creativeWorlds: (H.visualWorlds ?? []).map((w: any) => ({ name: w.name, subtitle: (w.communities ?? []).slice(0, 3).join(" · "), description: w.aesthetic, aesthetic: w.aesthetic, culturalCodes: [], environments: w.environments ?? [], communities: w.communities ?? [], expressionForms: [], audiovisualApps: [], musicalCues: w.cues ?? [], basis: "inferred", externalEvidence: [] })),
    lyrics: { languages: ly.languages ?? [], meaning: ly.meaning, lines, hookLines: ly.hookLines ?? [], machine: m.lyrics ?? null },
    unknowns: H.unsure ?? [], hypotheses: [], dependencies: [],
    temporal: {
      duration: m.duration, bpm: m.bpm, beats: m.beats, downbeats: m.downbeats, onsetTimes: [], waveformPeaks: m.waveformPeaks,
      sections: sections.map((s: any) => ({ id: s.id, label: s.name, kind: s.label, start: s.start, end: s.end, energy: s.energy, vocalsActive: s.vocals != null ? s.vocals > 0.3 : true, summary: [s.feel, s.lyricMeaning && `Words: ${s.lyricMeaning}`].filter(Boolean).join(" "), delivery: s.delivery, instrumentation: s.instrumentation, contrast: s.contrast, goodFor: s.goodFor })),
      recommendedSnippets: moments.map((x: any) => ({
        id: x.id, title: x.title, category: x.kind, contour: x.contour, start: x.start, end: x.end, duration: r2(x.end - x.start), musicalCharacter: x.character, emotionMeaning: x.feeling,
        syncCues: (x.cutPoints ?? []).map((c: any) => ({ time: c.time, type: "Cut point", description: c.what, musicalBasis: "heard, on the bar grid", source: "listening" })),
        affordances: x.suits ?? [], participationMechanism: x.participation, participationFriction: { level: x.effort ?? "medium", reason: x.participation ?? "" },
        usability: { standalone: !!x.standalone, clearBoundaries: true, loopable: !!x.loopable, needsContext: !x.standalone, note: "" }, basis: h ? "audio-observed" : "measured",
      })),
    },
    audio: { computational: { duration: m.duration, bpm: m.bpm, beats: m.beats, downbeats: m.downbeats, waveformPeaks: m.waveformPeaks, energyArc: m.energyArc, energyThirds: m.energyThirds, percussiveShare: m.percussiveShare, lowBandRatio: m.lowBandRatio, vocalBandRatio: m.vocalBandRatio, highBandRatio: m.highBandRatio, spectralCentroidHz: m.spectralCentroidHz, onsetRatePerSec: m.onsetRatePerSec, dynamicContrast: m.dynamicContrast }, perceptual: { mood: words, pace: H.characteristics?.pace ? [{ label: H.characteristics.pace.label, score: 1 }] : [], contexts: (H.scenes ?? []).map((s: any, i: number) => ({ label: s.name, score: r2(1 - i * 0.1) })) } },
  };
}
