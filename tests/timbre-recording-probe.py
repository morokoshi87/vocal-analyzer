"""Local diagnostic of recording-condition effects, not a vocal-mode classifier.

Requires numpy, praat-parselmouth==0.4.7, FFmpeg (with libopus).
Only local WAV exercises; no audio or per-window contours are exported.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import tempfile

import numpy as np
import parselmouth
from parselmouth.praat import call

WINDOW = .30
HOP = .15
METRICS = ("rms_dbfs", "band_2_4_over_low_db", "band_4_8_over_low_db", "cpps_db")


def block_average(x, sr):
    """Current application's reduced-rate F0 input convention."""
    step = max(1, int(sr // 12000))
    return x[:len(x) // step * step].reshape(-1, step).mean(axis=1), sr / step


def measure(x, sr):
    if len(x) < 0.29 * sr or not np.all(np.isfinite(x)) or not np.isfinite(sr) or sr < 8000:
        raise ValueError("expected finite ~300ms PCM and sample rate >=8000")
    power = np.mean(x * x)
    if power <= 1e-14:
        return dict.fromkeys(METRICS)
    y = (x - np.mean(x)) * np.hanning(len(x))
    p = abs(np.fft.rfft(y)) ** 2
    f = np.fft.rfftfreq(len(y), 1 / sr)

    def ratio(lo, hi, refhi):
        if sr / 2 < hi:
            return None
        a = float(p[(f >= lo) & (f < hi)].sum())
        b = float(p[(f >= 100) & (f < refhi)].sum())
        if min(a, b) <= 1e-24:
            return None
        return 10 * math.log10(a / b)

    cpps = None
    if sr >= 10000:
        s = parselmouth.Sound(x, sampling_frequency=sr)
        cep = call(s, "To PowerCepstrogram", 60, .01, 5000, 50)
        cpps = float(call(cep, "Get CPPS", False, .01, .001, 60, 1600, .05,
                          "Parabolic", .001, .05, "Straight", "Robust"))
        if not math.isfinite(cpps):
            cpps = None
    return dict(zip(METRICS, (10 * math.log10(power), ratio(2000, 4000, 2000),
                              ratio(4000, 8000, 4000), cpps)))


def read(path):
    s = parselmouth.Sound(str(path))
    return s.values[0], float(s.sampling_frequency)


def variants(path, x, sr, tmp):
    # Codec and narrowband transformations are simulations, not measured phones.
    yield "gain_minus_12", x * 10 ** (-12 / 20), sr
    yield "app_block_average", *block_average(x, sr)
    opus = Path(tmp) / "encoded.ogg"
    wav = Path(tmp) / "decoded.wav"
    def ff(*args):
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *map(str, args)], check=True)
    ff("-i", path, "-af", "pan=mono|c0=c0", "-c:a", "libopus", "-b:a", "32k", opus)
    ff("-i", opus, "-ar", int(sr), "-c:a", "pcm_f32le", wav)
    yield "opus_32k", *read(wav)
    ff("-i", path, "-af", "pan=mono|c0=c0,highpass=f=200,lowpass=f=3500",
       "-c:a", "pcm_f32le", wav)
    yield "simulated_band_limit", *read(wav)


def summarize(rows):
    out = {}
    for key in METRICS:
        values = np.array([row[key] for row in rows if row[key] is not None])
        out[key] = {"n": len(values), "median": float(np.median(values)) if len(values) else None}
    return out


def probe(path, tmp):
    x, sr = read(path)
    pitch = parselmouth.Sound(x, sampling_frequency=sr).to_pitch_ac(
        time_step=.01, pitch_floor=60, pitch_ceiling=1600)
    t, f = pitch.xs(), pitch.selected_array["frequency"]
    centers = np.arange(WINDOW / 2, len(x) / sr - WINDOW / 2, HOP)
    # Select on unmodified audio once, to avoid changing sample selection by condition.
    centers = [c for c in centers if (lambda v: len(v) >= 25 and np.mean(v > 0) >= .8)(
        f[(t >= c - WINDOW / 2) & (t < c + WINDOW / 2)])]

    def rows(y, rate):
        return [measure(y[round((c - WINDOW / 2) * rate):round((c + WINDOW / 2) * rate)], rate)
                if round((c + WINDOW / 2) * rate) <= len(y) else dict.fromkeys(METRICS)
                for c in centers]
    base = rows(x, sr)
    changes = {}
    for name, y, rate in variants(path, x, sr, tmp):
        test = rows(y, rate)
        deltas = [{k: b[k] - a[k] if a[k] is not None and b[k] is not None else None
                   for k in METRICS} for a, b in zip(base, test)]
        changes[name] = {"sample_rate": rate, "signed": summarize(deltas),
                         "absolute": summarize([{k: abs(v) if v is not None else None for k, v in row.items()}
                                                for row in deltas]), "measure": summarize(test)}
    return {"file": path.name, "native_sample_rate": sr, "windows": len(centers),
            "base": summarize(base), "changes": changes}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("wav", type=Path, nargs="+")
    args = p.parse_args()
    for path in args.wav:
        if not path.is_file() or path.suffix.lower() != ".wav":
            p.error("local WAV required")
    with tempfile.TemporaryDirectory() as tmp:
        reports = [probe(path, tmp) for path in args.wav]
    print(json.dumps({"algorithm": "timbre-recording-probe-v1", "parselmouth": parselmouth.__version__,
                      "praat": parselmouth.PRAAT_VERSION, "window_s": WINDOW, "hop_s": HOP,
                      "reports": reports}, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
