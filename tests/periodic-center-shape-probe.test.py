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

# Compare same-anchor cycles one-to-one. Identical midpoint alone does not
# establish equal cycle boundaries. No external code/data needed for this unit.
refspec = importlib.util.spec_from_file_location('vscompare', Path(__file__).with_name('vibratoscope-reference-compare.py'))
v = importlib.util.module_from_spec(refspec)
refspec.loader.exec_module(v)
a = dict(kind="peak",start=.2,end=.4,mid=.3)
b = dict(kind="peak",start=.16,end=.44,mid=.3)
c = dict(kind="peak",start=.201,end=.403,mid=.302)
other = dict(kind="trough",start=.2,end=.4,mid=.3)
assert len(v.mutual([a],[b],.04)) == 1
assert v.strict_pairs(v.mutual([a],[b],.04),5) == []
assert v.strict_pairs(v.mutual([a],[c],.04),5) == [(a,c)]
assert v.mutual([a],[other],.04) == []
assert v.mutual([a,c],[a],.04) == [(a,a)]
assert v.stats([]) is None and v.stats([1,2,3])['mae'] == 2
print('PASS independent periodic comparison: same-anchor mutual match, strict endpoints, no duplicate pairs, missing aggregate')
