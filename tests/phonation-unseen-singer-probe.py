"""Evaluation-only, fixed linear predictor of listener rating (not quality).
Train on native C4/E4 a/i from other singers; evaluate disjoint singer and
held-out vowel/pitch rows. No threshold selection or production classifier.
Input rows are local-only outputs from phonation-recording-robustness-probe.py.
"""
import argparse
import json
from pathlib import Path
import numpy as np
from scipy.stats import spearmanr

FIELDS=('cpps_db','band_2_4_over_low_db','h1_h2_raw_db')
MODES=('breathy','normal','pressed')
RIDGE=1.


def feature(r,variant,side='variant_common'):
    try:values=[r['measures'][variant][k][side] for k in FIELDS]
    except KeyError:return None
    return np.asarray(values,dtype=float) if all(v is not None and np.isfinite(v) for v in values) else None


def fit(train):
    pairs=[(feature(r,'native'),r['rating']) for r in train]
    pairs=[(x,y) for x,y in pairs if x is not None]
    if len(pairs)<10:raise ValueError('Insufficient training rows')
    x=np.stack([p[0] for p in pairs]);y=np.array([p[1] for p in pairs]);mean=x.mean(axis=0);sd=x.std(axis=0)
    if np.any(sd<=1e-9):raise ValueError('Constant training field')
    z=(x-mean)/sd;yc=y-y.mean()
    beta=np.linalg.solve(z.T@z+RIDGE*np.eye(len(FIELDS)),z.T@yc)
    return lambda x:float(y.mean()+np.dot((x-mean)/sd,beta)),float(np.median(y))


def evaluate(train,evaluation,variant='native'):
    records=[];total=len(evaluation);folds=[];held_singers=sorted({r['key'][2] for r in evaluation})
    for singer in held_singers:
        training=[r for r in train if r['key'][2]!=singer];test=[r for r in evaluation if r['key'][2]==singer]
        assert not set(r['key'][2] for r in training)&set(r['key'][2] for r in test)
        model,baseline=fit(training);n=0
        for r in test:
            x=feature(r,variant)
            if x is None:continue
            records.append((r,model(x),baseline));n+=1
        folds.append({'singer':singer,'train':len(training),'test':len(test),'measured':n})
    if not records:return {'total':total,'measured':0,'folds':folds}
    predictions=np.array([y for r,y,b in records]);targets=np.array([r['rating'] for r,y,b in records]);baselines=np.array([b for r,y,b in records]);groups={}
    for r,y,b in records:groups.setdefault(tuple(r['key']),{})[r['mode']]=(r['rating'],y)
    agree=0;pairs=0;triples=0;intent_pairs=0;intent_agree=0
    for g in groups.values():
        if len(g)==3:triples+=1
        for i,j in ((0,1),(0,2),(1,2)):
            if MODES[i] not in g or MODES[j] not in g:continue
            a,b=g[MODES[i]],g[MODES[j]];d=b[0]-a[0];q=b[1]-a[1]
            intent_pairs+=1;intent_agree+=int(q>0)
            if d!=0:pairs+=1;agree+=int(d*q>0)
    rho=float(spearmanr(targets,predictions).statistic) if np.std(predictions)>0 and np.std(targets)>0 else None
    return {'total':total,'measured':len(records),'target_rating_mae':float(np.mean(abs(predictions-targets))),
            'training_median_mae':float(np.mean(abs(baselines-targets))),'spearman':rho,'complete_triplets':triples,
            'rating_pair_agree':agree,'rating_pairs':pairs,'intent_pair_agree':intent_agree,'intent_pairs':intent_pairs,'folds':folds}


def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('training',type=Path);a.add_argument('held',type=Path,nargs='*');args=a.parse_args()
    train=json.loads(args.training.read_text());out={}
    for name in train[0]['measures']:
        if not all(k in train[0]['measures'][name] for k in FIELDS):continue
        out['initial_'+name]=evaluate(train,train,name)
    for path in args.held:
        evaluation=json.loads(path.read_text())
        if set(tuple(r['key'])+(r['mode'],) for r in train)&set(tuple(r['key'])+(r['mode'],) for r in evaluation):raise ValueError('Holdout contains training clip')
        for name in evaluation[0]['measures']:
            out[path.stem+'_'+name]=evaluate(train,evaluation,name)
    print(json.dumps(out,indent=2,allow_nan=False))

if __name__=='__main__':main()
