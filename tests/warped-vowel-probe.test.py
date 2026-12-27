"""No downloaded data needed: verify selection/time-map/render on synthetic signals."""
import importlib.util
from pathlib import Path
import numpy as np
import parselmouth

spec = importlib.util.spec_from_file_location("warp", Path(__file__).with_name("warped-vowel-probe.py"))
w = importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
t = np.arange(0, 4, w.STEP)
base = np.full_like(t, 1200*np.log2(220))
r = np.array([base, base+1])
selected = w.select_region(t, r)
assert selected and selected[2]["start_s"] == 0
r[:, 20] = np.nan
fresh = w.select_region(t, r)
assert fresh and fresh[2]["start_s"] > t[20]
r[1] += 20
assert w.select_region(t, r) is None
r = np.array([base + np.linspace(0,70,len(t))]*2)
assert w.select_region(t, r) is None
assert w.select_region(t, np.array([base]*2), duration=1.6)
# Derivative, monotonicity, identical zero modulation map.
t = np.arange(0, 2.5, 1/48000)
for rate, extent in w.RATE_EXTENT:
    m, ratio = w.time_map(t, 1, rate, extent)
    assert abs(m[0]-1)<1e-12 and (np.diff(m)>0).all()
    assert np.max(np.abs(np.diff(m)*48000-(ratio[:-1]+ratio[1:])/2))<1e-8
    if rate==0:
        assert np.max(np.abs(m-(1+t)))<1e-10
# Full source selection/render from independently generated 220 Hz sine.
sr = 48000
source = parselmouth.Sound(.25*np.sin(2*np.pi*220*(np.arange(4*sr)+.5)/sr), sampling_frequency=sr)
times, refs = w.source_reference(source)
region = w.select_region(times, refs)
assert region and abs(region[2]["median_hz"]-220)<.5
for rate, extent, dur in [(0,0,2.5),(8,150,2.5),(10,300,2.5),(10,300,1.6),(10,300,.7)]:
    local = w.select_region(times, refs, dur)
    sample_rate,x,q = w.render(source,local,rate,extent,duration=dur)
    assert sample_rate==sr and len(x)==round(dur*sr)
    assert np.isfinite(x).all() and np.max(np.abs(x))<.3
    # Period lengths from zero crossings independent of the estimator used to
    # choose the source. Compare midpoint against analytic imposed frequency.
    i = np.flatnonzero((x[:-1]<0)&(x[1:]>=0))
    crossings = (i-x[i]/(x[i+1]-x[i]))/sr
    mids = (crossings[:-1]+crossings[1:])/2
    f=1/np.diff(crossings)
    exact = 220*2**((extent/2*np.sin(2*np.pi*rate*mids+w.PHASE))/1200)
    error = 1200*np.abs(np.log2(f/exact))
    assert np.max(error[(mids>.2)&(mids<dur-.2)])<1.5
    assert q["duration_s"]==dur and len(q["time_s"])==len(q["imposed_cent"])
print("PASS warped vowel: fixed selection, no unvoiced bridge, time derivative, independent zero-crossing reference, both durations")
