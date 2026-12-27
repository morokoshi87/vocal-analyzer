"""Same-exercise end-to-end pitch-band sensitivity to simulated recordings.
Input fixed local, authorized isolated vowels. Do not upload generated waves or
claim estimates represent true singing ability. Transformations are simulations.
"""
import argparse
import importlib.util
import json
import subprocess
import tempfile
from pathlib import Path
from scipy.io import wavfile
import numpy as np

def sibling(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

robust=sibling('phonation-recording-robustness-probe')
ranges=sibling('sustained-range-compare')
VARIANTS=('native','gain_minus_12','white_noise_25db','simulated_highpass_200','opus_32k','resample_48k')

def main(folder):
    files=sorted(folder.glob('*.wav'));reports={v:dict(clips=0,set_equal=0,added=0,removed=0,common=0,longest_error=[],voiced_delta=[],withheld_delta=[],inner_lost_native_supported=0,inner_lost_variant_supported=0) for v in VARIANTS[1:]}
    for i in range(0,len(files),4):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);names=[]
            for p in files[i:i+4]:
                x,sr=robust.timbre.read(p)
                with tempfile.TemporaryDirectory() as codec:
                    candidates={'native':(x,sr),**{n:(y,r) for n,y,r in robust.extra_variants(x,sr) if n in VARIANTS},**{n:(y,r) for n,y,r in robust.timbre.variants(p,x,sr,codec) if n in VARIANTS}}
                for name in VARIANTS:
                    y,r=candidates[name];dest=root/(p.stem+'--'+name+'.wav');wavfile.write(dest,int(r),np.asarray(y,dtype=np.float32));names.append(dest)
            rows=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('sustained-range-compare.cjs')),*map(str,names)],text=True))
            by_clip={}
            for row in rows:
                key,v=Path(row['file']).stem.rsplit('--',1);by_clip.setdefault(key,{})[v]=row['summary'][3] # ±50c, 1s; preset before data
            for conditions in by_clip.values():
                a=conditions['native'];qa=set(a['supported_notes']);a_notes={n['note_midi']:n for n in a['notes']}
                for v in VARIANTS[1:]:
                    b=conditions[v];qb=set(b['supported_notes']);b_notes={n['note_midi']:n for n in b['notes']};r=reports[v]
                    r['clips']+=1;r['set_equal']+=qa==qb;r['added']+=len(qb-qa);r['removed']+=len(qa-qb);r['common']+=len(qa&qb)
                    r['voiced_delta'].append(b['voiced_s']-a['voiced_s']);r['withheld_delta'].append(b['withheld_s']-a['withheld_s'])
                    for n in qa&qb:r['longest_error'].append(abs(a_notes[n]['longest']['duration_s']-b_notes[n]['longest']['duration_s']))
                    r['inner_lost_native_supported']+=sum(a_notes[n]['pitch_boundary_sensitive'] for n in qa-qb)
                    r['inner_lost_variant_supported']+=sum(b_notes[n]['pitch_boundary_sensitive'] for n in qb-qa)
    for r in reports.values():
        for key in ('voiced_delta','withheld_delta'):
            values=r[key];r[key]={'median_signed':float(np.median(values)),'p90_abs':float(np.quantile(np.abs(values),.9)),'max_abs':float(np.max(np.abs(values)))} if values else None
        r['longest_error']=ranges.stats(r['longest_error'])
    return {'configuration':{'tolerance_cent':50,'min_hold_s':1,'sensitivity':.005},'clips':len(files),'variants':reports}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('folder',type=Path);a=p.parse_args()
    print(json.dumps(main(a.folder),indent=2,allow_nan=False))
