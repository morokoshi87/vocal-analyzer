"""Acoustic level-rise timing pilot on independent isolated synthetic tones.

Only known amplitude ramp is ground truth. Acoustic envelope crossings are not
vocal fold onset, aspirated/pressed/balanced voice, or quality.
"""
import json
import numpy as np
from itertools import product
import argparse
from pathlib import Path
from scipy.io import wavfile

def track(x,sr,win,hop=.005):
    w,h=round(sr*win),round(sr*hop)
    views=np.lib.stride_tricks.sliding_window_view(x,w)[::h]
    levels=np.sqrt(np.maximum(0,np.mean(views*views,axis=1)-np.mean(views,axis=1)**2))
    times=(np.arange(len(levels))*h+(w-1)/2)/sr
    return times,levels

def timing(t,levels,lo,hi):
    baseline=np.median(levels[(t>=.04)&(t<=.14)])
    plateau=np.median(levels[(t>=.65)&(t<=.85)])
    if plateau<=baseline*4 or plateau<1e-5:return None
    value=np.sqrt(np.maximum(0,levels**2-baseline**2))/np.sqrt(plateau**2-baseline**2)
    # First stable support for 3 adjacent grids after the selected quiet start.
    def crossing(q):
        ok=(t>=lo)&(t<=hi)&(value>=q)
        for i in range(1,len(ok)-2):
            if ok[i] and ok[i+1] and ok[i+2]:
                if value[i-1]>=q or value[i]<=value[i-1]:return float(t[i])
                return float(t[i-1]+(t[i]-t[i-1])*(q-value[i-1])/(value[i]-value[i-1]))
        return None
    a,b=crossing(.1),crossing(.9)
    return None if a is None or b is None or b<a else (a,b)

def run():
    sr=48000;t=np.arange(sr)/sr;onset=.25
    results={}
    for win in [.01,.02,.05]:
        for noise in [None,30,20]:
            for group,freqs in [('low',[55,82,110]),('mid_high',[220,440,880])]:
                values=[];held=0;count=0
                for f,d,phase,harm in product(freqs,[.01,.03,.06,.1,.2],[.1,1.7,3.1],[0,.4]):
                    count+=1
                    env=np.clip((t-onset)/d,0,1)
                    wave=(np.sin(2*np.pi*f*t+phase)+harm*np.sin(2*np.pi*2*f*t+.2))*.1
                    x=wave*env
                    if noise is not None:
                        # Constant independent noise; relative to plateau, not a real recording.
                        rng=np.random.default_rng(round(f*1000+d*100000+phase*10+harm*100))
                        x=x+rng.normal(0,.1/np.sqrt(2)*10**(-noise/20),len(x))
                    ts,v=track(x,sr,win)
                    r=timing(ts,v,.15,.6)
                    if r is None:held+=1;continue
                    true1=onset+.1*d;true9=onset+.9*d
                    values.append([abs(r[0]-true1)*1000,abs(r[1]-true9)*1000,abs(r[1]-r[0]-.8*d)*1000])
                arr=np.array(values)
                results[f'{win*1000:.0f}ms/{noise or "clean"}/{group}']={'cases':count,'held':held,'mae_ms':arr.mean(axis=0).tolist(),'max_ms':arr.max(axis=0).tolist()}
    # Negative control: steady recording throughout has no quiet baseline.
    ts,v=track(.1*np.sin(2*np.pi*220*t),sr,.02)
    assert timing(ts,v,.15,.6) is None
    # A short non-vocal transient before the tone is a false early crossing.
    # Deliberately preserve this counterexample, rather than treating it as
    # an onset detection benchmark or adjusting the rule to fit it.
    x=.1*np.sin(2*np.pi*220*t)*((t>=.3)&(t<.335))+.1*np.sin(2*np.pi*220*t)*np.clip((t-.45)/.06,0,1)
    counter={}
    for win in [.01,.02,.05]:
        ts,v=track(x,sr,win);q=timing(ts,v,.15,.6)
        counter[str(win)]=None if q is None else {'first_crossing_s':q[0],'upper_crossing_s':q[1],'rise_ms':(q[1]-q[0])*1000}
    assert results['10ms/clean/low']['max_ms'][2]>70
    assert results['20ms/clean/low']['max_ms'][2]<20
    assert results['50ms/clean/low']['mae_ms'][2]>15
    assert counter['0.01']['first_crossing_s']<.34 and counter['0.05']['rise_ms']>150
    return {'synthetic':results,'transient_counterexample':counter}
def natural_gain(paths):
    # Multiplying an already sustained recorded vowel by a known ramp tests
    # envelope instrumentation, not actual singers' physiological onset.
    rows={k:[] for k in [.01,.02,.05]};held={k:0 for k in rows};count=0
    for path in paths:
        sr,x=wavfile.read(path)
        if np.issubdtype(x.dtype,np.integer):x=x.astype(float)/2**(x.dtype.itemsize*8-1)
        else:x=x.astype(float)
        if x.ndim==2:x=x[:,0]
        if not np.all(np.isfinite(x)):raise ValueError('invalid sample data')
        t=np.arange(sr)/sr
        for start in [1.5,3.,4.5]:
            v=x[round(sr*start):round(sr*start)+sr]
            if len(v)!=sr or np.sqrt(np.mean(v*v))<.005:continue
            for duration in [.01,.03,.06,.1,.2]:
                z=v*np.clip((t-.25)/duration,0,1);count+=1
                for win in rows:
                    ts,level=track(z,sr,win);r=timing(ts,level,.15,.6)
                    if r is None:held[win]+=1;continue
                    rows[win].append([abs(r[0]-(.25+.1*duration))*1000,abs(r[1]-(.25+.9*duration))*1000,abs(r[1]-r[0]-.8*duration)*1000])
    return {str(k):{'cases':count,'held':held[k],'mae_ms':np.mean(v,axis=0).tolist() if v else None,'max_ms':np.max(v,axis=0).tolist() if v else None} for k,v in rows.items()}

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('wav',type=Path,nargs='*');args=ap.parse_args()
    if any(not p.is_file() or p.suffix.lower()!='.wav' for p in args.wav):ap.error('local allowed isolated sustained WAV only')
    result=run()
    if args.wav:result['known_gain_on_natural_sustained_waveforms']=natural_gain(args.wav)
    print(json.dumps(result,indent=2))
