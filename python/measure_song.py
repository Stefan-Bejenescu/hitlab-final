"""Measures a song for Hitlab: everything that can be measured, nothing that has to be heard.

  beats and bars   Beat This! (CPJKU, ISMIR 2024) beat and downbeat tracking; the tempo comes from the beat intervals, so it
                   does not lock onto a related tempo the way onset-autocorrelation trackers do (144 for a song at 108).
  energy           loudness curve, waveform peaks, spectral balance, percussive share, dynamic contrast.
  sections         bar-synchronous timbre and harmony, segmented and clustered by repetition (A, B, C …), on bar lines.
  drops, builds    where the energy jumps on a bar line, and the rising bars before it; 8-bar hook windows.
  vocals           Demucs (htdemucs) separates the vocal stem; vocal activity per bar comes from it.
  lyrics           faster-whisper on the vocal stem: lines with times and the language. Machine transcription of singing
                   is rough; the listening pass corrects it.

Usage: measure_song.py <audio file> <ffmpeg> [--no-vocals]
Prints JSON lines: {"step": …} as it goes, and {"result": …} last. Uses only models already on this computer.
"""
import json, os, sys, tempfile, subprocess, time
from fractions import Fraction
import numpy as np

def step(name, **kw): print(json.dumps({"step": name, **kw}), flush=True)
def r3(x): return round(float(x), 3)

def decode(src, ffmpeg, tmp):
    wav = os.path.join(tmp, "song.wav")
    subprocess.run([ffmpeg, "-y", "-v", "error", "-i", src, "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", wav], check=True, timeout=120)
    import soundfile as sf
    st, sr = sf.read(wav, dtype="float32", always_2d=True)
    return st.T, sr  # (2, n)

def beats_and_bars(mono22):
    from beat_this.inference import Audio2Beats
    model = Audio2Beats(checkpoint_path="final0", device="cpu", dbn=False)
    b, d = model(mono22, 22050)
    beats = sorted(float(x) for x in b); downs = sorted(float(x) for x in d)
    ibi = np.diff(beats) if len(beats) > 2 else np.array([0.5])
    bpm = 60.0 / float(np.median(ibi))
    # a bar grid without gaps: where the tracker missed a downbeat, fill from the beat grid (4 beats a bar)
    if len(downs) < 4 and len(beats) > 8: downs = beats[::4]
    return beats, downs, bpm, "Beat This! (final0, CPU)"

def energy_curve(mono, sr, hop_s=0.1):
    import librosa
    hop = int(sr * hop_s)
    rms = librosa.feature.rms(y=mono, frame_length=hop * 2, hop_length=hop)[0]
    db = librosa.amplitude_to_db(rms + 1e-9, ref=np.max)
    lo, hi = np.percentile(db, 5), np.percentile(db, 98)  # the song's own range: mastered pop sits near the top of the scale
    e = np.clip((db - lo) / max(1e-6, hi - lo), 0, 1)
    return e, hop_s

