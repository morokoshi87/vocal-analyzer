"""Research-only periodic centre fit sensitivity; no pitch or quality correction.

Synthetic shapes have a defined generating log-frequency centre, not a
perceptual reference. Real data uses fixed APP-selected windows and rates on
app and independently estimated Praat AC F0. Reports aggregate measurements,
never the pitch sequence or the original audio.
"""
import argparse
import csv
import json
import math
from pathlib import Path

import numpy as np


def fit(t, f, start, end, rate, order):
    t, f = np.asarray(t), np.asarray(f)
    keep = (t >= start - 1e-9) & (t <= end + 1e-9)
    t, f = t[keep], f[keep]
    if (len(t) < max(30, (end-start)*80) or t[0]-start > .02 or
            end-t[-1] > .02 or (t[-1]-t[0])*rate < 3-1e-8 or
            np.any(~np.isfinite(f)) or np.any(f <= 0)):
        return None
    cent = 1200*np.log2(f/440)
    if np.any(np.diff(t) <= 0) or np.any(np.diff(t) > .025) or np.any(np.abs(np.diff(cent)) > 150):
        return None
    # Use midpoint of the declared window, independent of estimator grid.
    x = t - (start+end)/2
    cols = [np.ones(len(x)), x]
    for k in range(1, order+1):
        cols.extend([np.sin(2*np.pi*rate*k*x), np.cos(2*np.pi*rate*k*x)])
    X = np.column_stack(cols)
    coef, _, rank, _ = np.linalg.lstsq(X, cent, rcond=None)
    if rank != len(cols):
        return None
    resid = cent-X@coef
    linear = X[:, :2]@np.linalg.lstsq(X[:, :2],cent,rcond=None)[0]
    base = np.sum((cent-linear)**2)
    if base < 1e-6:
        return None
    return dict(center=float(coef[0]), slope=float(coef[1]),
                r2=float(max(0,min(1,1-np.sum(resid*resid)/base))),
                residual=float(np.sqrt(np.mean(resid*resid))),
                fundamental_extent=float(2*np.hypot(coef[2],coef[3])),
                mean_log=float(np.mean(cent)), mean_hz_cent=float(1200*np.log2(np.mean(f)/440)),
                midrange=float((min(cent)+max(cent))/2),
                n=len(t))


def supported(v):
    return v is not None and v['r2'] >= .7 and v['fundamental_extent'] >= 25-1e-7


def windows(events):
    for e in events:
        rate = e['rate_hz']
        if not 2.5 <= rate <= 10.5:
            continue
        mid=(e['first_center_s']+e['last_center_s'])/2
        duration=min(e['end_s']-e['start_s'],max(.65,3.2/rate))
        start=max(e['start_s'],min(e['end_s']-duration,mid-duration/2))
        if duration*rate >= 3:
            yield start,start+duration,rate


def describe(values):
    if not values:
        return dict(n=0, mean_abs=None, max_abs=None, gt5=None)
    v=np.abs(values)
    return dict(n=len(v),mean_abs=float(np.mean(v)),max_abs=float(np.max(v)),gt5=int(np.sum(v>5)))


def synthetic():
    results={}
    for shape in ['sine','asymmetric-2nd','asymmetric-2nd-3rd','variable-rate-depth']:
        fits=[]
        for rate in [2.5,3,4.5,6,8.5]:
            for amplitude in [25,50,100,200]:
                for phase in [.1,1.7,3.1,5.4]:
                    duration=max(.65,3.2/rate)
                    t=np.arange(0,duration+.001,.01)
                    x=t-duration/2
                    u=2*np.pi*rate*x+phase
                    modulation=amplitude*np.sin(u)
                    if shape in ['asymmetric-2nd','asymmetric-2nd-3rd']:
                        modulation+=.35*amplitude*np.sin(2*u+.9)
                    if shape=='asymmetric-2nd-3rd':
                        modulation+=.2*amplitude*np.sin(3*u-.4)
                    if shape=='variable-rate-depth':
                        u=2*np.pi*(rate*x+.8*x*x)+phase
                        modulation=amplitude*(1+.35*x/duration)*np.sin(u)
                    cent=100+45*x+modulation
                    f=440*2**(cent/1200)
                    a,b=fit(t,f,0,duration,rate,1),fit(t,f,0,duration,rate,2)
                    fits.append((a,b))
        valid=[(a,b) for a,b in fits if a is not None and b is not None]
        results[shape]={'cases':len(fits),'valid':len(valid),
                        'first_supported':sum(supported(a) for a,b in valid),
                        'second_supported':sum(supported(b) for a,b in valid)}
        for field in ['center','mean_log','mean_hz_cent','midrange']:
            results[shape]['first_'+field]=describe([a[field]-100 for a,b in valid if supported(a)])
        results[shape]['second_center']=describe([b['center']-100 for a,b in valid if supported(a) and supported(b)])
        results[shape]['center_model_shift']=describe([b['center']-a['center'] for a,b in valid if supported(a) and supported(b)])
    assert results['sine']['first_center']['max_abs'] < 1e-7
    assert results['asymmetric-2nd']['second_center']['max_abs'] < 1e-7
    return results


