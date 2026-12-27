"""Local-only recording-level envelope research (not a loudness/quality score).

Input: isolated, permitted local WAVs. No audio output, no automatic segment or
technique identification. A synthetic gain curve tests the change in recording
level of the SAME waveform; amplitude-law compression is only a counterexample
to device invariance, not a model of real phones. Report aggregate differences.
"""
import numpy as np
from scipy.io import wavfile
import argparse
from pathlib import Path

def envelope(x,sr,start,end,win=.05,hop=.02):
    x=np.asarray(x,dtype=float)
    if x.ndim!=1 or not np.all(np.isfinite(x)) or not (0<=start<end<=len(x)/sr+1e-10):
        raise ValueError('invalid sample interval')
    if not 8000<=sr<=192000 or not (0<hop<=win<=.2):raise ValueError("invalid window/sample rate")
    w,h=round(win*sr),round(hop*sr)
    a=int(np.ceil(start*sr));b=int(np.floor(end*sr))
    if b-a<w:raise ValueError('interval shorter than window')
    centers=[];levels=[];clip=[]
    for i in range(a,b-w+1,h):
        v=x[i:i+w];rms=np.sqrt(np.mean((v-v.mean())**2))
        centers.append((i+w/2)/sr);levels.append(20*np.log10(max(1e-12,rms)));clip.append(np.mean(np.abs(v)>=.999))
    return np.array(centers),np.array(levels),np.array(clip)

def summary(x,sr,start,end):
    t,db,c=envelope(x,sr,start,end)
    u=(t-start)/(end-start);early=db[u<=.2];late=db[u>=.8];middle=db[(u>=.4)&(u<=.6)]
    if min(len(early),len(middle),len(late))<3:return None
    v=[float(np.median(q)) for q in [early,middle,late]]
    return dict(early=v[0],middle=v[1],late=v[2],rise=v[1]-v[0],fall=v[2]-v[1],robust_span=float(np.quantile(db,.95)-np.quantile(db,.05)),clipped_fraction=float(np.mean(c)),windows=len(t))

def convert(x):
    if np.issubdtype(x.dtype,np.integer):return x.astype(float)/(2**(x.dtype.itemsize*8-1))
    return x.astype(float)
if __name__=='__main__':
    import json
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("wav",type=Path,nargs="*");args=parser.parse_args()
    if any(not p.is_file() or p.suffix.lower()!=".wav" for p in args.wav):parser.error("supply local WAVs")
    # Direct mathematical single-note amplitude test. Not a musical phrase.
    sr=48000;t=np.arange(sr*4)/sr
    ampdb=-32+16*(1-np.abs(t-2)/2); y=np.sin(2*np.pi*220*t)*10**(ampdb/20)
    q=summary(y,sr,0,4); q2=summary(y*.25,sr,0,4)
    assert abs(q['rise']-11.2)<.2 and abs(q['fall']+11.2)<.2
    assert all(abs(q2[k]-q[k])<1e-9 for k in ['rise','fall','robust_span'])
    assert summary(np.zeros(sr*2),sr,0,2)['robust_span']==0
    assert summary(np.clip(y*100,-1,1),sr,0,4)['clipped_fraction']>0
    print('synthetic stable gain',q,{k:q2[k]-q[k] for k in ['rise','fall','robust_span']})
    rows=[]
    for path in args.wav:
        sr,x=wavfile.read(path);x=convert(x);x=x[:,0] if x.ndim==2 else x
        if not np.all(np.isfinite(x)):raise ValueError('nonfinite samples')
        for a in np.arange(.3,len(x)/sr-2.05,1.0):
            b=a+2;v=x[round(a*sr):round(b*sr)]
            # Restrict to reasonably audible selected windows; no technique labels.
            if len(v)<sr*1.99 or np.sqrt(np.mean(v*v))<.006:continue
            t=np.arange(len(v))/sr; shaped_db=-12+12*(1-np.abs(t-1)/1)
            g=10**(shaped_db/20);z=v*g
            ts,base,_=envelope(v,sr,0,len(v)/sr);_,after,_=envelope(z,sr,0,len(v)/sr)
            keep=(base>-55)
            if keep.sum()<40:continue
            # The expected effective level shift is the known dB gain at window center.
            exp=-12+12*(1-np.abs(ts-1)/1)
            mae=np.mean(np.abs(after[keep]-base[keep]-exp[keep]))
            q1=summary(z,sr,0,len(z)/sr);q0=summary(z*.25,sr,0,len(z)/sr)
            # Simple amplitude-law compression; not a model of a specific smartphone.
            compressed=np.sign(z)*np.abs(z)**.65*.4
            qc=summary(compressed,sr,0,len(z)/sr)
            rows.append((mae,abs(q1['rise']-q0['rise']),abs(q1['fall']-qc['fall']),abs(q1['rise']-qc['rise']),abs(q1['robust_span']-qc['robust_span'])))
    if rows:
        a=np.array(rows)
        print(json.dumps(dict(windows=len(a),columns=['known_gain_window_mae','flat_gain_rise_diff','compressor_fall_diff','compressor_rise_diff','compressor_robust_span_diff'],mean=a.mean(axis=0).tolist(),max=a.max(axis=0).tolist()),indent=2))
