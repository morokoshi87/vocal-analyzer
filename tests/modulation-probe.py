"""Local diagnostic of periodic pitch movement, not a classifier of singing intent."""
import argparse
import csv
import json
from pathlib import Path
import numpy as np


def sinusoid_fit(t, z):
    """Joint linear trend and single sinusoid; full (peak-to-peak) fitted extent."""
    if len(t) != len(z) or len(t) < 20 or not np.all(np.isfinite(t)) or not np.all(np.isfinite(z)):
        return None
    t = np.asarray(t) - np.mean(t)
    z = np.asarray(z)
    base = np.c_[np.ones(len(t)), t]
    y = z - base @ np.linalg.lstsq(base, z, rcond=None)[0]
    den = y @ y
    if den <= 1e-8:
        return None
    best = None
    for rate in np.arange(50, 211) / 20:
        x = np.c_[base, np.sin(2*np.pi*rate*t), np.cos(2*np.pi*rate*t)]
        b = np.linalg.lstsq(x, z, rcond=None)[0]
        res = z - x @ b
        r2 = 1 - (res @ res)/den
        item = (float(r2), float(rate), float(2*np.hypot(b[-2], b[-1])))
        if best is None or item[0] > best[0]:
            best = item
    return best


def percentiles(values):
    return dict(zip(("p10", "median", "p90"), map(float, np.percentile(values, [10, 50, 90])))) if len(values) else None


def read_reference(path):
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != ["time_s", "f0_hz"]:
            raise ValueError("Expected time_s,f0_hz CSV")
        rows = [(float(r["time_s"]), float(r["f0_hz"]) if r["f0_hz"].strip() else 0.) for r in reader]
    if not rows:
        raise ValueError("Empty reference")
    t, h = np.array(rows).T
    if not np.all(np.isfinite(t)) or not np.all(np.isfinite(h)) or np.any(np.diff(t) <= 0) or np.any(t < 0) or np.any(h < 0):
        raise ValueError("Invalid reference")
    return t, h


def probe(t, h, duration, events, sound=None, window_seconds=.65):
    if not np.isfinite(duration) or duration <= 0:
        raise ValueError("Invalid app duration")
    if not np.isfinite(window_seconds) or not .65 <= window_seconds <= 2.:
        raise ValueError("Window length must be 0.65–2 seconds")
    half = window_seconds / 2
    voiced = h > 0
    z = np.zeros(len(h))
    z[voiced] = 1200*np.log2(h[voiced]/440)
    events = [e for e in events if e["type"] == "ビブラート"]
    for e in events:
        if not np.isfinite(e["start_s"]) or not np.isfinite(e["end_s"]) or e["start_s"] < 0 or e["end_s"] <= e["start_s"]:
            raise ValueError("Invalid app candidate")
    eligible = 0
    windows = []
    for mid in np.arange(half+.005, duration-half-.005, .1):
        m = abs(t-mid) <= half+1e-10
        v = m & voiced
        if v.sum() < .85*m.sum() or v.sum() < round(45*window_seconds/.65):
            continue
        tt, zz = t[v], z[v]
        if np.max(np.diff(tt)) > .030001 or np.max(abs(np.diff(zz))) > 150:
            continue
        eligible += 1
        f = sinusoid_fit(tt, zz)
        # The short window cannot support accurate claims about slower oscillations.
        if f and f[0] >= .65 and f[2] >= 25 and f[1]*(tt[-1]-tt[0]) >= 3:
            inside = any(e["start_s"] <= mid <= e["end_s"] for e in events)
            windows.append((mid, *f, inside))
    fits = []
    for e in events:
        v = voiced & (t >= e["start_s"]) & (t <= e["end_s"])
        f = sinusoid_fit(t[v], z[v])
        fits.append({"app_start_s": e["start_s"], "app_end_s": e["end_s"],
                     "app_rate_hz": e.get("rate_hz"), "app_depth_cent": e.get("depth_cent"),
                     "reference_fit": dict(zip(("r2", "rate_hz", "full_extent_cent"), f)) if f else None})
    amp = []
    if sound is not None:
        sr = sound.sampling_frequency
        y = sound.values[0]
        amp_half = round(sr*.01)
        for mid, *_ in windows:
            ts = np.arange(mid-half+.005, mid+half-.005, .01)
            rms = []
            for ti in ts:
                c = round(ti*sr)
                rms.append(np.sqrt(np.mean(y[max(0,c-amp_half):c+amp_half]**2)))
            rms = np.asarray(rms)
            if not np.all(np.isfinite(rms)) or np.min(rms) <= 0:
                continue
            f = sinusoid_fit(ts, 20*np.log10(rms))
            if f:
                amp.append(f[2])
    def distribution(index, edges):
        # Descriptive bins only, not labels of technique or singing quality.
        return [{"lower_inclusive": lo, "upper_exclusive": hi,
                 "windows": sum(lo <= w[index] and (hi is None or w[index] < hi) for w in windows),
                 "centers_in_candidate": sum(w[-1] and lo <= w[index] and (hi is None or w[index] < hi) for w in windows)}
                for lo, hi in zip(edges, edges[1:])]
    return {
        "kind": "periodicity probe on estimated F0; not vibrato, trill or trillo ground truth",
        "window_seconds": window_seconds,
        "eligible_windows": eligible,
        "periodic_windows": len(windows),
        "window_centers_in_app_vibrato_candidates": sum(w[-1] for w in windows),
        "window_centers_outside_app_vibrato_candidates": sum(not w[-1] for w in windows),
        "rate_hz": percentiles([w[2] for w in windows]),
        "full_extent_cent": percentiles([w[3] for w in windows]),
        "relative_rms_modulation_full_extent_db": percentiles(amp),
        "app_candidate_fits": fits,
        "rate_distribution_hz": distribution(2, [0, 4.5, 6.5, None]),
        "full_extent_distribution_cent": distribution(3, [0, 50, 150, 250, None]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app_json", type=Path)
    parser.add_argument("reference_csv", type=Path)
    parser.add_argument("--wav", type=Path, help="Local original WAV, optional relative RMS modulation")
    parser.add_argument("--window-seconds", type=float, default=.65, help="Longer windows can measure slower oscillations; compare separately")
    args = parser.parse_args()
    data = json.loads(args.app_json.read_text())
    if "offlineAnalysis" in data:
        data = data["offlineAnalysis"]
    t, h = read_reference(args.reference_csv)
    sound = None
    if args.wav:
        if not args.wav.is_file() or args.wav.suffix.lower() != ".wav":
            parser.error("--wav must be a local WAV")
        import parselmouth
        sound = parselmouth.Sound(str(args.wav))
    print(json.dumps(probe(t, h, data["duration"], data["techniques"], sound, args.window_seconds), ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