def peaks(mono, n=960):
    k = max(1, len(mono) // n)
    return [r3(np.abs(mono[i * k:(i + 1) * k]).max() if mono[i * k:(i + 1) * k].size else 0) for i in range(n)]

def bar_features(mono, sr, bars):
    import librosa
    hop = 512
    chroma = librosa.feature.chroma_cqt(y=mono, sr=sr, hop_length=hop)
    mfcc = librosa.feature.mfcc(y=mono, sr=sr, n_mfcc=13, hop_length=hop)
    frames = librosa.time_to_frames(bars, sr=sr, hop_length=hop)
    frames = np.clip(frames, 0, chroma.shape[1] - 1)
    c = librosa.util.sync(chroma, frames, aggregate=np.median)
    m = librosa.util.sync(mfcc, frames, aggregate=np.mean)
    m = (m - m.mean(axis=1, keepdims=True)) / (m.std(axis=1, keepdims=True) + 1e-6)
    return np.vstack([c * 2, m[1:]])  # chroma weighted, MFCC without loudness

def sections(mono, sr, downs, dur, bar_energy):
    import librosa
    if len(downs) < 8: return [{"label": "A", "start": 0.0, "end": r3(dur), "energy": r3(np.mean(bar_energy) if len(bar_energy) else 0.5)}]
    edges = [0.0] + [d for d in downs if 0.5 < d < dur - 0.5] + [dur]
    F = bar_features(mono, sr, np.array(edges[:-1]))
    nbars = F.shape[1]
    k = int(np.clip(round(dur / 17), 4, 10)); k = min(k, max(2, nbars // 2))
    bounds = librosa.segment.agglomerative(F, k)  # first bar index of each segment
    bounds = sorted(set([0] + [int(b) for b in bounds]))
    segs = []
    for i, b in enumerate(bounds):
        e = bounds[i + 1] if i + 1 < len(bounds) else nbars
        if e <= b: continue
        segs.append((b, e))
    # merge one-bar slivers into their neighbour
    merged = []
    for s in segs:
        if merged and s[1] - s[0] < 2: merged[-1] = (merged[-1][0], s[1])
        else: merged.append(s)
    # label by repetition: sections whose average feature is close share a letter
    vecs = [F[:, a:b].mean(axis=1) for a, b in merged]
    letters, protos = [], []
    for v in vecs:
        best, dist = None, 1e9
        for li, p in enumerate(protos):
            dd = float(np.linalg.norm(v - p) / (np.linalg.norm(p) + 1e-6))
            if dd < dist: best, dist = li, dd
        if best is not None and dist < 0.35: letters.append(chr(65 + best))
        else: protos.append(v); letters.append(chr(65 + len(protos) - 1))
    out = []
    for (a, b), L in zip(merged, letters):
        st, en = edges[a], edges[min(b, len(edges) - 1)]
        be = bar_energy[a:b] if b <= len(bar_energy) else bar_energy[a:]
        out.append({"label": L, "start": r3(st), "end": r3(en), "energy": r3(np.mean(be) if len(be) else 0.5), "bars": int(b - a)})
    return out

def drops_and_builds(downs, bar_energy, bar_s):
    drops, builds = [], []
    for i in range(2, len(bar_energy)):
        prev = float(np.mean(bar_energy[max(0, i - 2):i]))
        jump = float(bar_energy[i] - prev)
        if jump > 0.15 and bar_energy[i] > 0.55:
            if drops and downs[i] - drops[-1]["time"] < 8 * bar_s: continue
            drops.append({"time": r3(downs[i]), "strength": r3(jump)})
            j = i - 1
            while j > 0 and bar_energy[j] >= bar_energy[j - 1] - 0.02 and i - j < 8: j -= 1
            if i - j >= 2: builds.append({"start": r3(downs[j]), "end": r3(downs[i])})
    return drops, builds

def hooks(downs, bar_energy, secs, dur, bar_s):
    rep = {}
    for s in secs: rep[s["label"]] = rep.get(s["label"], 0) + 1
    def letter_at(t):
        for s in secs:
            if s["start"] <= t < s["end"]: return s["label"]
        return None
    cands = []
    for i in range(0, max(0, len(downs) - 8)):
        st = downs[i]; en = min(dur, st + 8 * bar_s)
        e = float(np.mean(bar_energy[i:i + 8])); L = letter_at(st + 0.1)
        score = e * (1 + 0.15 * (rep.get(L, 1) - 1))
        cands.append({"start": r3(st), "end": r3(en), "score": r3(score), "section": L})
    cands.sort(key=lambda c: -c["score"])
    picked = []
    for c in cands:
        if all(abs(c["start"] - p["start"]) >= 8 * bar_s for p in picked): picked.append(c)
        if len(picked) == 3: break
    return picked

def spectral(mono, sr):
    import librosa
    S = np.abs(librosa.stft(mono, n_fft=2048, hop_length=1024))
    f = librosa.fft_frequencies(sr=sr, n_fft=2048); p = (S ** 2).sum(axis=1); tot = p.sum() + 1e-9
    band = lambda lo, hi: float(p[(f >= lo) & (f < hi)].sum() / tot)
    H, P = librosa.decompose.hpss(S)
    onset = librosa.onset.onset_detect(y=mono, sr=sr, units="time")
    return {"spectralCentroidHz": round(float(librosa.feature.spectral_centroid(S=S, sr=sr).mean()), 1), "lowBandRatio": r3(band(20, 250)),
            "vocalBandRatio": r3(band(250, 4000)), "highBandRatio": r3(band(4000, 20000)), "percussiveShare": r3((P ** 2).sum() / ((H ** 2).sum() + (P ** 2).sum() + 1e-9)),
            "onsetRatePerSec": r3(len(onset) / (len(mono) / sr))}

def load_demucs():
    import torch
    from safetensors.torch import load_file
    from safetensors import safe_open
    from huggingface_hub import snapshot_download
    snap = snapshot_download("adefossez/HTDemucs", local_files_only=True)
    path = os.path.join(snap, "955717e8.safetensors")
    md = safe_open(path, "pt").metadata()
    kw = json.loads(md["kwargs"])
    for k, v in list(kw.items()):
        if isinstance(v, dict) and v.get("_type") == "fraction": kw[k] = Fraction(v["numerator"], v["denominator"])
    from demucs.htdemucs import HTDemucs
    m = HTDemucs(**kw); m.load_state_dict(load_file(path)); m.eval()
    return m

def vocal_stem(stereo, sr):
    import torch
    from demucs.apply import apply_model
    m = load_demucs()
    x = torch.from_numpy(stereo).float()
    ref = x.mean(0); x = (x - ref.mean()) / (ref.std() + 1e-8)
    with torch.no_grad():
        out = apply_model(m, x[None], device="cpu", split=True, overlap=0.15, progress=False)[0]
    out = out * (ref.std() + 1e-8) + ref.mean()
    v = out[m.sources.index("vocals")].mean(0).numpy()
    return v

def transcribe(vocals44, lang=None):
    import librosa
    from faster_whisper import WhisperModel
    v16 = librosa.resample(vocals44, orig_sr=44100, target_sr=16000).astype(np.float32)
    model = WhisperModel(os.environ.get("HITLAB_WHISPER", "small"), device="cpu", compute_type="int8", local_files_only=True)
    segs, info = model.transcribe(v16, language=lang, beam_size=5, vad_filter=True, condition_on_previous_text=False, word_timestamps=False)
    lines = []
    for s in segs:
        t = s.text.strip()
        if not t or s.no_speech_prob > 0.75: continue
        lines.append({"start": r3(s.start), "end": r3(s.end), "text": t, "confidence": r3(np.exp(s.avg_logprob))})
    return {"language": info.language, "languageProbability": r3(info.language_probability), "lines": lines, "model": f"faster-whisper {os.environ.get('HITLAB_WHISPER', 'small')} on the Demucs vocal stem"}

def main(src, ffmpeg, vocals=True):
    import librosa
    t0 = time.time()
    with tempfile.TemporaryDirectory(prefix="hitlab-measure-") as tmp:
        step("decoding")
        stereo, sr = decode(src, ffmpeg, tmp)
        mono = stereo.mean(0); dur = len(mono) / sr
        mono22 = librosa.resample(mono, orig_sr=sr, target_sr=22050)
        step("beats")
        beats, downs, bpm, beat_method = beats_and_bars(mono22)
        bar_s = 240.0 / bpm
        step("energy")
        e, hop_s = energy_curve(mono22, 22050)
        bar_edges = list(downs) + [dur]
        bar_energy = np.array([float(e[int(a / hop_s):max(int(a / hop_s) + 1, int(b / hop_s))].mean()) for a, b in zip(bar_edges[:-1], bar_edges[1:])]) if len(downs) else np.array([float(e.mean())])
        step("sections")
        secs = sections(mono22, 22050, downs, dur, bar_energy)
        drops, builds = drops_and_builds(downs, bar_energy, bar_s)
        hk = hooks(downs, bar_energy, secs, dur, bar_s)
        spec = spectral(mono22, 22050)
        thirds = [r3(x.mean()) for x in np.array_split(e, 3)]
        arc = "builds toward the end" if thirds[2] > thirds[0] + 0.08 else "fades toward the end" if thirds[2] < thirds[0] - 0.08 else "holds its level"
        lyr, vocal_bars = None, None
        if vocals:
            step("separating vocals")
            v = vocal_stem(stereo, sr)
            vr = np.array([float(np.sqrt(np.mean(v[int(a * sr):max(int(a * sr) + 1, int(b * sr))] ** 2))) for a, b in zip(bar_edges[:-1], bar_edges[1:])]) if len(downs) else np.array([])
            if vr.size: vocal_bars = [bool(x > max(0.02, 0.25 * np.percentile(vr, 90))) for x in vr]
            step("transcribing lyrics")
            lyr = transcribe(v)
        for s in secs:
            if vocal_bars:
                i0 = next((i for i, d in enumerate(downs) if d >= s["start"] - 0.05), 0); n = max(1, s.get("bars", 1))
                s["vocals"] = r3(np.mean(vocal_bars[i0:i0 + n]) if vocal_bars[i0:i0 + n] else 0)
    return {
        "v": 3, "duration": r3(dur), "bpm": round(bpm, 2), "barSeconds": r3(bar_s), "beats": [r3(b) for b in beats], "downbeats": [r3(d) for d in downs],
        "energy": [r3(x) for x in e], "energyHop": hop_s, "barEnergy": [r3(x) for x in bar_energy], "waveformPeaks": peaks(mono),
        "sections": secs, "drops": drops, "buildups": builds, "hooks": hk, "vocalBars": vocal_bars, "lyrics": lyr,
        "energyThirds": thirds, "energyArc": arc, "dynamicContrast": r3(np.percentile(e, 90) - np.percentile(e, 10)), **spec,
        "method": f"beats and bars: {beat_method}; sections: bar-synchronous chroma and MFCC segmentation (librosa), labelled by repetition; vocals: Demucs htdemucs; lyrics: faster-whisper; {round(time.time() - t0)} s",
    }

if __name__ == "__main__":
    a = sys.argv[1:]
    try:
        res = main(a[0], a[1], vocals="--no-vocals" not in a)
        print(json.dumps({"result": res}, allow_nan=False), flush=True)
    except Exception as e:
        import traceback; traceback.print_exc(file=sys.stderr)
        print(json.dumps({"error": f"{type(e).__name__}: {e}"}), flush=True); sys.exit(1)
