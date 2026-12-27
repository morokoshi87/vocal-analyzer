"""Deterministic checks of research-only centre-shape diagnostic."""
import importlib.util
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location('shape', Path(__file__).with_name('periodic-center-shape-probe.py'))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
t = np.arange(0, 1.201, .01)
x = t-.6
rate = 4
f = 440 * 2 ** ((125 + 20*x + 100*np.sin(2*np.pi*rate*x) +
                  35*np.cos(4*np.pi*rate*x))/1200)
a = p.fit(t,f,0,1.2,rate,2)
assert p.supported(a)
assert abs(a['center']-125) < 1e-7 and abs(a['slope']-20) < 1e-7
assert p.fit(t,np.full_like(t,440),0,1.2,rate,1) is None
missing=f.copy();missing[34]=0
assert p.fit(t,missing,0,1.2,rate,1) is None
assert p.fit(np.delete(t,[34,35,36]),np.delete(f,[34,35,36]),0,1.2,rate,1) is None
assert p.fit(t,f,0,.5,rate,1) is None
jump=f.copy();jump[34] *= 2
assert p.fit(t,jump,0,1.2,rate,1) is None
r=p.synthetic()
assert sum(v['cases'] for v in r.values())==320
assert r['asymmetric-2nd']['first_midrange']['max_abs']>30
assert r['variable-rate-depth']['second_center']['max_abs']>5
assert p.describe([])['mean_abs'] is None
print('PASS shape diagnostic: known harmonic center/slope, no flat/gap/jump/short support, 320 shapes, nonstationary counterexamples')
