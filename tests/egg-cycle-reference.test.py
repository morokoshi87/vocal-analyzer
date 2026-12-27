"""Regression tests for the optional physical-reference diagnostic."""
import importlib.util
from pathlib import Path
import numpy as np

p = Path(__file__).with_name('egg-cycle-reference.py')
spec = importlib.util.spec_from_file_location('egg_cycle_reference', p)
egg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(egg)

sr = 48000
t = np.arange(sr * 3) / sr
cases, max_mae, max_error = 0, 0., 0.
for base in [80, 110, 220, 350]:
    for rate in [4, 8, 10]:
        f = base * 2**(100*np.sin(2*np.pi*rate*t+.3)/1200)
        phase = 2*np.pi*np.cumsum(f)/sr
        x = .7*np.tanh(4*(np.sin(phase)+.15*np.cos(2*phase)))+.1*np.sin(.8*np.pi*t)
        rows = egg.reference(x, sr)
        q = [(tt, ff) for tt, ff in rows if .2 <= tt <= 2.8 and np.isfinite(ff)]
        error = np.array([abs(1200*np.log2(ff/(base*2**(100*np.sin(2*np.pi*rate*tt+.3)/1200)))) for tt, ff in q])
        assert len(q) >= 250
        assert np.mean(error) < 6, (base, rate, float(np.mean(error)))
        assert np.max(error) < 13
        cases += 1
        max_mae = max(max_mae, float(np.mean(error)))
        max_error = max(max_error, float(np.max(error)))

assert not any(np.isfinite(f) for _, f in egg.reference(np.zeros_like(t), sr))
x = np.tanh(4*np.sin(2*np.pi*180*t))
# Optional RAPT data is an explicit broad voicing gate, not source of the
# returned frequency. A grossly inconsistent reference cannot overwrite EGG.
rapt = [[180., 1., 0., .9] for _ in range(300)]
masked = [r.copy() for r in rapt]
for i in range(100, 150):
    masked[i][0] = 0
    masked[i][1] = 0
rows = egg.reference(x, sr, masked)
assert all(not np.isfinite(f) for tt, f in rows if 1.05 < tt < 1.45)
assert sum(np.isfinite(f) for _, f in rows) > 200
wrong = [[360., 1., 0., .9] for _ in range(300)]
assert not any(np.isfinite(f) for _, f in egg.reference(x, sr, wrong))
# Dropout is not bridged. Very low-amplitude portions are intentionally
# treated as unsupported rather than filled from the provided RAPT.
x[(t > 1.1) & (t < 1.4)] = 0
rows = egg.reference(x, sr, rapt)
assert all(not np.isfinite(f) for tt, f in rows if 1.15 < tt < 1.35)
print(f'PASS dEGG cycle reference: {cases} known FM shapes; max mean abs {max_mae:.3f}c, max {max_error:.3f}c; unknown mask/dropout/no forced F0')
