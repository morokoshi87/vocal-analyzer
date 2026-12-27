"""Matched-window VQS descriptor stress test, not a singer or quality classifier.
All recordings and labels are local, selectively acquired isolated vowels.
Select F0-supported windows once on the native recording. Simulated variants
change recording conditions only. Also track independent pitch support as a
separate diagnostic; results on fixed windows are not end-to-end accuracy.
"""
import argparse
import csv
import concurrent.futures
import importlib.util
import json
import tempfile
from pathlib import Path
import numpy as np
import parselmouth
from scipy.signal import butter, sosfiltfilt, resample_poly

spec=importlib.util.spec_from_file_location('contrast',Path(__file__).with_name('phonation-acoustic-contrast-probe.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
timbre=p.timbre
FIELDS=p.FIELDS
MODES=('breathy','normal','pressed')
PAIRS=((0,1),(0,2),(1,2))


def pitch_tracks(x,sr):
    s=parselmouth.Sound(x,sampling_frequency=sr)
    tracks=[s.to_pitch_ac(time_step=.01,pitch_floor=f,pitch_ceiling=1600) for f in (40,60)]
    return [(a.xs(),a.selected_array['frequency']) for a in tracks]


def pitch_support(tracks,t,width,stable=False):
    med=[]
    for ts,fs in tracks:
        a=fs[(ts>=t-width/2)&(ts<t+width/2)]
        if not len(a) or np.mean(a>0)<.8:return None
        a=a[a>0]
        if stable and (len(a)<4 or 1200*np.log2(a.max()/a.min())>50):return None
        med.append(np.median(a))
    return float(np.sqrt(med[0]*med[1])) if abs(1200*np.log2(med[0]/med[1]))<=25 else None


def plans(x,sr):
    duration=len(x)/sr;tracks=pitch_tracks(x,sr)
    result={}
    for name,width,hop,stable in [('base',.30,.15,False),('harmonic',.06,.06,True)]:
        centers=np.arange(max(width/2,.25*duration),min(duration-width/2,.75*duration)+1e-9,hop)
        result[name]=[(float(t),f) for t in centers if (f:=pitch_support(tracks,t,width,stable)) is not None]
    return result


def rows(x,sr,plan,verify=False):
    tracks=pitch_tracks(x,sr) if verify else None
    values={k:[] for k in FIELDS};coverage={}
    for name,width,fields in [('base',.30,[k for k in FIELDS if k!='h1_h2_raw_db']),('harmonic',.06,['h1_h2_raw_db'])]:
        same=0;own=0
        for t,f in plan[name]:
            if verify:
                g=pitch_support(tracks,t,width,name=='harmonic')
                own+=int(g is not None)
                same+=int(g is not None and abs(1200*np.log2(f/g))<=25)
            a,b=round((t-width/2)*sr),round((t+width/2)*sr)
            if a<0 or b>len(x) or b-a<.99*width*sr:
                result=dict.fromkeys(fields)
            elif name=='base':result=timbre.measure(x[a:b],sr)
            else:result={'h1_h2_raw_db':p.raw_h1_h2(x[a:b],sr,f)}
            for k in fields:values[k].append(result[k])
        coverage[name]={'fixed':len(plan[name]),'own_supported':own if verify else len(plan[name]),'own_same_f0':same if verify else len(plan[name])}
    return values,coverage


def paired(a,b):
    vals=[(x,y) for x,y in zip(a,b) if x is not None and y is not None and np.isfinite(x) and np.isfinite(y)]
    return {'native_count':sum(x is not None for x in a),'variant_count':sum(x is not None for x in b),'common_count':len(vals),
            'native_common':p.median([x for x,y in vals]),'variant_common':p.median([y for x,y in vals]),
            'paired_delta':p.median([y-x for x,y in vals])}


def extra_variants(x,sr):
    # Identical synthetic noise realization is not intended to simulate a real phone;
    # scale its RMS relative to each recording, keeping the source unchanged.
    rng=np.random.default_rng(729018)
    noise=rng.normal(size=len(x));noise*=np.sqrt(np.mean(x*x)/np.mean(noise*noise))*10**(-25/20)
    yield 'white_noise_25db',x+noise,sr
    yield 'simulated_highpass_200',sosfiltfilt(butter(2,200,fs=sr,btype='highpass',output='sos'),x),sr
    # VQS native 16 kHz means the app block averaging is a no-op. Simulate
    # decoder resampling to 48 kHz, then the app's 12 kHz input. Upsampling
    # cannot restore any missing native frequency band.
    if sr==16000:
        y=resample_poly(x,3,1)
        yield 'resample_48k',y,48000
        yield 'resample_48k_then_app',*timbre.block_average(y,48000)


def clip(job):
    folder,row,full=job;path=Path(folder)/row['filenames']
    x,sr=timbre.read(path);plan=plans(x,sr);native,cov=rows(x,sr,plan)
    result={'native':{k:paired(v,v) for k,v in native.items()}}
    coverage={'native':cov}
    if full:
        with tempfile.TemporaryDirectory() as tmp:
            for name,y,rate in (*extra_variants(x,sr),*timbre.variants(path,x,sr,tmp)):
                vals,vc=rows(y,rate,plan,True);result[name]={k:paired(native[k],vals[k]) for k in FIELDS};coverage[name]=vc
    return {'key':(row['req_pitches'],row['req_vowel'],row['singer']),'mode':row['req_vq'],'rating':float(row['median_vowel_quality']),
            'duration':len(x)/sr,'sample_rate':sr,'measures':result,'coverage':coverage}


def stats(values):
    a=np.asarray([x for x in values if x is not None and np.isfinite(x)])
    return {'n':len(a),'median':float(np.median(a)) if len(a) else None,
            'p90_abs':float(np.quantile(abs(a),.9)) if len(a) else None,'max_abs':float(max(abs(a))) if len(a) else None}


def ranks(records,name,field):
    groups={}
    for r in records:groups.setdefault(tuple(r['key']),{})[r['mode']]=r
    out=dict(triplets=0,complete=0,pairs=0,native_rating_agree=0,variant_rating_agree=0,native_intent_agree=0,variant_intent_agree=0,rating_pairs=0,rank_flips=0,singers={})
    direction=p.DIRECTION.get(field,1)
    for key,g in groups.items():
        if set(g)!=set(MODES):continue
        out['triplets']+=1;ms=[g[m] for m in MODES]
        val=[r['measures'][name][field] for r in ms]
        if all(v['common_count'] for v in val):out['complete']+=1
        sc=out['singers'].setdefault(key[2],{'pairs':0,'native_rating_agree':0,'variant_rating_agree':0})
        for i,j in PAIRS:
            a,b=val[i],val[j]
            if not a['common_count'] or not b['common_count']:continue
            q=direction*(b['native_common']-a['native_common']);v=direction*(b['variant_common']-a['variant_common'])
            out['pairs']+=1;out['native_intent_agree']+=int(q>0);out['variant_intent_agree']+=int(v>0)
            out['rank_flips']+=int(np.sign(q)!=np.sign(v))
            dr=ms[j]['rating']-ms[i]['rating']
            if dr!=0:
                out['rating_pairs']+=1;out['native_rating_agree']+=int(q*dr>0);out['variant_rating_agree']+=int(v*dr>0)
                sc['pairs']+=1;sc['native_rating_agree']+=int(q*dr>0);sc['variant_rating_agree']+=int(v*dr>0)
    return out


def summarize(records):
    out={'recordings':len(records),'seconds':sum(r['duration'] for r in records),'variants':{}}
    for name in records[0]['measures']:
        out['variants'][name]={}
        for field in FIELDS:
            v=[r['measures'][name][field] for r in records]
            m={'native_windows':sum(x['native_count'] for x in v),'variant_windows':sum(x['variant_count'] for x in v),'common_windows':sum(x['common_count'] for x in v),
                'native_clips':sum(x['native_count']>0 for x in v),'variant_clips':sum(x['variant_count']>0 for x in v),
                'common_clip_median_delta_db':stats([x['paired_delta'] for x in v]),
                'common_clip_median_value_difference_db':stats([x['variant_common']-x['native_common'] for x in v if x['common_count']])}
            if field in p.DIRECTION:m['rank']=ranks(records,name,field)
            out['variants'][name][field]=m
        out['variants'][name]['pitch_support']={k:{key:sum(r['coverage'][name][k][key] for r in records) for key in ('fixed','own_supported','own_same_f0')} for k in ('base','harmonic')}
    return out


def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('folder',type=Path);a.add_argument('--native-only',action='store_true');a.add_argument('--workers',type=int,default=4);a.add_argument('--local-rows',type=Path);args=a.parse_args()
    with (args.folder/'ratings.txt').open(newline='') as f:labels=list(csv.DictReader(f))
    selected=[]
    for row in labels:
        file=args.folder/row['filenames']
        if file.parent!=args.folder or file.suffix.lower()!='.wav':raise ValueError('Unexpected path')
        if file.is_file():selected.append(row)
    if not selected:raise ValueError('No selected local exercises')
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as pool:
        records=list(pool.map(clip,[(str(args.folder),r,not args.native_only) for r in selected]))
    if args.local_rows:
        # Local-only aggregate rows for cross-singer diagnostics; no audio/per-window series.
        args.local_rows.write_text(json.dumps(records,allow_nan=False))
    print(json.dumps(summarize(records),indent=2,allow_nan=False))

if __name__=='__main__':main()
