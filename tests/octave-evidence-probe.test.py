import importlib.util
from pathlib import Path
import numpy as np

spec=importlib.util.spec_from_file_location("probe",Path(__file__).with_name("octave-evidence-probe.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
sr=12000
t=np.arange(sr)/sr
rng=np.random.default_rng(0x6148ab)
for f in [43,55,73,100,180,270,400]:
    high=np.sin(2*np.pi*2*f*t+.2)
    low=np.sin(2*np.pi*f*t+.4)
    # Known equal-frequency series, not actual vocal fold behavior.
    one=p.local_evidence(high,sr,.5,f)
    assert one["long_corr"]>.995 and one["half_corr"]>.995 and one["odd_energy_fraction"]<.001,one
    two=p.local_evidence(low,sr,.5,f)
    assert two["long_corr"]>.995 and two["half_corr"]<-.99 and two["odd_energy_fraction"]>.999,two
    mix=p.local_evidence(high+.4*low+.001*rng.standard_normal(len(t)),sr,.5,f)
    assert abs(mix["odd_energy_fraction"]-(.16/1.16))<.008,mix
    assert abs(mix["half_corr"]-(1-.16)/(1+.16))<.03,mix
    assert mix["long_corr"]>.99
    assert p.local_evidence(high,sr,.001,f) is None
assert p.local_evidence(np.zeros(sr),sr,.5,50) is None
assert p.octave_pair(50,100) and not p.octave_pair(50,80)
assert p.aligned(np.array([.1,.11,.12]),np.array([100,110,120]),.112)==110
assert p.aligned(np.array([.1,.11,.12]),np.array([100,110,120]),.14) is None
print("Octave waveform evidence: pure upper/lower, known mixtures, edge, silence and alignment checks passed")
# Independent amplitude/phase varied signals at frequency estimates offset
# by up to 30 cents, and an explicit nonperiodic control. These tests verify
# the acoustic measurements rather than inventing a pitch-perception label.
for f in [47,83,155,330]:
    for delta in [-30,30]:
        a=.1+.3*rng.random()
        wave=.14*(np.sin(2*np.pi*2*f*t+rng.uniform(0,6.28))+
                  a*np.sin(2*np.pi*f*t+rng.uniform(0,6.28)))+.001*rng.standard_normal(len(t))
        out=p.local_evidence(wave,sr,.5,f*2**(delta/1200))
        assert out["long_corr"]>.98,out
        assert abs(out["odd_energy_fraction"]-a*a/(1+a*a))<.015,out
        assert abs(1200*np.log2(out["lower_hz"]/f))<=6,out
noise=p.local_evidence(rng.normal(0,.02,len(t)),sr,.5,70)
assert noise["long_corr"]<.35,noise
print("Offset estimates, noisy mixtures and noise-only correlation checks passed")
