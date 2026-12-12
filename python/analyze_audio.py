"""Deterministic music analysis: tempo, beats, bars, onsets, energy, sections, drops, hook candidates. No trained model.

usage: analyze_audio.py AUDIO > json
"""
import json
import sys

import librosa
import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter

HOP, SR = 512, 22050


def main(path: str) -> dict:
    y, _ = librosa.load(path, sr=SR, mono=True)
    dur = len(y) / SR
    if dur < 4:
        raise SystemExit("The audio is shorter than four seconds.")
    onset = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP)
    _, rough = librosa.beat.beat_track(onset_envelope=onset, sr=SR, hop_length=HOP, units="time", start_bpm=130)
    if len(rough) < 8:
        raise SystemExit("No steady beat was found in this audio.")
    # A regular grid: choose the period and phase that collect the most onset energy near the tracked tempo.
    p0 = float(np.median(np.diff(rough)))
    t = librosa.times_like(onset, sr=SR, hop_length=HOP)
    env = np.interp(np.arange(0, dur, 0.002), t, onset / (onset.max() + 1e-9))
    env -= env.mean()
    wide = gaussian_filter1d(env, 10)  # 20 ms: tolerant while searching, exact when refining

    def score(x, p: float, ph: float) -> float:
        g = np.arange(ph, dur, p)
        return float(x[np.minimum((g / 0.002).astype(int), len(x) - 1)].sum() / len(g) ** 0.5)

    best = max((score(wide, p, ph), p, ph) for p in p0 * np.linspace(0.97, 1.03, 301) for ph in np.arange(0, p0, 0.016))
    best = max((score(gaussian_filter1d(env, 3), p, ph), p, ph) for p in best[1] * np.linspace(0.9997, 1.0003, 31) for ph in best[2] + np.linspace(-0.03, 0.03, 31) if ph >= -0.012)
    # The onset envelope peaks about 35 ms after the attack (measured on a synthesised score).
    period, phase = best[1], max(0.0, best[2] - 0.035)
    beats = np.arange(phase, dur - 0.1, period)  # a beat in the last instant has nothing to measure

    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP))
    f = librosa.fft_frequencies(sr=SR, n_fft=2048)
    rms = librosa.feature.rms(S=S, frame_length=2048)[0]
    low = np.sqrt((S[f < 150] ** 2).sum(0))
    tt = librosa.times_like(rms, sr=SR, hop_length=HOP)

    def per_beat(x):
        i = np.minimum(np.searchsorted(tt, np.append(beats, dur)), len(tt) - 1)
        return np.array([x[a:max(a + 1, b)].mean() for a, b in zip(i[:-1], i[1:])])

    # Bars: the beat phase where harmony and bass change most, assuming four beats per bar.
    chroma = librosa.feature.chroma_stft(S=S ** 2, sr=SR)
    cb = np.stack([per_beat(c) for c in chroma])
    nov = np.r_[0, np.linalg.norm(np.diff(cb, axis=1), axis=0)] + np.r_[0, np.abs(np.diff(per_beat(low) / low.max()))] * 2
    down = int(np.argmax([nov[k::4].mean() for k in range(4)]))
    bars = beats[down::4]
    edges = np.append(bars, dur)

    def per_bar(x):
        i = np.minimum(np.searchsorted(tt, edges), len(tt) - 1)
        return np.array([x[a:max(a + 1, b)].mean() for a, b in zip(i[:-1], i[1:])])

    E, B = per_bar(rms), per_bar(low)
    E, B = E / E.max(), B / B.max()
    mfcc = librosa.feature.mfcc(S=librosa.power_to_db(librosa.feature.melspectrogram(S=S ** 2, sr=SR)), n_mfcc=13)
    F = np.stack([per_bar(m) for m in mfcc] + [10 * per_bar(rms) / rms.max()] * 3 + [10 * per_bar(low) / low.max()] * 3)
    F = (F - F.mean(1, keepdims=True)) / (F.std(1, keepdims=True) + 1e-9)
    # Section boundaries: bars whose following two bars differ most from the preceding two.
    n = len(bars)
    d = np.array([np.linalg.norm(F[:, i:i + 2].mean(1) - F[:, max(0, i - 2):i].mean(1)) if 2 <= i <= n - 2 else 0 for i in range(n)])
    thr = max(np.median(d) * 1.25, d.max() * 0.32)
    cuts = [0]
    for i in range(2, n - 1):
        if d[i] >= thr and d[i] == d[max(0, i - 1):i + 2].max() and i - cuts[-1] >= 2:
            cuts.append(i)
    cuts.append(n)
    sections, drops, builds = [], [], []
    for a, b in zip(cuts[:-1], cuts[1:]):
        e, lo = float(E[a:b].mean()), float(B[a:b].mean())
        sections.append({"start": float(0 if a == 0 else bars[a]), "end": float(edges[b]), "label": "", "energy": round(e, 3), "_low": lo, "_a": a, "_b": b})
    for k, s in enumerate(sections):
        p = sections[k - 1] if k else None
        if s["energy"] > 0.72 and s["_low"] > 0.6 and p and s["_low"] - p["_low"] > 0.25:
            s["label"] = "drop"
            drops.append(s["start"])
            if p["label"] != "drop":
                rising = E[p["_a"]:p["_b"]]
                if len(rising) >= 2 and rising[-1] > rising[0] * 1.08 or p["_low"] < 0.35:
                    p["label"] = "build"
                    builds.append({"start": p["start"], "end": p["end"]})
        elif s["energy"] > 0.72 and p and p["label"] == "drop":
            s["label"] = "drop"
    for k, s in enumerate(sections):
        if not s["label"]:
            s["label"] = "intro" if k == 0 else "outro" if k == len(sections) - 1 else "break" if s["_low"] < 0.35 else "verse"

    on = librosa.onset.onset_detect(onset_envelope=onset, sr=SR, hop_length=HOP)
    onsets = [{"t": round(float(t[i]), 3), "s": round(float(onset[i] / onset.max()), 3)} for i in on]
    # Hook candidates: 8-bar windows that start on a bar; contrast (quiet, then a drop inside) scores highest.
    hooks, L = [], 8
    for i in range(0, max(1, n - L + 1)):
        a, b = float(bars[i]), float(edges[min(n, i + L)])
        inside = [x for x in drops if a + period * 4 <= x <= a + (b - a) * 0.6]
        e = float(E[i:i + L].mean())
        sc = 0.45 * e + (0.4 if inside else 0) + 0.15 * float(np.ptp(E[i:i + L]))
        if inside:  # room for a build-up: best when the drop is in the middle
            sc += 0.15 - 0.6 * abs((inside[0] - a) / (b - a) - 0.5)
        why = f"drop lands {inside[0] - a:.1f} s in" if inside else "full energy throughout" if e > 0.8 else "steady, lower energy"
        hooks.append({"start": round(a, 3), "end": round(b, 3), "score": round(min(sc, 1), 3), "reason": why})
    hooks.sort(key=lambda h: -h["score"])
    keep = []
    for h in hooks:
        if all(min(h["end"], k["end"]) - max(h["start"], k["start"]) < 0.5 * (h["end"] - h["start"]) for k in keep):
            keep.append(h)
        if len(keep) == 4:
            break
    hop = 0.1
    grid = np.arange(0, dur, hop)
    smooth = lambda x: np.round(np.interp(grid, tt, median_filter(x / x.max(), 5)), 3).tolist()
    m = 1600
    pk = np.abs(y[: len(y) // m * m].reshape(m, -1)).max(1)
    return {"duration": round(dur, 3), "bpm": round(60 / period, 2), "beats": np.round(beats, 4).tolist(), "downbeats": np.round(bars, 4).tolist(), "onsets": onsets,
            "energy": smooth(rms), "bass": smooth(low), "energyHop": hop, "peaks": np.round(pk / pk.max(), 3).tolist(),
            "sections": [{k: v for k, v in s.items() if k[0] != "_"} for s in sections], "drops": drops, "buildups": builds, "hooks": keep,
            "method": f"librosa {librosa.__version__}: onset envelope, regular beat grid, bar-level novelty. Assumes 4/4. Section names are rules on loudness and bass."}


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1]), allow_nan=False))
