"""Local validation: independent Python/Praat fixed-window descriptors vs browser JS.
Also run the actual app F0 and selected-range measurement separately; no song
or raw audio data is written to the repository. The JS band FFT is zero-padded
where the independent NumPy FFT uses native bins, so numerical agreement is
assessed with explicit deviations, not bit-for-bit equality.
"""
import argparse
import importlib.util
import json
import subprocess
import tempfile
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('robust',Path(__file__).with_name('phonation-recording-robustness-probe.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

def metrics(a,b):
    vals=[abs(x-y) for x,y in zip(a,b) if x is not None and y is not None]
    return {'py':sum(x is not None for x in a),'js':sum(x is not None for x in b),'common':len(vals),
            'mae':float(np.mean(vals)) if vals else None,'p90':float(np.quantile(vals,.9)) if vals else None,'max':float(max(vals)) if vals else None}

def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('folder',type=Path);a.add_argument('--app',action='store_true');args=a.parse_args();files=sorted(args.folder.glob('*.wav'));plans=[];expected={}
    for file in files:
        x,sr=p.timbre.read(file);plan=p.plans(x,sr);duration=len(x)/sr
        if duration>9.8:plan={k:[(t,f) for t,f in v if abs(t-duration/2)<=2.45] for k,v in plan.items()}
        vals,_=p.rows(x,sr,plan)
        plans.append({'file':file.name,'rate':sr,'duration_s':duration,**plan});expected[file.name]=vals
    with tempfile.TemporaryDirectory() as tmp:
        file=Path(tmp)/'plans.json';file.write_text(json.dumps(plans,allow_nan=False));js=json.loads(subprocess.check_output(['node',str(Path(__file__).with_suffix('.cjs')),str(args.folder),str(file),*(['--app'] if args.app else [])],text=True))
    py={k:[] for k in ['band','h1','rms']};res={k:[] for k in py};summ={'duration_s':0.,'clip_count':len(js),'app_measured':{'band':0,'h1_h2':0,'rms':0},'app_held':0,'app_error':{},'wall_ms':[]};app_common={k:([],[]) for k in py}
    for row in js:
        vals=expected[row['file']];py['band']+=vals['band_2_4_over_low_db'];py['rms']+=vals['rms_dbfs'];py['h1']+=vals['h1_h2_raw_db'];res['band']+=[v['band_db'] if v else None for v in row['band']];res['rms']+=[v['rms_dbfs'] if v else None for v in row['band']];res['h1']+=row['h1']
        if row['app']:
            m=row['app']['m'];summ['duration_s']+=next(r['duration_s'] for r in plans if r['file']==row['file']);summ['wall_ms'].append(row['app']['wall_ms']);summ['app_held']+=m['status']!='measured'
            summ['app_error'][m['status']]=summ['app_error'].get(m['status'],0)+1
            for k,ref,short in [('band','band_2_4_over_low_db','band'),('rms','rms_dbfs','rms'),('h1_h2','h1_h2_raw_db','h1')]:
                v=m.get(k,{}).get('median_db');summ['app_measured'][k]+=v is not None;app_common[short][0].append(p.p.median(vals[ref]));app_common[short][1].append(v)
    out={'clips':len(js),'fixed_windows':{k:metrics(py[k],res[k]) for k in py}}
    if args.app:
        out['app']={**summ,'wall_ms':{'median':float(np.median(summ['wall_ms'])),'max':float(max(summ['wall_ms']))},'clip_medians_different_support':{k:metrics(*app_common[k]) for k in py}}
    print(json.dumps(out,indent=2,allow_nan=False))
if __name__=='__main__':main()
