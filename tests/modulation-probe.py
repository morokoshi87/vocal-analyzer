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
    for rate in np.arange(2.5, 10.51, .05):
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


def probe(t, h, duration, events, sound=None):
    if not np.isfinite(duration) or duration <= 0:
        raise ValueError("Invalid app duration")
    voiced = h > 0
    z = np.zeros(len(h))
    z[voiced] = 1200*np.log2(h[voiced]/440)
    events = [e for e in events if e["type"] == "ビブラート"]
    for e in events:
        if not np.isfinite(e["start_s"]) or not np.isfinite(e["end_s"]) or e["start_s"] < 0 or e["end_s"] <= e["start_s"]:
            raise ValueError("Invalid app candidate")
    eligible = 0
    windows = []
    for mid in np.arange(.33, duration-.33, .1):
        m = abs(t-mid) <= .325
        v = m & voiced
        if v.sum() < .85*m.sum() or v.sum() < 45:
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
        half = round(sr*.01)
        for mid, *_ in windows:
            ts = np.arange(mid-.32, mid+.32, .01)
            rms = []
            for ti in ts:
                c = round(ti*sr)
                rms.append(np.sqrt(np.mean(y[max(0,c-half):c+half]**2)))
            rms = np.asarray(rms)
            if not np.all(np.isfinite(rms)) or np.min(rms) <= 0:
                continue
            f = sinusoid_fit(ts, 20*np.log10(rms))
            if f:
                amp.append(f[2])
    return {
        "kind": "periodicity probe on estimated F0; not vibrato, trill or trillo ground truth",
        "eligible_windows": eligible,
        "periodic_windows": len(windows),
        "window_centers_in_app_vibrato_candidates": sum(w[-1] for w in windows),
        "window_centers_outside_app_vibrato_candidates": sum(not w[-1] for w in windows),
        "rate_hz": percentiles([w[2] for w in windows]),
        "full_extent_cent": percentiles([w[3] for w in windows]),
        "relative_rms_modulation_full_extent_db": percentiles(amp),
        "app_candidate_fits": fits,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app_json", type=Path)
    parser.add_argument("reference_csv", type=Path)
    parser.add_argument("--wav", type=Path, help="Local original WAV, optional relative RMS modulation")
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
    print(json.dumps(probe(t, h, data["duration"], data["techniques"], sound), ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
