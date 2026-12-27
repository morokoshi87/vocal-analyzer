"""Conservative independent-channel cycle-period diagnostic.

Input is an authorized local *electroglottogram* WAV, not microphone
audio. Use synchronous microphone data only for later comparisons.
Positive and negative dEGG peaks are separate observations. We report
only times when the two cycle-period series agree and optional published
RAPT voicing supports them. Missing rows are unknown, not unvoiced.
This is a selective physical reference, not an expert annotation or
a diagnosis, and it can fail on irregular/ambiguous contact waveforms.
"""
import argparse
import csv
import json
from pathlib import Path
import sys
import numpy as np
from scipy import signal, ndimage
from scipy.io import wavfile


def peak_series(d, sr, sign):
    floor = max(float(np.sqrt(np.mean(d * d))) * .04, 1e-12)
    rms = np.sqrt(np.maximum(0., ndimage.uniform_filter1d(d * d, max(3, round(sr * .05)))))
    z = sign * d / np.maximum(rms, floor)
    peaks, _ = signal.find_peaks(z, height=.85, prominence=.8, distance=max(1, round(sr / 650)))
    p = peaks.astype(float)
    for i, at in enumerate(peaks):
        if 0 < at < len(z) - 1:
            a, b, c = z[at-1:at+2]
            den = a - 2*b + c
            if den < -1e-12:
                p[i] += np.clip(.5*(a-c)/den, -.5, .5)
    return p / sr


def period_series(p):
    dt = np.diff(p)
    f = 1 / np.maximum(dt, 1e-12)
    mid = (p[:-1] + p[1:]) / 2
    ok = (f >= 45) & (f <= 600)
    return mid, f, ok


def at_time(series, t):
    mid, f, ok = series
    i = np.searchsorted(mid, t)
    if not 0 < i < len(mid) or not ok[i-1] or not ok[i]:
        return np.nan
    if mid[i]-mid[i-1] > .024 or abs(1200*np.log2(f[i]/f[i-1])) > 250:
        return np.nan
    frac = (t-mid[i-1])/(mid[i]-mid[i-1])
    return float(np.exp(np.log(f[i-1]) + frac*(np.log(f[i])-np.log(f[i-1]))))


def reference(x, sr, rapt=None, hop=.01):
    x = np.asarray(x, float)
    if x.ndim != 1 or len(x) < sr*.1 or sr < 8000 or not np.isfinite(x).all():
        raise ValueError('Expected a finite, mono EGG signal')
    # Remove slow electrode drift and high-frequency noise, no audio-derived
    # choices. Zero-phase filters preserve physical EGG sample time.
    sos = signal.butter(3, [20, min(2200, sr*.40)], btype='bandpass', fs=sr, output='sos')
    y = signal.sosfiltfilt(sos, x)
    d = np.gradient(y)
    pos = period_series(peak_series(d, sr, 1))
    neg = period_series(peak_series(d, sr, -1))
    rows = []
    for t in np.arange(0., len(x)/sr, hop):
        a, b = at_time(pos, t), at_time(neg, t)
        f = np.nan
        if np.isfinite(a) and np.isfinite(b) and abs(1200*np.log2(a/b)) <= 25:
            f = float(np.sqrt(a*b))
        if rapt is not None and np.isfinite(f):
            # Published RAPT is 32ms-window/10ms-hop. Its time origin is not
            # explicitly given, so use it ONLY as a broad stable-voicing mask
            # over several possible offsets. Never use it as exact F0 truth.
            i = int(round(t/.01))
            query = rapt[max(0, i-4):i+2]
            if len(query) < 6 or any(row[0] <= 0 or row[1] < .5 for row in query):
                f = np.nan
            elif abs(1200*np.log2(f / np.median([row[0] for row in query]))) > 250:
                f = np.nan
        rows.append((float(t), f))
    return rows



def apply_ac_mask(rows, estimates):
    """Broad independent-channel support only; never replace direct dEGG frequency."""
    result = []
    for t, hz in rows:
        ok = np.isfinite(hz) and hz > 0
        for m in estimates:
            i = np.searchsorted(m[:, 0], t)
            if not 0 < i < len(m):
                ok = False
                continue
            a, b = m[i-1], m[i]
            if min(a[1], b[1]) <= 0 or not np.isfinite([a[1], b[1]]).all() or abs(1200*np.log2(a[1]/b[1])) > 250 or b[0]-a[0] > .011:
                ok = False
                continue
            v = np.exp(np.interp(t, [a[0], b[0]], np.log([a[1], b[1]])))
            if ok and abs(1200*np.log2(v/hz)) > 100:
                ok = False
        result.append((t, hz if ok else np.nan))
    return result


def egg_ac_mask(rows, x, sr):
    # This is autocorrelation of the EGG channel itself, not a microphone
    # reference or a physiological annotation. Broader than dEGG agreement.
    import parselmouth
    y = np.asarray(x, float)
    if np.issubdtype(np.asarray(x).dtype, np.integer):
        y /= max(abs(np.iinfo(np.asarray(x).dtype).min), np.iinfo(np.asarray(x).dtype).max)
    sound = parselmouth.Sound(y, sampling_frequency=sr)
    estimates = []
    for floor in (60, 40):
        pitch = sound.to_pitch_ac(time_step=.01, pitch_floor=floor, pitch_ceiling=1600)
        estimates.append(np.column_stack((pitch.xs(), pitch.selected_array["frequency"])))
    return apply_ac_mask(rows, estimates)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('egg_wav', type=Path)
    p.add_argument('--rapt-json', type=Path)
    p.add_argument('--egg-ac-mask', action='store_true', help='Require broad two-floor autocorrelation support from the EGG channel itself')
    args = p.parse_args()
    if not args.egg_wav.is_file() or args.egg_wav.suffix.lower() != '.wav':
        p.error('Supply a local EGG WAV')
    sr, x = wavfile.read(args.egg_wav)
    data = None if args.rapt_json is None else json.loads(args.rapt_json.read_text())
    rows = reference(x, sr, data)
    if args.egg_ac_mask:
        rows = egg_ac_mask(rows, x, sr)
    w = csv.writer(sys.stdout, lineterminator='\n')
    w.writerow(['time_s', 'f0_hz'])
    for t, f in rows:
        w.writerow([t, f if np.isfinite(f) else ''])
    print(f'Selective dEGG period reference: {sum(np.isfinite(f) for _, f in rows)}/{len(rows)} supported; not perceptual truth', file=sys.stderr)


if __name__ == '__main__':
    main()
