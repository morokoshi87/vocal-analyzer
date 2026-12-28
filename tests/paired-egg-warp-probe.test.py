"""Independent synthetic paired-channel exercise; no external sound needed."""
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from scipy.io import wavfile

spec=importlib.util.spec_from_file_location("paired",Path(__file__).with_name("paired-egg-warp-probe.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
t=np.arange(0,4.6,.01)
rows=list(zip(t,np.where(t<2.3,125.,150.)))
regions=p.select_bins(rows)
assert [(r["lo"],r["hi"]) for r in regions]==[(110,140),(140,180)]
assert all(r["support"]>=.9 for r in regions)
assert p.select_bins(list(zip(t,np.full_like(t,np.nan))))==[]
sr=24000;t=np.arange(sr*3)/sr;phase=2*np.pi*125*t
mic=.2*np.sin(phase)+.08*np.sin(phase*2)
egg=.5*np.tanh(4*np.sin(phase))
with TemporaryDirectory() as tmp:
    folder=Path(tmp)
    f=folder/"test.wav";wavfile.write(f,sr,np.column_stack((mic,egg)).astype(np.float32))
    report=p.create(f,folder)
    json.dumps(report)
    assert len(report["selected_regions"])==1 and len(report["conditions"])==7
    for r in report["conditions"]:
        ref=np.genfromtxt(folder/(r["id"]+"-direct.csv"),delimiter=",",skip_header=1)
        valid=np.isfinite(ref[:,1]);assert valid.sum()>90
        exact=125*2**((r["extent"]/2*np.sin(2*np.pi*r["rate"]*ref[valid,0]+p.warp.PHASE))/1200)
        assert np.mean(1200*np.abs(np.log2(ref[valid,1]/exact))) < 10
        assert r["masked"]<=r["direct"]<=r["n"]
print("PASS synchronized paired warp: fixed independent bins, shared time map, direct physical-period diagnostic on known synthetic channels")
assert len(p.BALANCED)==16 and p.BALANCED[0]==(0,0)
assert set(p.BALANCED[1:])==set((r,w) for r in (4,5.5,6,8,10) for w in (50,150,300))

# Batch invokes the exact existing Praat analysis for every file/setting,
# preserves first-channel convention, zero rows, timestamps and query order.
import csv,io,subprocess,sys
with TemporaryDirectory() as tmp:
    f=Path(tmp)/"stereo.wav"
    wavfile.write(f,sr,np.column_stack((mic,egg)).astype(np.float32))
    queries=[{"wav":str(f),"floor":60,"ceiling":1600},{"wav":str(f),"floor":90,"ceiling":800}]
    scripts=Path(__file__).parent
    rows=json.loads(subprocess.check_output([sys.executable,str(scripts/"praat-reference-batch.py")],input=json.dumps(queries),text=True))
    for query,actual in zip(queries,rows):
        one=subprocess.check_output([sys.executable,str(scripts/"praat-reference.py"),query["wav"],"--floor",str(query["floor"]),"--ceiling",str(query["ceiling"])],text=True,stderr=subprocess.DEVNULL)
        expected=[[float(x) for x in line] for line in list(csv.reader(io.StringIO(one)))[1:]]
        assert actual==expected
        assert abs(np.median([q[1] for q in actual if q[1]>0])-125)<1
    batchspec=importlib.util.spec_from_file_location("batch",scripts/"praat-reference-batch.py")
    batch=importlib.util.module_from_spec(batchspec);batchspec.loader.exec_module(batch)
    for invalid in ([],queries*129,[dict(queries[0],floor=2000)],[dict(queries[0],wav=str(f)+"missing")]):
        try:batch.run(invalid)
        except ValueError:pass
        else:raise AssertionError("Invalid batch query accepted")
print("PASS batched reference exact CSV equality, fixed query order, first channel and invalid inputs")
