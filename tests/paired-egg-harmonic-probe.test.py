"""Known single-tone paired channels; independent unchanged EGG reference."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from scipy.io import wavfile

spec=importlib.util.spec_from_file_location("harmonic",Path(__file__).with_name("paired-egg-harmonic-probe.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
sr=24000;t=np.arange(sr*3)/sr;phase=2*np.pi*125*t
mic=.15*np.sin(phase)+.05*np.sin(3*phase)+.04*np.sin(5*phase)+.03*np.sin(7*phase)
egg=.5*np.tanh(4*np.sin(phase))
with TemporaryDirectory() as tmp:
    folder=Path(tmp);f=folder/"test.wav"
    wavfile.write(f,sr,np.column_stack((mic,egg)).astype(np.float32))
    report=p.create(f,folder)
    assert report["regions"]==1 and len(report["conditions"])==9
    refs={}
    signals={}
    for r in report["conditions"]:
        ref=np.genfromtxt(folder/(r["id"]+".csv"),delimiter=",",skip_header=1)
        valid=np.isfinite(ref[:,1]);assert valid.sum()>100
        assert np.mean(1200*np.abs(np.log2(ref[valid,1]/125)))<2
        rate,z=wavfile.read(folder/(r["id"]+".wav"))
        assert rate==sr and len(z)==round(1.6*sr) and np.isfinite(z).all() and np.max(np.abs(z))<=.900001
        refs[(r["band_harmonic"],r["weight"])]=ref
        signals[(r["band_harmonic"],r["weight"])]=z
    for k in (3,5,7):
        for w in (.85,.97):
            assert np.array_equal(refs[(k,0.)],refs[(k,w)],equal_nan=True)
        a,b=signals[(k,0.)],signals[(k,.85)]
        def ratio(z):
            core=z[round(.6*sr):round(1.0*sr)]
            f=np.fft.rfft(core)
            return abs(f[round(k*125*.4)])/abs(f[round(125*.4)])
        assert ratio(b)>5*ratio(a)
        # Outer unchanged signal, up to the explicitly applied digital gain.
        assert np.corrcoef(a[:round(.4*sr)],b[:round(.4*sr)])[0,1]>.999999
print("PASS paired EGG harmonic emphasis: fixed contact reference, isolated spectral change, unchanged outer acoustic waveform")
