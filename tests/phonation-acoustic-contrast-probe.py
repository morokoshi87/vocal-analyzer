"""Aggregate local acoustic descriptor contrasts, not a phonation classifier.
VQS data: Brandner et al. 2023, DOI:10.1109/ACCESS.2023.3260187; PHAIDRA
o:126552/o:127326 (Public Domain Mark). Audio must be selected locally.
H1-H2 is uncorrected microphone spectrum, NOT glottal open quotient.
"""
import argparse
import csv
import importlib.util
import json
from pathlib import Path
import numpy as np
import parselmouth


def sibling(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m


timbre=sibling("timbre-recording-probe")
FIELDS=("cpps_db","band_2_4_over_low_db","band_4_8_over_low_db","rms_dbfs","h1_h2_raw_db")
DIRECTION={"cpps_db":1,"band_2_4_over_low_db":1,"h1_h2_raw_db":-1}


def raw_h1_h2(x,sr,f0):
    if not np.isfinite(f0) or not 60<=f0<=1000 or len(x)<.045*sr or not np.isfinite(x).all():
        return None
    w=np.hanning(len(x));u=x-x.mean();y=u*w
    norm=float(w.sum()*np.dot(w,u*u))
    if norm<=1e-14:return None
    t=np.arange(len(y))/sr
    def power(f):
        return abs(np.dot(y,np.exp(-2j*np.pi*f*t)))**2
    def peak(h):
        f=h*f0
        p=max(power(f*(1+d)) for d in (-.03,-.02,-.01,0,.01,.02,.03))
        if 2*p/norm<.0001 or p<1.5*max(power(f-.25*f0),power(f+.25*f0)):
            return None
        return p
    a,b=peak(1),peak(2)
    return float(10*np.log10(a/b)) if a is not None and b is not None else None


def median(values):
    a=[v for v in values if v is not None and np.isfinite(v)]
    return float(np.median(a)) if a else None


def measure_file(path):
    x,sr=timbre.read(path);duration=len(x)/sr
    s=parselmouth.Sound(x,sampling_frequency=sr)
    a=s.to_pitch_ac(time_step=.01,pitch_floor=40,pitch_ceiling=1600)
    b=s.to_pitch_ac(time_step=.01,pitch_floor=60,pitch_ceiling=1600)
    t40,f40=a.xs(),a.selected_array["frequency"];t60,f60=b.xs(),b.selected_array["frequency"]
    def common(t,width):
        u=f40[(t40>=t-width/2)&(t40<t+width/2)];v=f60[(t60>=t-width/2)&(t60<t+width/2)]
        if not len(u) or not len(v) or np.mean(u>0)<.8 or np.mean(v>0)<.8:return None
        f,g=np.median(u[u>0]),np.median(v[v>0])
        return np.sqrt(f*g) if abs(1200*np.log2(f/g))<=25 else None
    # Fixed center half, no selection based on desired phonation label.
    centers=np.arange(max(.15,duration*.25),min(duration-.15,duration*.75)+1e-9,.15)
    base=[];harmonics=[];pitch=[]
    for t in centers:
        f=common(t,.3)
        if f is None:continue
        y=x[round((t-.15)*sr):round((t+.15)*sr)]
        if len(y)<.29*sr:continue
        base.append(timbre.measure(y,sr));pitch.append(float(f))
    for t in np.arange(max(.03,duration*.25),min(duration-.03,duration*.75)+1e-9,.06):
        f=common(t,.06)
        if f is None:continue
        q=f40[(t40>=t-.03)&(t40<t+.03)]
        q=q[q>0]
        if len(q)<4 or 1200*np.log2(q.max()/q.min())>50:continue
        y=x[round((t-.03)*sr):round((t+.03)*sr)]
        v=raw_h1_h2(y,sr,f)
        if v is not None:harmonics.append(v)
    return {"duration_s":duration,"f0_hz":median(pitch),"windows":len(base),"h1_h2_windows":len(harmonics),
            **{k:median([v[k] for v in base]) for k in FIELDS if k!="h1_h2_raw_db"},"h1_h2_raw_db":median(harmonics)}


def vqs(folder):
    with (folder/"ratings.txt").open(newline="") as f:labels=list(csv.DictReader(f))
    groups={};duration=0;count=0
    for r in labels:
        p=folder/r["filenames"]
        if not p.is_file():continue
        if p.parent!=folder or p.suffix.lower()!=".wav":raise ValueError("Unexpected path")
        a=measure_file(p);duration+=a["duration_s"];count+=1
        key=(r["req_pitches"],r["req_vowel"],r["singer"])
        groups.setdefault(key,{})[r["req_vq"]]=(float(r["median_vowel_quality"]),a)
    results={}
    for pitch in sorted(set(k[0] for k in groups)):
        rows=[g for k,g in groups.items() if k[0]==pitch and set(g)=={"breathy","normal","pressed"}]
        out={"matched_triplets":len(rows),"perceptual_strict_order":sum(g["breathy"][0]<g["normal"][0]<g["pressed"][0] for g in rows)}
        out["by_requested_mode"]={}
        for mode in ("breathy","normal","pressed"):
            group=[g[mode] for g in rows]
            out["by_requested_mode"][mode]={"clips":len(group),"rating_median":median([r[0] for r in group]),
                **{k:{"clips":sum(r[1][k] is not None for r in group),"median":median([r[1][k] for r in group])} for k in DIRECTION}}

        for k,d in DIRECTION.items():
            sums={"complete":0,"strict_target_order":0,"requested_pair_comparable":0,"requested_pair_agree":0,"perceived_pair_comparable":0,"perceived_pair_agree":0}
            for g in rows:
                mg=[g[m] for m in ("breathy","normal","pressed")]
                if all(r[1][k] is not None for r in mg):
                    sums["complete"]+=1
                    sums["strict_target_order"]+=int(d*mg[0][1][k]<d*mg[1][1][k]<d*mg[2][1][k])
                for i,j in [(0,1),(0,2),(1,2)]:
                    ra,ma=mg[i];rb,mb=mg[j]
                    if ma[k] is None or mb[k] is None:continue
                    q=d*(mb[k]-ma[k])
                    sums["requested_pair_comparable"]+=1;sums["requested_pair_agree"]+=int(q>0)
                    if rb!=ra:
                        sums["perceived_pair_comparable"]+=1;sums["perceived_pair_agree"]+=int(q*(rb-ra)>0)
            out[k]=sums
        results[pitch]=out
    return {"recordings":count,"duration_s":duration,"by_pitch":results}


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("folder",type=Path);p.add_argument("--vqs",action="store_true");a=p.parse_args()
    if a.vqs:print(json.dumps(vqs(a.folder),indent=2,allow_nan=False))
    else:print(json.dumps([{"file":f.name,**measure_file(f)} for f in sorted(a.folder.glob("*.wav"))],indent=2,allow_nan=False))
