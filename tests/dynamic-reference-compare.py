"""Research-only comparison of JS recording level and independent Python RMS.
Assumes only separately permitted local exercise WAVs. Reports aggregates only.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import numpy as np
from scipy.io import wavfile
p=Path(__file__).with_name('dynamic-envelope-probe.py')
spec=importlib.util.spec_from_file_location('probe',p)
probe=importlib.util.module_from_spec(spec);spec.loader.exec_module(probe)

def compare(paths):
    records=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('dynamic-reference-compare.cjs')),*map(str,paths)],text=True))
    errors=[];clip=low=ok=0;phase_missing=0;allrows=0;dur=0
    for path,record in zip(paths,records):
        sr,w=wavfile.read(path);x=probe.convert(w);x=x[:,0] if x.ndim==2 else x
        assert sr==record['rate']
        dur+=record['duration']
        for row in record['rows']:
            allrows+=1
            a,b=row['range']['start_s'],row['range']['end_s']
            t,db,c=probe.envelope(x,sr,a,b)
            assert len(t)==row['windows']
            assert int(np.count_nonzero(c))==row['near_clip_windows']
            clip+=row['status']=='near_clip';low+=row['status']=='low_numeric_support';ok+=row['status']=='observed'
            phase_missing+=sum(v['status']!='observed' for v in row['phase_pitch'].values())
            if not row['relative']:continue
            ref=probe.summary(x,sr,a,b)
            for k,refkey in [('early','early'),('middle','middle'),('late','late')]:
                errors.append(abs(row['phase_level_dbfs'][k]['median_dbfs']-ref[refkey]))
            for k,refkey in [('middle_minus_early_db','rise'),('late_minus_middle_db','fall'),('p95_minus_p05_db','robust_span')]:
                errors.append(abs(row['relative'][k]-ref[refkey]))
    return dict(recordings=len(records),duration_s=dur,selected_windows=allrows,observed=ok,near_clip=clip,low_support=low,
                missing_pitch_phases=phase_missing,phase_count=3*allrows,comparable_values=len(errors),mean_abs_db=float(np.mean(errors)) if errors else None,max_abs_db=max(errors) if errors else None)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('wav',type=Path,nargs='+');arg=p.parse_args()
    print(json.dumps(compare(arg.wav),indent=2))
