"""Optional local recorder-condition comparison (not a real device model).
Uses permitted isolated exercise WAVs only. Temporary derived audio is deleted.
Reports pooled differences, not recordings, per-note data or quality scores.
"""
import argparse
import json
from pathlib import Path
import statistics
import subprocess
import tempfile


def cli(paths):
    return json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('dynamic-reference-compare.cjs')),*map(str,paths)],text=True))


def ffmpeg(source, dest, *options):
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(source),*options,str(dest)],check=True)


def compare(orig, variant):
    metrics=['middle_minus_early_db','late_minus_middle_db','late_minus_early_db','p95_minus_p05_db']
    diffs={k:[] for k in metrics}
    joint=hold=missing=pitch_status_changed=pitch_native=pitch_variant=0
    for a,b in zip(orig,variant):
        ia={r['range']['start_s']:r for r in a['rows']};ib={r['range']['start_s']:r for r in b['rows']}
        missing+=len(ia.keys()^ib.keys())
        for key in ia.keys()&ib.keys():
            x,y=ia[key],ib[key]
            hold+=x['status']=='observed' and y['status']!='observed'
            for ph in ['early','middle','late']:
                p1=x['phase_pitch'][ph]['status']=='observed';p2=y['phase_pitch'][ph]['status']=='observed'
                pitch_status_changed+=p1!=p2;pitch_native+=p1;pitch_variant+=p2
            if not x['relative'] or not y['relative']:continue
            joint+=1
            for k in metrics:diffs[k].append(abs(x['relative'][k]-y['relative'][k]))
    return dict(joint=joint,native_observed_variant_held=hold,range_mismatch=missing,pitch_phase_status_changed=pitch_status_changed,
                pitch_phase_native_observed=pitch_native,pitch_phase_variant_observed=pitch_variant,
                differences_db={k:dict(mean_abs=statistics.mean(v),max_abs=max(v)) if v else None for k,v in diffs.items()})


def run(paths):
    orig=cli(paths);results={}
    with tempfile.TemporaryDirectory(prefix='va-dynamic-') as d:
        for transform in ['gain','opus','highpass']:
            files=[]
            for i,source in enumerate(paths):
                dest=Path(d)/(str(i)+'.wav')
                common=['-map','0:a:0']
                if transform=='opus':
                    enc=Path(d)/(str(i)+'.ogg')
                    ffmpeg(source,enc,*common,'-af','pan=mono|c0=c0','-c:a','libopus','-b:a','32k')
                    ffmpeg(enc,dest,'-c:a','pcm_f32le')
                    enc.unlink()
                else:
                    filt='volume=-12dB' if transform=='gain' else 'highpass=f=200'
                    ffmpeg(source,dest,*common,'-af','pan=mono|c0=c0,'+filt,'-c:a','pcm_f32le')
                files.append(dest)
            results[transform]=compare(orig,cli(files))
            for f in files:f.unlink()
    return results


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('wav',type=Path,nargs='+');args=p.parse_args()
    if any(not t.is_file() or t.suffix.lower()!='.wav' for t in args.wav):p.error('supply permitted local WAVs')
    print(json.dumps(run(args.wav),indent=2))
