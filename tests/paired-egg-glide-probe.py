"""Local-only synchronization diagnostic using an authorized isolated exercise.
Known centered time-map changes are imposed on both acoustic/EGG channels.
The original voice also varies, and the transform affects timbre; direct EGG
is a selective independent period reference, NOT natural singing-quality truth.
"""
import argparse
import json
import csv
import importlib.util
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt
from scipy.interpolate import CubicSpline
from scipy.integrate import cumulative_trapezoid


def sibling(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name+".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


pair=sibling("paired-egg-warp-probe")
egg=pair.egg
DURATION=1.6


def glide_map(t,start,extent,duration,kind):
    if kind=="leading":
        a,sign=.06,1
    elif kind=="trailing":
        a,sign=1.54-duration,-1
    elif kind in ("interior_up","interior_down"):
        a,sign=.65,1 if kind=="interior_up" else -1
    else:
        raise ValueError("Unknown glide context")
    u=np.clip((t-a)/duration,0.,1.)
    progress=.5-.5*np.cos(np.pi*u)
    cents=sign*extent*(progress-.5)
    s=start+cumulative_trapezoid(2**(cents/1200),t,initial=0)
    return s,dict(kind=kind,extent=extent,start_s=a,end_s=a+duration,sign=sign)


def create(source,output,holdout=False):
    sr,pcm=wavfile.read(source)
    if pcm.ndim!=2 or pcm.shape[1]!=2 or not 16000<=sr<=96000:
        raise ValueError("Expected synchronized stereo WAV, microphone then EGG")
    x=pcm.astype(float)
    if np.issubdtype(pcm.dtype,np.integer):
        x/=max(abs(np.iinfo(pcm.dtype).min),np.iinfo(pcm.dtype).max)
    if not np.isfinite(x).all():
        raise ValueError("Nonfinite input")
    rows=egg.egg_ac_mask(egg.reference(x[:,1],sr),x[:,1],sr)
    regions=pair.select_bins(rows)
    t=np.arange(round(DURATION*sr))/sr
    filtered=sosfiltfilt(butter(8,sr*.39,fs=sr,output="sos"),x,axis=0)
    interp=CubicSpline(np.arange(len(x))/sr,filtered,axis=0,extrapolate=False)
    conditions=[]
    for region in regions:
        for extent in ((85,235,430) if holdout else (150,300)):
            for duration in ((.18,.34) if holdout else (.12,.28)):
                for kind in (("interior_up","interior_down") if holdout else ("leading","trailing","interior_up","interior_down")):
                    s,meta=glide_map(t,region["start_s"]+.1,extent,duration,kind)
                    if s[-1]>region["end_s"]-.1:
                        raise ValueError("Insufficient selected source support")
                    paired=interp(s).astype(np.float32)
                    if not np.isfinite(paired).all():
                        raise ValueError("Nonfinite transformed waveform")
                    ident=f'{region["lo"]}-{region["hi"]}-{kind}-{extent}-{duration}'
                    wavfile.write(output/(ident+"-mic.wav"),sr,paired[:,0])
                    direct=egg.reference(paired[:,1],sr)
                    core=[(tt,f) for tt,f in direct if .02<=tt<=1.57]
                    masked=[(tt,f) for tt,f in egg.egg_ac_mask(direct,paired[:,1],sr) if .02<=tt<=1.57]
                    for tag,ref in [('direct',core),('masked',masked)]:
                        with (output/(ident+"-"+tag+".csv")).open("w",newline="") as file:
                            writer=csv.writer(file,lineterminator="\n")
                            writer.writerow(["time_s","f0_hz"])
                            writer.writerows((tt,f if np.isfinite(f) else "") for tt,f in ref)
                    conditions.append(dict(id=ident,region=region,duration_s=DURATION,**meta,
                        direct=int(sum(np.isfinite(f) for _,f in core)),masked=int(sum(np.isfinite(f) for _,f in masked)),n=len(core)))
    return dict(selected_regions=regions,conditions=conditions)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source",type=Path);p.add_argument("output",type=Path);p.add_argument("--holdout",action="store_true")
    args=p.parse_args()
    if not args.source.is_file() or args.source.suffix.lower()!=".wav":
        p.error("Input must be a local isolated exercise WAV")
    if args.output.exists() and any(args.output.iterdir()):
        p.error("Output must be new or empty")
    args.output.mkdir(parents=True,exist_ok=True)
    report=create(args.source,args.output,args.holdout)
    (args.output/"manifest.json").write_text(json.dumps(report,indent=2))
    print(json.dumps({"selected":report["selected_regions"],"conditions":len(report["conditions"])}))
