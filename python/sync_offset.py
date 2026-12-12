"""Find where in the song a take filmed to playback starts, from the take's own audio.

usage: sync_offset.py SONG VIDEO FFMPEG [FFPROBE]
Progress lines: {"p": 0..1}. The last line is {"result": {...}}:
  {"offset": seconds into the song at video t=0 (negative: the take started before the song), "confidence": 0..1, "method": ..., "overlap": s}
  {"offset": null, "confidence": c, "reason": "..."} when the video has no audio, the audio is silent, or the match is not clear.

Method, coarse to fine:
  1. Both signals are decoded to 16 kHz mono. Features at a 10 ms hop: a log-mel onset envelope (what drums and plucks do) and a
     12-bin chroma (what the harmony does). Each feature is normalised in a sliding 3 s window, so volume, the mic's frequency
     response and steady room noise matter little.
  2. Coarse: normalised cross-correlation of both features at a 40 ms hop over every lag where at least 3 s (or 60 % of the take)
     overlaps the song, so takes that start before the song or run past its end are found too.
  3. Fine: the five best coarse candidates are re-scored at 10 ms within +-80 ms; the best is refined with a 2 ms onset envelope
     within +-20 ms, then by a parabola through the peak.
  4. Confidence compares the best peak with the best one at least 0.3 s away (a repeated bar gives a second peak of nearly the same
     height and so a low confidence) and with the absolute correlation.
"""
import json
import subprocess
import sys

import numpy as np

SR = 16000
HOP = 160  # 10 ms
FINE_HOP = 32  # 2 ms
MIN_CONF = 0.35


def say(x):
    print(json.dumps(x), flush=True)


