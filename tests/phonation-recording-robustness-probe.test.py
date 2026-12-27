"""Matched-window selection, missing metrics and no-held-singer training."""
import importlib.util
import json
from pathlib import Path
import numpy as np

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+'.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
p=load('phonation-recording-robustness-probe');loso=load('phonation-unseen-singer-probe')
sr=16000;t=np.arange(2*sr)/sr;x=.1*np.sin(2*np.pi*220*t)+.05*np.sin(2*np.pi*440*t)+.03*np.sin(2*np.pi*2640*t)
plan=p.plans(x,sr);a,c=p.rows(x,sr,plan);b,d=p.rows(x*.1,sr,plan,True)
assert c==d and len(plan['base'])>0 and len(plan['harmonic'])>0
for k in p.FIELDS:
    result=p.paired(a[k],b[k]);assert result['native_count']==result['variant_count']==result['common_count']>0
    expected=-20 if k=='rms_dbfs' else 0
    assert abs(result['paired_delta']-expected)<1e-6,(k,result)
assert p.paired([1.,3.,None],[2.,None,4.])=={'native_count':2,'variant_count':2,'common_count':1,'native_common':1.,'variant_common':2.,'paired_delta':1.}
assert p.paired([None],[1.])['paired_delta'] is None
assert p.stats([])=={'n':0,'median':None,'p90_abs':None,'max_abs':None}
# Actual fixed matched harmonic support cannot be claimed as independent F0 on silence.
z,c=p.rows(np.zeros_like(x),sr,plan,True)
assert not c['base']['own_supported'] and not c['harmonic']['own_supported'] and all(v is None for v in z['h1_h2_raw_db'])
records=[]
for n in range(1,6):
 for vowel in ('a','i'):
  for q,mode in enumerate(p.MODES):
   y=(q-1)*.5;features=(q+n*.01,2*q+n*.02,-q+n*.01)
   vals={k:p.paired([v],[v]) for k,v in zip(loso.FIELDS,features)}
   reverse={k:p.paired([v],[-v]) for k,v in zip(loso.FIELDS,features)}
   records.append({'key':('c1_',vowel,'S'+str(n)),'mode':mode,'rating':y,'measures':{'native':vals,'reverse':reverse}})
r=p.ranks(records,'reverse','cpps_db');assert r['rating_pairs']==30 and r['native_rating_agree']==30 and r['variant_rating_agree']==0 and r['rank_flips']==30
for n in ('native','reverse'):
 r=loso.evaluate(records,records,n);assert r['measured']==30 and len(r['folds'])==5 and all(x['train']==24 and x['test']==6 for x in r['folds']);assert r['rating_pair_agree']==(30 if n=='native' else 0);json.dumps(r,allow_nan=False)
print('PASS phonation recording robustness: fixed paired windows, transformed F0 coverage, missing metrics, ranks, leave-one-singer-out split')
