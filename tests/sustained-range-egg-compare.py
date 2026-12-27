"""Independent EGG-channel validation on synchronized local MIC/EGG exercise.
Compare duration on intersected supported timestamps, not full vocal range.
No derived F0 or recording is written into the repository.
"""
import argparse
import importlib.util
import json
import subprocess
from pathlib import Path
import numpy as np
from scipy.io import wavfile

def sibling(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

egg=sibling('egg-cycle-reference')
ranges=sibling('sustained-range-compare')

def compare(source):
    sr,x=wavfile.read(source)
    if x.ndim!=2 or x.shape[1]!=2:raise ValueError('Expected synchronized MIC and EGG stereo')
    direct=egg.egg_ac_mask(egg.reference(x[:,1],sr),x[:,1],sr)
    ref=np.asarray(direct);r=ref[:,1];rt=ref[:,0]
    row=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('sustained-range-compare.cjs')),str(source)],text=True))[0]
    t=np.array([p['t'] for p in row['frames']]);f=np.array([p['f'] or 0 for p in row['frames']]);hop=row['hop'];length=row['duration']
    idx=np.searchsorted(rt,t)
    idx=np.clip(idx,1,len(rt)-1)
    near=np.where(np.abs(rt[idx]-t)<np.abs(rt[idx-1]-t),idx,idx-1)
    valid=np.isfinite(r[near])&(np.abs(rt[near]-t)<=.00501)&(f>0)
    # Ref support is selective; apply the actual app exclusions identically.
    lo=np.maximum(np.maximum(t-hop/2,0),np.r_[-np.inf,(t[1:]+t[:-1])/2]);hi=np.minimum(np.minimum(t+hop/2,length),np.r_[(t[1:]+t[:-1])/2,np.inf])
    excluded=np.array([p.get('gapRecoveryHz',0)>0 for p in row['frames']])
    for e in row['alternate']:excluded|=(hi>e['start_s']+1e-8)&(lo<e['end_s']-1e-8)
    valid &= ~excluded
    ref_f=np.where(valid,r[near],0);app_f=np.where(valid,f,0)
    reports=[]
    for tol,minimum in ranges.CONFIGS:
        a=ranges.by_band(t,app_f,hop,length,tol,minimum);b=ranges.by_band(t,ref_f,hop,length,tol,minimum)
        qa={n for n,v in a.items() if v['count']};qb={n for n,v in b.items() if v['count']}
        inner_a=ranges.by_band(t,app_f,hop,length,tol-5,minimum);inner_b=ranges.by_band(t,ref_f,hop,length,tol-5,minimum)
        reports.append(dict(inner_app_supported=sum(v['count']>0 for v in inner_a.values()),inner_egg_supported=sum(v['count']>0 for v in inner_b.values()),tol=tol,minimum=minimum,app_count=len(qa),egg_count=len(qb),shared=len(qa&qb),app_only=len(qa-qb),egg_only=len(qb-qa),longest_duration_error_s=ranges.stats([abs(a[n]['longest']-b[n]['longest']) for n in qa&qb])))
    errors=np.abs(1200*np.log2(f[valid]/r[near][valid]))
    return dict(duration_s=length,egg_supported=int(np.isfinite(r).sum()),app_frames=len(t),common_points=int(valid.sum()),common_f0_error_cent=ranges.stats(errors.tolist()),configs=reports)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);a=p.parse_args()
    print(json.dumps(compare(a.source),indent=2,allow_nan=False))
