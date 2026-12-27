"""Synthetic isolated tones validate the descriptor, not vocal labels."""
import importlib.util
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location("contrast",Path(__file__).with_name("phonation-acoustic-contrast-probe.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
sr=16000;t=np.arange(round(sr*.06))/sr
for f in (110,220,440,660):
 for ratio in (.2,.5,1.,2.):
  x=.1*(np.sin(2*np.pi*f*t+.33)+ratio*np.sin(4*np.pi*f*t+.14))
  value=p.raw_h1_h2(x,sr,f)
  assert value is not None and abs(value+20*np.log10(ratio))<.15,(f,ratio,value)
  assert abs(p.raw_h1_h2(x*.1,sr,f)-value)<1e-8
 assert p.raw_h1_h2(np.sin(2*np.pi*f*t),sr,f) is None
assert p.raw_h1_h2(np.zeros_like(t),sr,220) is None
assert p.raw_h1_h2(np.ones_like(t),sr,220) is None
# Same source, microphone-like high-pass changes the raw descriptor.
from scipy.signal import butter,sosfiltfilt
t2=np.arange(sr*2)/sr;x=.1*(np.sin(2*np.pi*110*t2)+.5*np.sin(2*np.pi*220*t2))
y=sosfiltfilt(butter(4,200,fs=sr,btype="highpass",output="sos"),x)
a=p.raw_h1_h2(x[sr:sr+len(t)],sr,110);b=p.raw_h1_h2(y[sr:sr+len(t)],sr,110)
assert a-b>10
print("PASS raw H1-H2: 16 known two-harmonic ratios, gain invariance and missing harmonic/constant controls")
