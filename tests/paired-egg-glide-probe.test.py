"""Known paired synthetic signal, no external sound or natural singing truth."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from scipy.io import wavfile

spec=importlib.util.spec_from_file_location("glide",Path(__file__).with_name("paired-egg-glide-probe.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
sr=24000;t=np.arange(round(1.6*sr))/sr
for extent in (150,300):
    for duration in (.12,.28):
        for kind in ("leading","trailing","interior_up","interior_down"):
            s,meta=p.glide_map(t,.1,extent,duration,kind)
            assert np.all(np.diff(s)>0)
            exact=2**(meta["sign"]*extent*(.5-.5*np.cos(np.pi*np.clip((t-meta["start_s"])/duration,0,1))-.5)/1200)
            assert np.max(np.abs(np.gradient(s,1/sr)-exact))<.00001
t=np.arange(sr*3)/sr;phase=2*np.pi*125*t
mic=.2*np.sin(phase)+.08*np.sin(phase*2);egg=.5*np.tanh(4*np.sin(phase))
with TemporaryDirectory() as tmp:
    folder=Path(tmp);f=folder/"test.wav";wavfile.write(f,sr,np.column_stack((mic,egg)).astype(np.float32))
    report=p.create(f,folder)
    assert len(report["selected_regions"])==1 and len(report["conditions"])==16
    for r in report["conditions"]:
        ref=np.genfromtxt(folder/(r["id"]+"-direct.csv"),delimiter=",",skip_header=1)
        valid=np.isfinite(ref[:,1]);assert valid.sum()>100
        progress=.5-.5*np.cos(np.pi*np.clip((ref[valid,0]-r["start_s"])/(r["end_s"]-r["start_s"]),0,1))
        exact=125*2**(r["sign"]*r["extent"]*(progress-.5)/1200)
        assert np.mean(1200*np.abs(np.log2(ref[valid,1]/exact))) < 10
        assert r["masked"]<=r["direct"]<=r["n"]
with TemporaryDirectory() as tmp:
    folder=Path(tmp);f=folder/"test.wav";wavfile.write(f,sr,np.column_stack((mic,egg)).astype(np.float32))
    report=p.create(f,folder,holdout=True)
    assert len(report["conditions"])==12
    assert {r["extent"] for r in report["conditions"]}=={85,235,430}
    assert all(r["kind"] in ("interior_up","interior_down") for r in report["conditions"])
print("PASS synchronized glide probe: common analytic time map, direct physical reference")
