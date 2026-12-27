"""Local stress test of strong harmonics using an isolated authorized
synchronized microphone/EGG exercise. The unchanged EGG is an independent
contact-period reference. Artificial acoustic filtering changes the timbre;
it is not a natural recording of overtone singing or perceived pitch truth.
"""
import argparse
import csv
import importlib.util
import json
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt


def sibling(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name+".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


pair = sibling("paired-egg-warp-probe")
egg = pair.egg


def create(source, output):
    sr, pcm = wavfile.read(source)
    if pcm.ndim != 2 or pcm.shape[1] != 2 or not 16000 <= sr <= 96000:
        raise ValueError("Expected synchronized stereo microphone then EGG")
    x = pcm.astype(float)
    if np.issubdtype(pcm.dtype, np.integer):
        x /= max(abs(np.iinfo(pcm.dtype).min), np.iinfo(pcm.dtype).max)
    if not np.isfinite(x).all():
        raise ValueError("Nonfinite input")
    rows = egg.egg_ac_mask(egg.reference(x[:, 1], sr), x[:, 1], sr)
    regions = pair.select_bins(rows)
    conditions = []
    for region in regions:
        start = round((region["start_s"]+.10)*sr)
        segment = x[start:start+round(1.6*sr)]
        if len(segment) != round(1.6*sr):
            raise ValueError("Insufficient source support")
        mic, eg = segment[:, 0], segment[:, 1]
        ref = egg.egg_ac_mask(egg.reference(eg, sr), eg, sr)
        finite = [f for t, f in ref if .1 <= t <= 1.5 and np.isfinite(f)]
        if not finite:
            continue
        f0 = float(np.median(finite))
        t = np.arange(len(mic))/sr
        # Smooth 70-ms edges. Before and after the middle window the acoustic
        # source is intact up to a single gain. EGG is never filtered by the
        # harmonic-emphasis filter.
        mix = np.clip(np.minimum((t-.46)/.07, (1.14-t)/.07), 0., 1.)
        mix = .5-.5*np.cos(np.pi*mix)
        rms = np.sqrt(np.mean(mic*mic))
        if rms < 1e-8:
            continue
        for k in (3, 5, 7):
            if (k+.42)*f0 >= min(sr*.40, 2180):
                continue
            band = sosfiltfilt(butter(4, [(k-.42)*f0,(k+.42)*f0], fs=sr,btype="bandpass",output="sos"), mic)
            br = np.sqrt(np.mean(band*band))
            if br <= 1e-8:
                continue
            for weight in (0., .85, .97):
                z = (1-weight*mix)*mic+weight*mix*band*rms/br
                gain = min(.10/rms, .9/max(1e-8,np.max(np.abs(z))))
                z = np.asarray(z*gain, np.float32)
                ident = f'{region["lo"]}-{region["hi"]}-h{k}-w{weight}'
                wavfile.write(output/(ident+".wav"), sr, z)
                with (output/(ident+".csv")).open("w",newline="") as file:
                    writer=csv.writer(file,lineterminator="\n");writer.writerow(["time_s","f0_hz"])
                    writer.writerows((tt,ff if np.isfinite(ff) else "") for tt,ff in ref if .08<=tt<=1.52)
                conditions.append(dict(id=ident, band_harmonic=k, weight=weight, physical_reference_points=len(finite)))
    return dict(conditions=conditions,regions=len(regions))


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("source",type=Path);p.add_argument("output",type=Path);a=p.parse_args()
    if not a.source.is_file() or a.source.suffix.lower()!=".wav":
        p.error("Input must be local isolated exercise WAV")
    if a.output.exists() and any(a.output.iterdir()):
        p.error("Output must be new or empty")
    a.output.mkdir(parents=True,exist_ok=True)
    report=create(a.source,a.output)
    (a.output/"manifest.json").write_text(json.dumps(report,indent=2))
    print(json.dumps({"conditions":len(report["conditions"]),"regions":report["regions"]}))
