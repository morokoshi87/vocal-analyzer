"""Compare copies of the same lawful isolated vowel exercise waveform.
Use independently selected Praat-supported original windows. Source and
derived waveforms, per-record identities/time series, and target values are
not published; the JS runner prints aggregate diagnostics only.
"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from scipy import signal
import parselmouth

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("files",nargs="+",type=Path,help="Local authorized isolated sustained vowels, never songs")
args=p.parse_args()
with tempfile.TemporaryDirectory() as directory:
    root=Path(directory)
    rows=[]
    index=0
    rng=np.random.default_rng(782)
    for filename in args.files:
        sound=parselmouth.Sound(str(filename))
        sr=int(sound.sampling_frequency)
        x=np.asarray(sound.values[0],dtype=np.float64)
        pitch=sound.to_pitch_ac(time_step=.01,pitch_floor=60,pitch_ceiling=1600)
        times=pitch.xs()
        values=pitch.selected_array["frequency"]
        picked=0
        for start in np.arange(0,max(0,len(x)/sr-1.2+1e-8),.6):
            y=x[round(start*sr):round(start*sr)+round(1.2*sr)]
            central=y[round(.15*sr):round(1.05*sr)]
            pv=values[(times>=start+.15)&(times<start+1.05)]
            rms=np.sqrt(np.mean(central**2))
            if len(pv)<80 or np.mean(pv>0)<.95 or rms<.015:
                continue
            # Target is an independent estimator's median for that source
            # window, not a documented intended pitch or physical truth.
            target=float(np.median(pv[pv>0]))
            noise=rng.normal(size=len(y))
            noise*=rms/(10**(25/20)*np.sqrt(np.mean(noise**2)))
            variants={"original":y,"gain_015":y*.15,"gain_002":y*.02,
                      "highpass_200":signal.sosfiltfilt(signal.butter(2,200,fs=sr,btype="highpass",output="sos"),y),
                      "noise_25db":y+noise}
            for variant,v in variants.items():
                output=root/f"{index}-{variant}.pcm"
                np.asarray(v,dtype="<f4").tofile(output)
                rows.append(dict(index=index,variant=variant,file=str(output),sr=sr,target_hz=target))
            index+=1
            picked+=1
            if picked==4:
                break
    if index==0:
        raise ValueError("No independently supported source window")
    manifest=root/"local.json"
    manifest.write_text(json.dumps(rows))
    print(f"{len(args.files)} local source files, {index} fixed isolated windows; independent pitch estimate used for retrospective reference",flush=True)
    subprocess.run(["node",str(Path(__file__).with_suffix(".cjs")),str(manifest)],check=True)
