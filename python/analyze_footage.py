"""Shot-level footage analysis with OpenCV only: cuts, motion, camera movement, light, sharpness, subject position, similarity.

usage: analyze_footage.py VIDEO THUMB_DIR ID_PREFIX
Progress lines: {"progress": 0..1}. The last line is {"result": ...}. "Subject position" is where independent motion and
contrast are, not object recognition; naming subjects is a separate step.
"""
import json
import os
import sys

import cv2
import numpy as np

cv2.setNumThreads(3)
W = 240
STEP = 1 / 12  # seconds between measured frames


def say(x):
    print(json.dumps(x), flush=True)


def main(path, thumbs, prefix):
    cap = cv2.VideoCapture(path)
    fps, n = cap.get(cv2.CAP_PROP_FPS) or 30, int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    w, h = int(cap.get(3)), int(cap.get(4))
    if not cap.isOpened() or n < 2 or not w:
        raise SystemExit("This file could not be read as video.")
    size = (W, max(2, round(h * W / w)))
    os.makedirs(thumbs, exist_ok=True)
    diff, hist0, g0, small = [0.0], None, None, []
    every = max(1, round(fps * STEP))
    i = 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        s = cv2.resize(f, size, interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(s, cv2.COLOR_BGR2HSV)
        hist = cv2.normalize(cv2.calcHist([hsv], [0, 1, 2], None, [12, 6, 6], [0, 180, 0, 256, 0, 256]), None, 1, 0, cv2.NORM_L1)
        g = cv2.cvtColor(s, cv2.COLOR_BGR2GRAY)
        if i:
            diff.append(0.5 * float(cv2.norm(hist, hist0, cv2.NORM_L1)) / 2 + 0.5 * float(cv2.absdiff(g, g0).mean()) / 64)
        hist0, g0 = hist, g
        if i % every == 0:
            full = cv2.cvtColor(cv2.resize(f, (640, round(640 * h / w))), cv2.COLOR_BGR2GRAY)
            small.append((i, g, hsv, float(cv2.Laplacian(full, cv2.CV_64F).var()), hist.ravel()))
        i += 1
        if i % 30 == 0:
            say({"progress": round(0.75 * i / max(n, i), 3)})
    n = i
    d = np.array(diff)
    # A cut is a spike: far above its own neighbourhood, so that fast motion alone does not count.
    cuts = [0]
    for k in range(1, n):
        near = np.r_[d[max(1, k - 8):k], d[k + 1:k + 9]]
        if d[k] > 0.16 and d[k] > 3.0 * (np.median(near) + 0.02) and d[k] == d[max(1, k - 5):k + 6].max() and k - cuts[-1] >= fps * 0.3:
            cuts.append(k)
    cuts.append(n)

    shots = []
    for si, (a, b) in enumerate(zip(cuts[:-1], cuts[1:])):
        fr = [x for x in small if a <= x[0] < b]
        if b - a < 4 or not fr:
            continue
        mag, pans, tilts, zooms, centre = [], [], [], [], []
        for p, q in zip(fr[:-1], fr[1:]):
            fl = cv2.calcOpticalFlowFarneback(p[1], q[1], None, 0.5, 3, 17, 3, 5, 1.1, 0)
            pts = cv2.goodFeaturesToTrack(p[1], 120, 0.02, 6)
            cam = np.zeros(4)
            if pts is not None and len(pts) >= 8:
                xy = pts[:, 0].astype(int)
                M, _ = cv2.estimateAffinePartial2D(pts[:, 0], pts[:, 0] + fl[xy[:, 1], xy[:, 0]], ransacReprojThreshold=1.5)
                if M is not None:
                    cx, cy = size[0] / 2, size[1] / 2
                    cam = np.array([M[0, 0] * cx + M[0, 1] * cy + M[0, 2] - cx, M[1, 0] * cx + M[1, 1] * cy + M[1, 2] - cy, np.hypot(M[0, 0], M[1, 0]) - 1, 0])
            dt = (q[0] - p[0]) / fps
            m = np.linalg.norm(fl, axis=2)
            mag.append(float(m.mean()) / W / dt)
            pans.append(cam[0] / W / dt); tilts.append(cam[1] / W / dt); zooms.append(cam[2] / dt)
            Y, X = np.mgrid[0:size[1], 0:size[0]]
            u = fl - np.dstack([cam[0] + cam[2] * (X - size[0] / 2), cam[1] + cam[2] * (Y - size[1] / 2)])
            sal = cv2.GaussianBlur(np.linalg.norm(u, axis=2), (0, 0), 7)
            con = cv2.GaussianBlur(cv2.absdiff(q[2][..., 1], np.full_like(q[2][..., 1], int(np.median(q[2][..., 1])))).astype(np.float32) * (q[2][..., 2] / 255), (0, 0), 9)
            sal = sal / (sal.max() + 0.4) + 0.9 * con / (con.max() + 1)
            sal *= np.exp(-(((X / size[0] - 0.5) / 0.42) ** 2) - ((Y / size[1] - 0.56) / 0.4) ** 2)
            sal = np.where(sal > np.percentile(sal, 93), sal, 0)
            centre.append((q[0], float((sal * X).sum() / (sal.sum() + 1e-9) / size[0]), float((sal * Y).sum() / (sal.sum() + 1e-9) / size[1])))
        mag = np.array(mag or [0.0])
        sm = np.convolve(np.pad(mag, 2, "edge"), np.ones(5) / 5, "valid")
        pan, tilt, zoom = (float(np.median(x)) if x else 0.0 for x in (pans, tilts, zooms))
        cam = "static" if max(abs(pan), abs(tilt)) < 0.03 and abs(zoom) < 0.05 else ("push in" if zoom > 0 else "pull out") if abs(zoom) > 1.2 * max(abs(pan), abs(tilt)) else ("pan right" if pan < 0 else "pan left") if abs(pan) >= abs(tilt) else ("tilt down" if tilt < 0 else "tilt up")
        hsv = np.stack([x[2] for x in fr])
        sharp, light = float(np.median([x[3] for x in fr])), float(hsv[..., 2].mean() / 255)
        warn = []
        if light < 0.1: warn.append("very dark")
        if sharp < 25: warn.append("soft or out of focus")
        if h < 720: warn.append(f"low resolution ({w}x{h})")
        sel = [c for c in centre[::4]] or [(a, 0.5, 0.5)]
        mid = fr[len(fr) // 2][0]
        sid = f"{prefix}_{si + 1}"
        cap.set(cv2.CAP_PROP_POS_FRAMES, mid)
        ok, f = cap.read()
        if ok:
            cv2.imwrite(os.path.join(thumbs, f"{sid}.jpg"), cv2.resize(f, (420, round(420 * h / w)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 86])
        sat = hsv[..., 1].astype(float) * hsv[..., 2]
        ang = hsv[..., 0] / 180 * 2 * np.pi
        sig = np.mean([x[4] for x in fr], axis=0).reshape(12, 6, 6)
        shots.append({
            "id": sid, "start": round(a / fps, 3), "end": round(b / fps, 3), "motion": round(float(mag.mean()), 4), "motionCurve": np.round(sm, 4).tolist(),
            "peak": round(fr[min(int(np.argmax(sm)) + 1, len(fr) - 1)][0] / fps, 3), "camera": cam, "pan": round(pan, 3), "zoom": round(zoom, 3), "brightness": round(light, 3),
            "saturation": round(float(hsv[..., 1].mean() / 255), 3), "sharpness": round(sharp, 1), "hue": round(float(np.degrees(np.arctan2((sat * np.sin(ang)).sum(), (sat * np.cos(ang)).sum())) % 360), 1),
            "centre": [{"t": round(t / fps, 3), "x": round(x, 3), "y": round(y, 3)} for t, x, y in sel],
            "signature": np.round(np.r_[sig.sum((1, 2)), sig.sum((0, 1)), sig.sum((0, 2))], 3).tolist(), "thumb": f"{sid}.jpg", "warnings": warn})
        say({"progress": round(0.75 + 0.25 * (si + 1) / (len(cuts) - 1), 3)})
    say({"result": {"width": w, "height": h, "fps": round(fps, 3), "duration": round(n / fps, 3), "shots": shots}})


if __name__ == "__main__":
    main(*sys.argv[1:4])