def decode(ffmpeg, path, start=None):
    cmd = [ffmpeg, "-v", "error", "-nostdin", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    p = subprocess.run(cmd, capture_output=True)
    if p.returncode:
        return None
    return np.frombuffer(p.stdout, dtype=np.float32).astype(np.float64)


def stream_starts(ffprobe, path):
    """Seconds the first audio sample comes after the first video frame (edit lists and container delays)."""
    if not ffprobe:
        return 0.0, True
    p = subprocess.run([ffprobe, "-v", "error", "-show_entries", "stream=codec_type,start_time", "-of", "json", path], capture_output=True, text=True)
    try:
        st = json.loads(p.stdout)["streams"]
    except Exception:
        return 0.0, True
    v = [float(s.get("start_time") or 0) for s in st if s.get("codec_type") == "video"]
    a = [float(s.get("start_time") or 0) for s in st if s.get("codec_type") == "audio"]
    if not a:
        return 0.0, False
    return (a[0] - v[0]) if v else 0.0, True


def local_norm(x, win):
    """Subtract a moving mean and divide by a moving standard deviation along the last axis."""
    from scipy.ndimage import uniform_filter1d

    m = uniform_filter1d(x, win, axis=-1, mode="nearest")
    v = uniform_filter1d((x - m) ** 2, win, axis=-1, mode="nearest")
    return (x - m) / np.sqrt(v + 1e-3 * (np.mean(v) + 1e-12))


def features(y, hop):
    import librosa

    S = librosa.feature.melspectrogram(y=y, sr=SR, n_fft=1024, hop_length=hop, n_mels=64, fmin=40, fmax=7600, power=2.0)
    L = np.log1p(1000 * S / (S.max() + 1e-12))
    on = np.maximum(0, np.diff(L, axis=1, prepend=L[:, :1])).mean(0)
    on = local_norm(on[None], max(3, int(3 * SR / hop)))[0]
    if hop != HOP:
        return on, None
    C = librosa.feature.chroma_stft(y=y, sr=SR, n_fft=4096, hop_length=hop, tuning=0.0)
    C = np.log1p(20 * C)
    C = local_norm(C, int(3 * SR / hop))
    return on, C


def ncc(song, clip, min_overlap):
    """Normalised cross-correlation for every lag (clip start in song frames), partial overlap allowed.
    song: (d, n), clip: (d, m). Returns lags, scores, overlap lengths."""
    from scipy.signal import fftconvolve

    d, n = song.shape
    m = clip.shape[1]
    lags = np.arange(-(m - min_overlap), n - min_overlap + 1)
    full = sum(fftconvolve(song[i], clip[i][::-1], mode="full") for i in range(d))  # index j -> lag j-(m-1)
    xc = full[lags + m - 1]
    s2 = np.r_[0, np.cumsum((song ** 2).sum(0))]
    c2 = np.r_[0, np.cumsum((clip ** 2).sum(0))]
    a = np.clip(lags, 0, n)  # song overlap [a, b)
    b = np.clip(lags + m, 0, n)
    ca, cb = a - lags, b - lags  # clip overlap
    es, ec = s2[b] - s2[a], c2[cb] - c2[ca]
    ov = b - a
    sc = xc / np.sqrt(es * ec + 1e-9)
    sc[ov < min_overlap] = -1
    return lags, sc, ov


def peaks(sc, k, sep):
    out, s = [], sc.copy()
    for _ in range(k):
        i = int(np.argmax(s))
        if s[i] <= -1:
            break
        out.append(i)
        s[max(0, i - sep):i + sep + 1] = -1
    return out


def parabola(y0, y1, y2):
    den = y0 - 2 * y1 + y2
    return 0.0 if abs(den) < 1e-12 else float(np.clip(0.5 * (y0 - y2) / den, -0.5, 0.5))


def main(song_path, video_path, ffmpeg, ffprobe=None):
    delay, has = stream_starts(ffprobe, video_path)
    if not has:
        return say({"result": {"offset": None, "confidence": 0, "reason": "The video has no audio track."}})
    song, clip = decode(ffmpeg, song_path), decode(ffmpeg, video_path)
    if song is None or not len(song):
        return say({"result": {"offset": None, "confidence": 0, "reason": "The song could not be read."}})
    if clip is None or len(clip) < SR:
        return say({"result": {"offset": None, "confidence": 0, "reason": "The video has no usable audio."}})
    if np.sqrt(np.mean(clip ** 2)) < 1e-4:
        return say({"result": {"offset": None, "confidence": 0, "reason": "The video's audio is silent."}})
    say({"p": 0.1})

    on_s, ch_s = features(song, HOP)
    on_c, ch_c = features(clip, HOP)
    say({"p": 0.4})
    n, m = len(on_s), len(on_c)
    min_ov = int(min(3 * SR / HOP, 0.6 * m))
    if min_ov < 1.5 * SR / HOP:
        return say({"result": {"offset": None, "confidence": 0, "reason": "The video's audio is too short to match (under 2.5 s)."}})

    # coarse: 40 ms frames (average pooling of the 10 ms features)
    q = 4
    pool = lambda x: x[..., : x.shape[-1] // q * q].reshape(*x.shape[:-1], -1, q).mean(-1)
    S = np.vstack([pool(on_s)[None] * np.sqrt(12), pool(ch_s)])  # onset weighted like the 12 chroma rows together
    C = np.vstack([pool(on_c)[None] * np.sqrt(12), pool(ch_c)])
    lags, sc, _ = ncc(S, C, min_ov // q)
    cand = [lags[i] * q for i in peaks(sc, 5, int(0.3 * SR / HOP / q))]
    say({"p": 0.6})

    # fine: 10 ms around each candidate
    S1 = np.vstack([on_s[None] * np.sqrt(12), ch_s])
    C1 = np.vstack([on_c[None] * np.sqrt(12), ch_c])
    L1, s1, ov1 = ncc(S1, C1, min_ov)
    keep = np.zeros(len(L1), bool)
    for c in cand:
        keep |= np.abs(L1 - c) <= 8
    s1m = np.where(keep, s1, -1)
    best = int(np.argmax(s1m))
    # second best anywhere at least 0.3 s away (all lags, not only candidates)
    away = np.abs(L1 - L1[best]) > int(0.3 * SR / HOP)
    second = float(np.max(np.where(away & (ov1 >= min_ov), s1, -1)))
    top = float(s1[best])
    say({"p": 0.75})

    # finest: 2 ms onset envelope within +-20 ms of the 10 ms peak
    t10 = L1[best] * HOP / SR
    on_sf, _ = features(song, FINE_HOP)
    on_cf, _ = features(clip, FINE_HOP)
    Lf, sf, _ = ncc(on_sf[None], on_cf[None], int(min_ov * HOP / FINE_HOP))
    r = int(round(0.02 * SR / FINE_HOP))
    centre = int(round(t10 * SR / FINE_HOP))
    win = np.flatnonzero(np.abs(Lf - centre) <= r)
    t = t10
    method = "onset+chroma NCC, 40 ms -> 10 ms"
    if len(win) >= 3:
        j = win[int(np.argmax(sf[win]))]
        if 0 < j < len(sf) - 1 and win[0] < j < win[-1]:
            t = (Lf[j] + parabola(sf[j - 1], sf[j], sf[j + 1])) * FINE_HOP / SR
            method += " -> 2 ms onset + parabola"
        else:
            t = Lf[j] * FINE_HOP / SR
            method += " -> 2 ms onset"
    say({"p": 0.95})

    # The clip's t=0 is the first decoded audio sample, which comes `delay` seconds after video t=0.
    offset = t - delay
    distinct = max(0.0, (top - max(second, 0.0)) / max(top, 1e-6))
    conf = float(np.clip(np.sqrt(distinct) * np.clip((top - 0.08) / 0.3, 0, 1) * 1.6, 0, 1))
    ov_s = float(ov1[best] * HOP / SR)
    res = {"offset": round(float(offset), 4), "confidence": round(conf, 3), "method": method, "correlation": round(top, 3), "runnerUp": round(second, 3), "overlap": round(ov_s, 2)}
    if conf < MIN_CONF:
        # Places that fit almost as well: usually the same bars repeated later in the song. Offered, never chosen.
        alt = [{"offset": round(float(L1[i] * HOP / SR - delay), 3), "correlation": round(float(s1[i]), 3)} for i in peaks(np.where(ov1 >= min_ov, s1, -1), 4, int(0.3 * SR / HOP)) if s1[i] > top - 0.05]
        res = {"offset": None, "confidence": round(conf, 3), "bestGuess": res["offset"], "correlation": res["correlation"], "runnerUp": res["runnerUp"], "method": method,
               "candidates": alt if top > 0.3 else [],
               "reason": f"The take's audio fits {len(alt)} places in the song about equally well (repeated bars), so none is chosen." if top > 0.3 and len(alt) > 1
               else "The take's audio does not match one place in the song clearly enough." if top > 0.3 else "The take's audio does not sound like this song."}
    say({"result": res})


if __name__ == "__main__":
    main(*sys.argv[1:5])
