"""Exploratory spectral harmonic-spacing reference for isolated overtone
exercises. Not an EGG glottal-cycle reference or a ground-truth label.
Use hfa-overtone-probe.cjs to keep only aggregate counts.
"""
import importlib.util
import json
import sys
from functools import reduce
from math import gcd
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from scipy.io import wavfile
from scipy.signal import find_peaks, resample_poly

_spec=importlib.util.spec_from_file_location("hfa_inputs",Path(__file__).with_name("hfa-overtone-selective-fetch.py"))
_inputs=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_inputs)
# Independent frequency-domain diagnostic. A single isolated harmonic is
# deliberately not a supported spacing; no nominal target used in selection.
def spacing(x,sr):
    if np.sqrt(np.mean(x*x))<1e-4:return None
    n=16384
    z=np.abs(np.fft.rfft(x*np.hanning(len(x)),n));hz=np.arange(len(z))*sr/n
    use=(hz>=60)&(hz<=4800);mx=np.max(z[use])
    inds=find_peaks(z,height=mx*.014,distance=round(20*n/sr))[0]
    inds=inds[use[inds]]
    if len(inds)<3:return None
    inds=inds[np.argsort(z[inds])[-16:]]
    yz=np.log(np.maximum(z,1e-20));delta=0.5*(yz[inds-1]-yz[inds+1])/(yz[inds-1]+yz[inds+1]-2*yz[inds])
    freq=(inds+np.clip(delta,-.5,.5))*sr/n;weights=z[inds]
    c=(freq[:,None]/np.arange(1,17)[None,:]).ravel()
    c=c[(c>=40)&(c<=1000)]
    if len(c)==0:return None
    h=np.round(freq[None,:]/c[:,None]).astype(int)
    err=np.abs(freq[None,:]-h*c[:,None])
    match=(h>=1)&(h<=32)&(err<=np.maximum(4.,freq*.004)[None,:])
    scores=match@weights/np.sum(weights)
    best=[]
    for j in np.flatnonzero((np.sum(match,axis=1)>=3)&(scores>=.85)):
        harmonics=h[j,match[j]]
        if len(np.unique(harmonics))<3 or reduce(gcd,harmonics)!=1:continue
        v=np.sum(freq[match[j]]/harmonics*weights[match[j]])/np.sum(weights[match[j]])
        best.append((scores[j],v))
    if not best:return None
    best.sort(reverse=True)
    top=best[0]
    if any(abs(1200*np.log2(v/top[1]))>50 for s,v in best if s>=top[0]-.015):return None
    return float(top[1])
def selftest():
    sr=12000
    for f in [80,110,220,293.66,440]:
        t=np.arange(round(sr*.08))/sr
        for h in [[1,2,3],[4,5,6],[3,5,7]]:
            x=sum(np.sin(2*np.pi*f*k*t)/(i+1) for i,k in enumerate(h))
            got=spacing(x,sr)
            assert got and abs(1200*np.log2(got/f))<20,(f,h,got)
    t=np.arange(round(sr*.08))/sr
    assert spacing(np.sin(2*np.pi*440*t),sr) is None
    assert spacing(np.zeros_like(t),sr) is None
    # An even-only waveform may support its higher acoustic repetition
    # frequency, not the missing hypothetical source fundamental.
    even=sum(np.sin(2*np.pi*110*k*t)/(i+1) for i,k in enumerate([2,4,6]))
    assert abs(1200*np.log2(spacing(even,sr)/220))<20
    with TemporaryDirectory() as d:
        try:_inputs.fixed_inputs(d)
        except ValueError:pass
        else:raise AssertionError('Missing files accepted')
        for name in _inputs.FILES:Path(d,name).write_bytes(b'not a recording')
        try:_inputs.fixed_inputs(d)
        except ValueError:pass
        else:raise AssertionError('Incorrect hashes accepted')
        Path(d,'unexpected.wav').write_bytes(b'')
        try:_inputs.fixed_inputs(d)
        except ValueError:pass
        else:raise AssertionError('Unexpected file accepted')
def references(directory):
    sr=12000
    out={}
    for p in map(Path,_inputs.fixed_inputs(directory)):
        rate,x=wavfile.read(p);assert rate==96000 and x.ndim==1 and x.dtype==np.int32
        x=resample_poly(x.astype(float)/2**31,1,8)
        rows=[]
        for k in range(48,len(x)//120-48): # fixed additional edge exclusion; .48s each
            at=k*120
            a=spacing(x[at-240:at+240],sr)
            b=spacing(x[at-480:at+480],sr)
            rows.append([k/100,a if a and b and abs(1200*np.log2(a/b))<=50 else None])
        out[p.name]=rows
    return out


if __name__=='__main__':
    if sys.argv[1:]==['--self-test']:
        selftest();print('PASS independent spectral spacing: fixed harmonic groups, single-tone unknown')
    elif len(sys.argv)==2:
        # Internal subprocess response; the aggregate CLI never emits contours.
        print(json.dumps(references(sys.argv[1])))
    else:raise ValueError('Expected local fixed exercise directory or --self-test')
