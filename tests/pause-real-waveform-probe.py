#!/usr/bin/env python3
"""Research-only: artificial attenuation/gaps in licensed isolated vowel PCM.
Do not supply any songs, private recordings or unlicensed recordings.
No audio, source filenames, original pitch or individual labels are output.
"""
import argparse, json, pathlib, subprocess
import numpy as np
import parselmouth

NODE=r"""
const {analyzePCM}=require(process.argv[1]),fs=require('node:fs');
const v=JSON.parse(fs.readFileSync(0,'utf8')),src=Float32Array.from(v.pcm);
const a=analyzePCM(src,v.sr,v.gate),h=a.hopSamples/a.sampleRate;
const s=.6-v.ms/2000,e=.6+v.ms/2000;
const inside=a.frames.filter(p=>p.t>=s-1e-8&&p.t<e-1e-8);
let runs=[],cur=null;
for(const p of a.frames){
 if(!p.f){if(!cur)cur={s:p.t-h/2,e:p.t+h/2,n:1};else{cur.e=p.t+h/2;cur.n++}}
 else if(cur){runs.push(cur);cur=null}
}
if(cur)runs.push(cur);
const run=runs.filter(r=>Math.min(e,r.e)-Math.max(s,r.s)>1e-8).sort((a,b)=>b.n-a.n)[0];
console.log(JSON.stringify({n:inside.length,missing:inside.filter(p=>!p.f).length,width_ms:run?run.n*h*1000:0}));
"""
def measure(x,sr,ms,path):
    raw=subprocess.check_output(["node","-e",NODE,str(path)],input=json.dumps({"pcm":x.tolist(),"sr":sr,"ms":ms,"gate":.005}).encode())
    return json.loads(raw)
def selected(file):
    path=pathlib.Path(file).resolve()
    if not path.is_file(): raise ValueError("Supply an authorized local isolated-vowel audio file")
    sound=parselmouth.Sound(str(path));sr=round(sound.sampling_frequency);x=sound.values[0].copy()
    # Fixed grid, independent Praat eligibility of the original 1.2s waveform.
    n=round(1.2*sr)
    for i in range(0,len(x)-n+1,round(.6*sr)):
        seg=x[i:i+n];q=parselmouth.Sound(seg,sampling_frequency=sr).to_pitch_ac(time_step=.01,pitch_floor=60,pitch_ceiling=1600)
        f=q.selected_array["frequency"]
        t=q.xs();inside=(t>=.15)&(t<=1.05)
        if np.sqrt(np.mean(seg**2))>=.015 and inside.sum()>=80 and np.mean(f[inside]>0)>=.95:
            yield sr,seg
def main():
    p=argparse.ArgumentParser();p.add_argument("files",nargs="+");a=p.parse_args()
    if len(a.files)>20 or len({pathlib.Path(f).resolve() for f in a.files})!=len(a.files): p.error("Use at most 20 distinct local, licensed isolated-vowel files")
    path=pathlib.Path(__file__).with_name("reanalyze.cjs")
    rows=[];nwin=0;files=0
    for f in a.files:
        windows=list(selected(f))[:4]
        if windows: files+=1
        for sr,seg in windows:
            nwin+=1
            for ms in (20,40,80,120):
                t=np.arange(len(seg))/sr;interval=(t>=.6-ms/2000)&(t<.6+ms/2000)
                for gain in (1.,0.,.02,.1):
                    x=seg.copy();x[interval]*=gain
                    r=measure(x,sr,ms,path)
                    rows.append({"ms":ms,"gain":gain,**r})
    summary=[]
    for ms in (20,40,80,120):
        for gain in (1.,0.,.02,.1):
            rr=[r for r in rows if r["ms"]==ms and r["gain"]==gain]
            widths=[r["width_ms"] for r in rr]
            summary.append({"ms":ms,"gain":gain,"n":len(rr),"visible":sum(w>0 for w in widths),"min_ms":min(widths,default=None),"max_ms":max(widths,default=None),"avg_ms":float(np.mean(widths)) if widths else None})
    print(json.dumps({"recordings":files,"windows":nwin,"conditions":len(rows),"summary":summary},indent=2))
if __name__=="__main__":main()
