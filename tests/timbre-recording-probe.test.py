"""Optional local NumPy/Praat regression for recording-condition diagnostic."""
import importlib.util
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location("probe", Path(__file__).with_name("timbre-recording-probe.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
sr = 48000
t = np.arange(int(.3 * sr)) / sr
x = .1*np.sin(2*np.pi*1000*t) + .01*np.sin(2*np.pi*3000*t) + .005*np.sin(2*np.pi*6000*t)
a = p.measure(x, sr)
b = p.measure(x*.25, sr)
assert abs(a["band_2_4_over_low_db"] + 20) < .001
assert abs(a["band_4_8_over_low_db"] - 10*np.log10(.005**2/(.1**2+.01**2))) < .001
assert abs(b["rms_dbfs"]-a["rms_dbfs"]-20*np.log10(.25)) < 1e-8
for k in ("band_2_4_over_low_db", "band_4_8_over_low_db", "cpps_db"):
    assert abs(b[k]-a[k]) < .02, (k,a[k],b[k])
y, rate = p.block_average(x,sr)
assert rate == 12000 and len(y) == len(x)//4
assert p.measure(y,rate)["band_4_8_over_low_db"] is None
assert all(v is None for v in p.measure(np.zeros_like(x),sr).values())
for invalid in [np.array([1.]), np.full(len(x),np.nan)]:
    try:
        p.measure(invalid,sr)
    except ValueError:
        pass
    else:
        raise AssertionError("invalid accepted")
print("Timbre recording probe: spectral ratios, gain, missing bandwidth, silence and input checks passed")
