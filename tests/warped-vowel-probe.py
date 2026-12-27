"""Generate local-only known-relative-FM diagnostics from isolated steady vowels.

Reference is an estimator consensus for the source times an imposed time-map
derivative, not an independent physiological F0 or a natural vibrato label.
Never load songs, whole archives, or publish derived audio/reference traces.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import parselmouth
from scipy.integrate import cumulative_trapezoid
from scipy.interpolate import CubicSpline
from scipy.signal import butter, sosfiltfilt
from scipy.io.wavfile import write

DURATION = 2.5
RATE_EXTENT = [(0, 0)] + [(r, e) for r in (4, 6, 8, 10) for e in (50, 150, 300)]
PHASE = .73
STEP = .005
# Reserve source support for every declared warp including filter/interpolation margins.
SUPPORT = 2.85
MAX_SPAN = 30
MAX_DIFF = 8


def source_reference(sound):
    times = np.arange(.1, sound.duration-.1, STEP)
    rows = []
    for floor in (60, 40):
        p = sound.to_pitch_ac(time_step=STEP, pitch_floor=floor, pitch_ceiling=1600)
        # Only explicitly supported adjacent estimates; no bridge across unvoiced or jumps.
        t, f = p.xs(), p.selected_array["frequency"]
        j = np.searchsorted(t, times)
        valid = (j > 0) & (j < len(t))
        j = np.clip(j, 1, len(t)-1)
        a, b = f[j-1], f[j]
        with np.errstate(divide="ignore", invalid="ignore"):
            ca, cb = 1200*np.log2(a), 1200*np.log2(b)
            valid &= (a > 0) & (b > 0) & (np.abs(ca-cb) <= 30) & (t[j]-t[j-1] <= STEP*1.01)
            v = ca + (cb-ca)*(times-t[j-1])/(t[j]-t[j-1])
        rows.append(np.where(valid, v, np.nan))
    return times, np.asarray(rows)


def select_region(times, rows, duration=DURATION):
    """First qualifying interval on fixed 5 ms grid, no app output involved."""
    consensus = np.mean(rows, axis=0)
    support = duration + (.20 if duration == .7 else SUPPORT-DURATION)
    n = round(support/STEP)+1
    for i in range(len(times)-n+1):
        c, r = consensus[i:i+n], rows[:, i:i+n]
        if not np.isfinite(r).all():
            continue
        if np.ptp(c) > MAX_SPAN or np.max(np.abs(r[0]-r[1])) > MAX_DIFF:
            continue
        return times[i:i+n], r, dict(start_s=float(times[i]), end_s=float(times[i+n-1]),
            span_cent=float(np.ptp(c)), max_reference_diff_cent=float(np.max(np.abs(r[0]-r[1]))),
            median_hz=float(2**(np.median(c)/1200)))
    return None


def time_map(t, start, rate, extent, phase=PHASE):
    cents = extent/2*np.sin(2*np.pi*rate*t+phase)
    ratio = 2**(cents/1200)
    s = start+cumulative_trapezoid(ratio, t, initial=0)
    return s, ratio


def render(sound, selected, rate, extent, phase=PHASE, duration=DURATION):
    times, refs, info = selected
    sr = int(round(sound.sampling_frequency))
    t = np.arange(round(sr*duration))/sr
    # Praat sample centers are x1 + i*dx; preserve that physical origin.
    s, ratio = time_map(t, times[0]+(.045 if duration == .7 else .1), rate, extent, phase)
    if s[0]<times[0] or s[-1]>times[-1]-(.045 if duration == .7 else .1):
        raise ValueError("Insufficient selected source support")
    # Time compression can alias high frequencies. Fixed zero-phase filter
    # below output Nyquist even at maximum declared instantaneous ratio.
    cutoff = sr*.39
    filtered = sosfiltfilt(butter(8, cutoff, fs=sr, output="sos"), sound.values[0])
    interp = CubicSpline(sound.xs(), filtered, extrapolate=False)
    x = interp(s)
    # Use exact same file scaling for all conditions (no per-variant normalization).
    scale = max(1., float(np.max(np.abs(filtered)))*1.03)
    x = (x/scale).astype(np.float32)
    if not np.isfinite(x).all():
        raise ValueError("Nonfinite transformed waveform")
    # Compact local reference grid including endpoint. Interpolate log-frequency
    # independently for each original reference, then impose the known derivative.
    ix = np.unique(np.r_[np.arange(0,len(t),max(1,round(sr*.001))),len(t)-1])
    c = np.array([np.interp(s[ix], times, row) for row in refs])
    return sr, x, dict(time_s=t[ix].tolist(), source_ref_cent=c.tolist(),
        imposed_cent=(1200*np.log2(ratio[ix])).tolist(), source_time_s=s[ix].tolist(),
        rate_hz=rate, extent_cent=extent, phase=phase, region=info, duration_s=duration)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("output", type=Path)
    p.add_argument("wav", nargs="+", type=Path)
    g = p.add_mutually_exclusive_group()
    g.add_argument("--short", action="store_true", help="Secondary protocol: 1.6 s, fixed .35 s support margin")
    g.add_argument("--brief", action="store_true", help="Tertiary protocol: .7 s for brief clips, only 8/10 Hz")
    args = p.parse_args()
    if args.output.exists() and any(args.output.iterdir()):
        p.error("Output must be a new or empty folder")
    args.output.mkdir(parents=True, exist_ok=True)
    report = []
    duration = .7 if args.brief else 1.6 if args.short else DURATION
    conditions = [(r,e) for r,e in RATE_EXTENT if r == 0 or r >= 8] if args.brief else RATE_EXTENT
    for i, path in enumerate(args.wav):
        if not path.is_file() or path.suffix.lower() != ".wav":
            p.error("Input must be local isolated-vowel WAV")
        sound = parselmouth.Sound(str(path))
        if not 16000 <= sound.sampling_frequency <= 96000:
            p.error("Unsupported sample rate")
        if sound.n_channels > 1:
            sound = parselmouth.Sound(sound.values[0], sampling_frequency=sound.sampling_frequency,
                                      start_time=sound.xmin)
        t, refs = source_reference(sound)
        selection = select_region(t, refs, duration)
        row = {"input_index":i, "name":path.name, "duration_s":sound.duration,
               "selection":selection[2] if selection else None, "conditions":[]}
        if selection:
            for rate, extent in conditions:
                sr, x, q = render(sound, selection, rate, extent, duration=duration)
                stem = f"{i:03d}-{rate}-{extent}"
                write(args.output/(stem+".wav"), sr, x)
                (args.output/(stem+".json")).write_text(json.dumps(q, separators=(",",":")))
                row["conditions"].append(stem)
        report.append(row)
        print(path.name, row["selection"], flush=True)
    (args.output/"manifest.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