def read_reference(p):
    with open(p,newline='') as f:
        a=list(csv.DictReader(f))
    return np.array([float(r['time_s']) for r in a]),np.array([float(r['f0_hz'] or '0') for r in a])


def real(pairs, strict=False):
    counts={'files':0,'seconds':0.0,'windows':0,'app_order1':0,'ref_order1':0,'joint_order1':0,'joint_order2':0,'joint_low_deep':0,'app_valid_fit':0,'ref_valid_fit':0,'excluded_ambiguity':0}
    series={k:[] for k in ['app_order_shift','reference_order_shift','agreement_order1','agreement_order2','app_log_vs_linear','app_midrange_vs_log','app_residual1','app_residual2','app_slope_span']}
    for app_file,ref_file in pairs:
        a=json.loads(Path(app_file).read_text())
        at=np.array([x['t'] for x in a['frames']]); af=np.array([x['f'] or 0 for x in a['frames']])
        rt,rf=read_reference(ref_file)
        counts['files']+=1;counts['seconds']+=a['duration']
        for s,e,r in windows(a['periodicMotion']):
            counts['windows']+=1
            if strict:
                alternatives = (a.get('octaveAlternatives') or {}).get('events')
                higher = (a.get('higherHarmonicAlternatives') or {}).get('events')
                if (alternatives is None or higher is None or
                        any(x['start_s'] < e and x['end_s'] > s
                            for x in alternatives+higher) or
                        any(s <= x['t'] <= e and x.get('gapRecoveryHz',0)>0
                            for x in a['frames'])):
                    counts['excluded_ambiguity']+=1;continue
            a1=fit(at,af,s,e,r,1); a2=fit(at,af,s,e,r,2)
            b1=fit(rt,rf,s,e,r,1); b2=fit(rt,rf,s,e,r,2)
            counts['app_valid_fit']+=a1 is not None;counts['ref_valid_fit']+=b1 is not None
            counts['app_order1']+=supported(a1);counts['ref_order1']+=supported(b1)
            if not supported(a1) or not supported(b1):continue
            counts['joint_order1']+=1
            counts['joint_low_deep']+=r<4.5 and a1['fundamental_extent']>=100
            series['agreement_order1'].append(a1['center']-b1['center'])
            series['app_log_vs_linear'].append(a1['mean_log']-a1['mean_hz_cent'])
            series['app_midrange_vs_log'].append(a1['midrange']-a1['mean_log'])
            series['app_residual1'].append(a1['residual'])
            series['app_slope_span'].append(a1['slope']*(e-s))
            if supported(a2) and supported(b2):
                counts['joint_order2']+=1
                series['app_order_shift'].append(a2['center']-a1['center'])
                series['reference_order_shift'].append(b2['center']-b1['center'])
                series['agreement_order2'].append(a2['center']-b2['center'])
                series['app_residual2'].append(a2['residual'])
    return counts|{k:describe(v) for k,v in series.items()}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('paths',nargs='*',help='app.json reference.csv pairs')
    args=p.parse_args()
    if len(args.paths)%2:p.error('app/ref pairs required')
    pairs=list(zip(args.paths[::2],args.paths[1::2]))
    print(json.dumps({'synthetic':synthetic(),'real':real(pairs),'real_without_recovery_or_alternatives':real(pairs,strict=True)},indent=2))
