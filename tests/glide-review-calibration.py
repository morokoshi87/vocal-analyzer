"""Private fixed-window glide calibration; isolated non-musical controls only.

Four public-domain VQS isolated vowels receive a known monotone time-map.
These are artificial acoustic controls, NOT natural vocal glides. Four HFA
non-lexical recordings (one performer, CC BY-NC 4.0) are boundary controls.
Never publish individual recordings, waveforms, contours, or case IDs.
Downloads and any external reviewer contact are outside this tool.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt
from scipy.integrate import cumulative_trapezoid

VQS = (
    "1eca2f07ea319d97a43efb17f7f48cbb76acd65552425dafd638ac455e2b2f6f",
    "5b4d61bbb6b2829307dc58e24bafb00da02d300e9b7492b507bf536d48b872af",
    "4fc66e17c7538b0cb3564bfece2fc0c34d965a590f0b83ff3c3447d6ac2f62ef",
    "ab7bbb97af583b4d7af6d98a33c005f8200ea7281ae8de06c378433b8d5dbc65",
)
HFA = (
    ("modal-soft.wav","a5b71c3cf151eeac93209a7dccba301b438968b5cc6c95db87ea867569580114",
     "一定の高さを意図した弱い持続母音", "middle"),
    ("modal-onset.wav","41fa61bd9dae2f4b1c54a4df5a9e4420d07926d83fcaf8fe5570c7d99704497d",
     "穏やかな声の立ち上がりを意図した単独の発声", "onset"),
    ("loft-transition.wav","3593dfbc6287dd01d4145bb42d3bf630e962ae675392cca7b46788dfe527ca42",
     "通常の声から裏声系への滑らかな声区の移行。一定の音高移動は指定されていない", "middle"),
    ("hmm.wav","0abfe79bd05639c45b4d5af389c3940c97a64ecf67d8ad79636d7e13f81d2e31",
     "会話に近い非言語の短い鼻音。歌唱の音程移動は指定されていない", "whole"),
)
def checked(file, sha):
    if hashlib.sha256(file.read_bytes()).hexdigest()!=sha:
        raise ValueError("Unexpected fixed source")

def transform(source, output, extent, move):
    sr, raw=wavfile.read(source)
    if sr!=16000 or raw.ndim!=2 or raw.shape[1]!=2 or raw.dtype!=np.float32:
        raise ValueError("Unexpected VQS PCM")
    x=raw[:,0].astype(float)
    t=np.arange(round(1.6*sr))/sr
    u=np.clip((t-.65)/move,0,1)
    cents=extent*((.5-.5*np.cos(np.pi*u))-.5)
    warp=cumulative_trapezoid(2**(cents/1200),t,initial=0)
    start=(len(x)/sr-warp[-1])/2
    if start<.2 or start+warp[-1]>len(x)/sr-.2:
        raise ValueError("Not enough source for fixed centered transform")
    low=sosfiltfilt(butter(8,sr*.39,fs=sr,output="sos"),x)
    y=np.interp(start+warp,np.arange(len(x))/sr,low)
    if np.max(abs(y))>=1 or not np.isfinite(y).all():
        raise ValueError("Invalid transformed signal")
    wavfile.write(output,sr,np.rint(y*32767).astype(np.int16))
    return dict(source_start_s=float(start),source_end_s=float(start+warp[-1]),injected_extent_cent=extent,
                injected_start_s=.65,injected_duration_s=move)

def generate(root,quick=False):
    records=[];provenance=[]
    def row(cid,group,origin,file,start,end,lo,hi,context,focus,notes=None):
        records.append(dict(case_id=cid,singer_group=group,source_group=origin,split="development",task="glide",
                            stratum="boundary",focus_key=focus,context=context,target_note=None,intent=None,
                            file=file,start_s=start,end_s=end,gain=1,compare_original=False,
                            **(dict(surface="quickGlide",reference_notes=notes) if quick else dict(glide_start_s=lo,glide_end_s=hi))))
    # Preflight all inputs before writing transforms.
    for i,sha in enumerate(VQS,1):checked(root/"vqs"/f"c1_a_normal_S{i}.wav",sha)
    for file,sha,_,_ in HFA:checked(root/file,sha)
    (root/"derived").mkdir(mode=0o700,exist_ok=False)
    for i,sha in enumerate(VQS,1):
        relative=f"vqs/c1_a_normal_S{i}.wav";out=f"derived/warp-{i}.wav"
        extent=(150 if i<=2 else 300)*(1 if i%2 else -1);move=.12 if i<=2 else .28
        params=transform(root/relative,root/out,extent,move)
        notes=["B3","C#4"] if i<=2 else ["A#3","D4"]
        if i%2==0:notes.reverse()
        row(f"g{i:02}",f"vqs-{i}",f"vqs-origin-{i}",out,0,1.6,.65-.2,.65+move+.2,
            "元の単母音に人工的な時間変換を加えた音の移動。人が自然に歌った移動とは異なる測定対照。指定区間の音程変化だけを考える。",
            "glide:width" if i%2 else "glide:time",notes)
        provenance.append(dict(case=f"g{i:02}",source=relative,source_sha256=sha,derived=out,**params))
    for i,(file,sha,label,mode) in enumerate(HFA,5):
        sr,x=wavfile.read(root/file)
        duration=len(x)/sr
        length=min(12,duration) if quick else min(4,duration);start=0 if quick or mode in ("onset","whole") else round((duration-length)/2,3)
        # Fixed by container duration and declared type; not F0 or candidate.
        if length<.5:raise ValueError("Source too short")
        row(f"g{i:02}","hfa-dev-1",f"hfa-glide-origin-{i}",file,start,start+length,.1,length-.1,
            "元の課題は"+label+("。録音全体を聞き、音の高さの変化を観察する。" if quick else "。指定範囲の観測だけを考え、歌唱技法の良否は判断しない。"),
            "glide:time" if i%2 else "glide:width")
        provenance.append(dict(case=f"g{i:02}",source=file,source_sha256=sha,selection="whole" if quick else mode))
    if quick:
        # Same original source group as each artificial warp, not independent singers.
        for i,sha in enumerate(VQS,1):
            file=f"vqs/c1_a_normal_S{i}.wav";sr,x=wavfile.read(root/file);duration=len(x)/sr;length=min(12,duration)
            row(f"g{i+8:02}",f"vqs-{i}",f"vqs-origin-{i}",file,0,length,0,length,
                "元の指定課題はC4の通常声質の単母音持続。音程移動を意図しない対照。", "glide:width")
            provenance.append(dict(case=f"g{i+8:02}",source=file,source_sha256=sha,selection="whole"))
        records.extend([dict(case_id="g13",repeat_of="g01"),dict(case_id="g14",repeat_of="g07")])
    else:
        records.extend([dict(case_id="g09",repeat_of="g01"),dict(case_id="g10",repeat_of="g07")])
    return dict(schema="practice-feedback-material-spec-v1",records=records),provenance

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("source",type=Path);p.add_argument("spec",type=Path);p.add_argument("provenance",type=Path);p.add_argument("--quick",action="store_true");a=p.parse_args()
    repo=Path(__file__).resolve().parent.parent
    if any(q.resolve()==repo or repo in q.resolve().parents for q in (a.source,a.spec,a.provenance)):
        raise ValueError("Use private paths outside repository")
    if a.spec.exists() or a.provenance.exists():raise ValueError("Output already exists")
    os.umask(0o077)
    spec,provenance=generate(a.source.resolve(),a.quick)
    with a.spec.open("x") as f:json.dump(spec,f,ensure_ascii=False,indent=2)
    with a.provenance.open("x") as f:json.dump(provenance,f,indent=2)
