"""Independent reference for observed pitch-band duration.
Evaluate equal-tempered band membership on each note separately with vectorized
Voronoi cells, then split consecutive cell runs. Compare both same-F0
computations and independent Praat estimators. Neither is a truth label
for intentional note, comfort or singing ability. Input local exercises only.
"""
import argparse
import json
import math
import subprocess
from pathlib import Path
import numpy as np
import parselmouth

CONFIGS=((25,.5),(50,.5),(25,1),(50,1),(50,2))
NOTES=np.arange(28,97)
def by_band(t,f,hop,length,tol,minimum,blocked=None):
    t=np.asarray(t);f=np.asarray(f)
    if t.size==0:return {}
    lo=np.maximum(np.maximum(t-hop/2,0),np.r_[-np.inf,(t[1:]+t[:-1])/2])
    hi=np.minimum(np.minimum(t+hop/2,length),np.r_[(t[1:]+t[:-1])/2,np.inf])
    widths=np.maximum(0,hi-lo)
    pitch=np.where(f>0,69+12*np.log2(np.maximum(f,1e-10)/440),-999)
    okay=(widths>0)&(f>0)
    if blocked is not None:okay&=~blocked
    out={}
    for n in NOTES:
        dev=np.abs(pitch-n)*100
        good=np.flatnonzero(okay&(dev<=tol+1e-8)&(dev<50-1e-8))
        if good.size==0:continue
        holes=np.flatnonzero((np.diff(good)!=1)|(lo[good[1:]]>hi[good[:-1]]+1e-8))+1
        groups=np.split(good,holes)
        spans=np.array([hi[g[-1]]-lo[g[0]] for g in groups])
        kept=spans[spans>=minimum-1e-8]
        out[int(n)]={'longest':float(spans.max()),'eligible':float(widths[good].sum()),'count':int(kept.size),'qualifying':float(kept.sum())}
    return out

def praat(sound,floor):
    p=sound.to_pitch_ac(time_step=.01,pitch_floor=floor,pitch_ceiling=2200,very_accurate=True)
    return p.xs(),p.selected_array['frequency']

def stats(vals):
    return {'count':len(vals),'mae':float(np.mean(vals)) if vals else None,'p90':float(np.quantile(vals,.9)) if vals else None,'max':max(vals) if vals else None}

def evaluate(files):
    command=['node',str(Path(__file__).with_suffix('.cjs')),*map(str,files)]
    # Bounded batches; retain only the aggregate output in caller.
    rows=[]
    for i in range(0,len(files),8):rows+=json.loads(subprocess.check_output(command[:2]+command[2+i:2+i+8],text=True))
    duration=0.;runtime=[];same=[];reports=[{'tol':tol,'minimum':minimum,'app_supported':0,'ref40_supported':0,'ref60_supported':0,'ref_agree':0,'app_agree_with_dual':0,'set_exact_agreement':0,'app_dual_shared_duration_errors':[],'requested':0,'requested_app':0,'requested_dual':0,'requested_exact':0,'app_only_bands':0,'dual_only_bands':0,'pitch_boundary_sensitive_app_bands':0,'time_boundary_sensitive_app_bands':0} for tol,minimum in CONFIGS]
    for row in rows:
        length=row['duration'];duration+=length;runtime.append(row['measurement_ms'])
        s=parselmouth.Sound(row['file']);sound=parselmouth.Sound(s.values[0],sampling_frequency=s.sampling_frequency)
        p40,p60=praat(sound,40),praat(sound,60)
        t=np.array([p['t'] for p in row['frames']]);f=np.array([p['f'] or 0 for p in row['frames']]);hop=row['hop']
        lo=np.maximum(np.maximum(t-hop/2,0),np.r_[-np.inf,(t[1:]+t[:-1])/2]);hi=np.minimum(np.minimum(t+hop/2,length),np.r_[(t[1:]+t[:-1])/2,np.inf])
        excluded=np.array([p.get('gapRecoveryHz',0)>0 for p in row['frames']])
        for e in row['alternate']:excluded|=(hi>e['start_s']+1e-8)&(lo<e['end_s']-1e-8)
        filename=Path(row['file']).name
        target=next((n for pref,n in [('c_',48),('g_',55),('c1_',60),('e1_',64),('g1_',67),('a1_',69)] if filename.startswith(pref)),None)
        for idx,(tol,minimum) in enumerate(CONFIGS):
            r=row['summary'][idx];report=reports[idx]
            app={n['note_midi']:n for n in r['notes'] if n['longest']}
            independent=by_band(t,f,hop,length,tol,minimum,excluded)
            if set(independent)!=set(app):raise AssertionError((filename,idx,set(independent),set(app)))
            inner=by_band(t,f,hop,length,tol-5,minimum,excluded)
            for n,v in independent.items():
                a=app[n];assert a['qualifying_count']==v['count'],(filename,idx,n)
                same.extend(abs(x-y) for x,y in [(a['longest']['duration_s'],v['longest']),(a['eligible_s'],v['eligible']),(a['qualifying_s'],v['qualifying']),(a['inner_longest_s'],inner.get(n,{}).get('longest',0))])
            ref40=by_band(*p40,.01,length,tol,minimum)
            ref60=by_band(*p60,.01,length,tol,minimum)
            qualified=lambda b:{n for n,v in b.items() if v['count']}
            q40,q60=qualified(ref40),qualified(ref60);qa=set(r['supported_notes']);dual=q40&q60
            report['app_supported']+=len(qa);report['ref40_supported']+=len(q40);report['ref60_supported']+=len(q60);report['ref_agree']+=q40==q60
            if q40==q60:report['app_agree_with_dual']+=qa==dual
            report['set_exact_agreement']+=qa==q40==q60
            report['pitch_boundary_sensitive_app_bands']+=sum(n['pitch_boundary_sensitive'] for n in r['notes']);report['time_boundary_sensitive_app_bands']+=sum(n['time_boundary_sensitive'] for n in r['notes']);report['app_only_bands']+=len(qa-(q40|q60));report['dual_only_bands']+=len(dual-qa)
            for n in qa&dual:report['app_dual_shared_duration_errors'].append(abs(app[n]['longest']['duration_s']-(ref40[n]['longest']+ref60[n]['longest'])/2))
            if target is not None:
                report['requested']+=1;report['requested_app']+=target in qa;report['requested_dual']+=target in dual;report['requested_exact']+=(target in qa)==(target in q40)==(target in q60)
    for report in reports:report['app_dual_shared_duration_errors']=stats(report['app_dual_shared_duration_errors'])
    return {'clips':len(rows),'duration_s':duration,'same_f0_numeric_errors_s':stats(same),'extra_ms_all_5_configs':{'median':float(np.median(runtime)),'max':max(runtime)},'configs':reports}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('folder',type=Path,nargs='+');a=p.parse_args()
    print(json.dumps({str(d):evaluate(sorted(d.glob('*.wav'))) for d in a.folder},indent=2,allow_nan=False))
