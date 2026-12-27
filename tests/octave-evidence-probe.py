"""Local acoustic evidence for octave-related F0 alternatives, not pitch truth.
Requires NumPy and praat-parselmouth==0.4.7. Reports aggregate-only results.
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np
import parselmouth

HOP = .01


def octave_pair(a, b):
    return a > 0 and b > 0 and 1100 <= abs(1200 * math.log2(a / b)) <= 1300


def local_evidence(x, sr, t, low):
    if not np.isfinite(low) or low < 40 or low > 1100 or not np.isfinite(t) or not np.isfinite(sr) or sr < 8000:
        raise ValueError("invalid local evidence parameters")
    # At least five cycles of the lower candidate. Use the same window for
    # both hypotheses. Do not extrapolate beyond recorded data.
    span = max(.06, 5 / low)
    count = round(span * sr)
    lag = sr / low
    center = t * sr
    z = center + np.arange(count) - (count - 1) / 2
    if z[0] - lag * .55 < 0 or z[-1] + lag * .55 > len(x) - 1:
        return None
    a = np.interp(z, np.arange(int(z[0]), int(z[-1])+2), x[int(z[0]):int(z[-1])+2])
    w = np.hanning(count)
    a -= np.average(a, weights=w)
    power = np.average(a*a, weights=w)
    if not np.isfinite(power) or power < 1e-12:
        return None

    # Compare shifts symmetrically about the same frame center; optimize
    # around the supplied low candidate but not around an arbitrary pitch.
    # Interpolate only the local waveform slice to avoid allocating full
    # time arrays in the inner loop.
    left = int(z[0] - lag*.55)
    right = int(z[-1] + lag*.55) + 2
    indices = np.arange(left, right)
    clip = x[left:right]

    def corr(delta):
        u = np.interp(z - delta/2, indices, clip)
        v = np.interp(z + delta/2, indices, clip)
        u -= np.average(u, weights=w)
        v -= np.average(v, weights=w)
        den = np.sqrt(np.sum(w*u*u)*np.sum(w*v*v))
        return float(np.sum(w*u*v)/den) if den > 1e-18 else -1.

    # Finite search ±35 cents; exact shift is used for both tests.
    choices = [(corr(lag*2**(c/1200)), lag*2**(c/1200)) for c in np.linspace(-35,35,15)]
    long_corr, period = max(choices, key=lambda p:p[0])
    short_corr = corr(period/2)
    f = sr/period
    nfft = 2**math.ceil(math.log2(count*8))
    p = np.abs(np.fft.rfft(a*w, n=nfft))**2
    bins = np.fft.rfftfreq(nfft,1/sr)
    # Coherent line energy at up to ten harmonics of the lower candidate.
    # This limited-band proxy is not the published SHR algorithm.
    harmonic = np.arange(1, min(10, int(min(5000, sr*.45)/f))+1)
    if len(harmonic) < 2:
        return None
    energy = np.interp(harmonic*f, bins, p)
    odd = float(energy[::2].sum())
    even = float(energy[1::2].sum())
    total = odd+even
    if total <= 1e-24:
        return None
    return {"lower_hz":f,"window_s":span,"long_corr":long_corr,"half_corr":short_corr,
            "odd_energy_fraction":odd/total,
            "odd_even_db":10*math.log10(max(odd,1e-24)/max(even,1e-24)),
            "even_energy_fraction":even/total}


def aligned(reference_times, reference_f, t):
    i = np.searchsorted(reference_times,t)
    candidates=[j for j in (i-1,i) if 0<=j<len(reference_times)]
    j=min(candidates,key=lambda k:abs(reference_times[k]-t),default=None)
    return float(reference_f[j]) if j is not None and abs(reference_times[j]-t)<=.006 else None


def read_pitch(sound,floor):
    p=sound.to_pitch_ac(time_step=HOP,pitch_floor=floor,pitch_ceiling=1600)
    return p.xs(), p.selected_array["frequency"]


def summary(values):
    if not values:
        return None
    return {"n":len(values),"median":float(np.median(values)),"p10":float(np.quantile(values,.1)),
            "p90":float(np.quantile(values,.9))}


def aggregate(rows):
    good=[a for a in rows if a is not None]
    return {"eligible":len(rows),"measured":len(good),
            **{k:summary([a[k] for a in good]) for k in
               ["lower_hz","long_corr","half_corr","odd_energy_fraction","odd_even_db"]},
            # Descriptive bins only; no mechanism or perceptual diagnosis.
            "strong_long_with_half_gap":sum(a["long_corr"]>=.8 and a["long_corr"]-a["half_corr"]>=.10 for a in good),
            "both_high_corr":sum(a["long_corr"]>=.8 and a["half_corr"]>=.8 for a in good),
            "odd_ge_10pct":sum(a["odd_energy_fraction"]>=.1 for a in good),
            "odd_ge_1pct":sum(a["odd_energy_fraction"]>=.01 for a in good)}


def probe(paths):
    sets={k:[] for k in ["reference_floor_octave","app_vs_floor60","app_vs_floor60_agrees_floor40","app_vs_both_octave","app_lower_than_both","app_higher_than_both","common_no_octave_control"]}
    per_file=[]
    for wav, app_json in paths:
        sound=parselmouth.Sound(str(wav))
        x=sound.values[0]; sr=sound.sampling_frequency
        if sound.n_channels>1:
            sound=parselmouth.Sound(x,sampling_frequency=sr)
        t40,f40=read_pitch(sound,40)
        t60,f60=read_pitch(sound,60)
        app=json.loads(app_json.read_text())["frames"]
        count={k:0 for k in sets}
        disagreement=0; both_voiced=0; control_counter=0
        for p in app:
            t=float(p["t"]); a=float(p["f"] or 0)
            r40=aligned(t40,f40,t);r60=aligned(t60,f60,t)
            if r40 is None or r60 is None:continue
            if r40>0 and r60>0:both_voiced+=1
            keys=[]
            if octave_pair(r40,r60):
                keys.append(("reference_floor_octave",min(r40,r60)))
                disagreement+=1
            if octave_pair(a,r60):
                keys.append(("app_vs_floor60",min(a,r60)))
                if r40>0 and abs(1200*math.log2(a/r40))<=50:
                    keys.append(("app_vs_floor60_agrees_floor40",min(a,r60)))
                elif octave_pair(a,r40):
                    keys.append(("app_vs_both_octave",min(a,r60)))
                    if a<r40 and a<r60:keys.append(("app_lower_than_both",a))
                    elif a>r40 and a>r60:keys.append(("app_higher_than_both",min(r40,r60)))
            if a>80 and r40>0 and r60>0 and abs(1200*math.log2(a/r40))<=25 and abs(1200*math.log2(a/r60))<=25:
                # Pretend the lower candidate is half the agreed estimate.
                # Systematic subsample; still not a known-pitch negative.
                control_counter+=1
                if control_counter%25==0:keys.append(("common_no_octave_control",a/2))
            cache={}
            for key,low in keys:
                if low not in cache:cache[low]=local_evidence(x,sr,t,low)
                sets[key].append(cache[low]);count[key]+=1
        per_file.append({"file":wav.name,"reference_both_voiced":both_voiced,
                         "reference_floor_disagreement":disagreement,**count})
    return {"algorithm":"octave-pair-waveform-evidence-v1","praat":parselmouth.PRAAT_VERSION,
            "parselmouth":parselmouth.__version__,"files":per_file,
            "aggregate":{k:aggregate(v) for k,v in sets.items()}}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("pairs",nargs="+",type=Path)
    args=p.parse_args()
    if len(args.pairs)%2:p.error("provide local WAV app.json pairs")
    pairs=list(zip(args.pairs[::2],args.pairs[1::2]))
    if any(not w.is_file() or w.suffix.lower()!=".wav" or not a.is_file() for w,a in pairs):p.error("invalid local input")
    print(json.dumps(probe(pairs),indent=2,allow_nan=False))


if __name__=="__main__":
    main()
