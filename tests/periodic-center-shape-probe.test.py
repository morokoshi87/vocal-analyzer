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
assert v.reference_version("2.1.1")[0] == v.FILES
assert v.reference_version("2.2.0")[0]["LICENSE"] == v.FILES["LICENSE"]
assert v.reference_version("2.2.0")[0]["cycle_model.py"] != v.FILES["cycle_model.py"]
assert v.reference_version("2.2.0")[1] == "f4fcd15cd87a48d0e5e4852d78e1e0bd7160d9df"
try:
    v.reference_version("main")
    raise AssertionError("Unpinned reference version accepted")
except ValueError:
    pass
print('PASS independent periodic comparison: same-anchor mutual match, strict endpoints, no duplicate pairs, missing aggregate')

# The paired comparison keeps unavailable reference windows distinct from
# eligible windows with no cycles, preserves strict one-to-one support and
# only computes medians for >=3 strictly paired cycles of the same anchor.
pairedspec=importlib.util.spec_from_file_location("paired_compare",Path(__file__).with_name("paired-periodic-reference-compare.py"))
paired=importlib.util.module_from_spec(pairedspec);pairedspec.loader.exec_module(paired)
def cyc(t,rate=5,width=100,kind="peak"):
    return dict(kind=kind,start=t,end=t+.2,mid=t+.1,rate=rate,local=width)
q=[cyc(.3+i*.2) for i in range(3)]
z=[cyc(.301+i*.2,5.1,103) for i in range(3)]
same=paired.pair_summary(q,z,5)
assert same["available"]==1 and same["strict_matches"]==3 and same["matched_basis_windows"]==1
assert np.allclose(same["rate_errors"],.1) and np.allclose(same["local_width_errors"],3)
assert np.allclose(same["median_rate_errors"],.1) and np.allclose(same["median_local_width_errors"],3)
assert paired.pair_summary(q,None,5)["available"]==0
assert paired.pair_summary(q,[],5)["available"]==1
assert paired.pair_summary(q,[cyc(.3,kind="trough")],5)["strict_matches"]==0
assert paired.pair_summary(q,z[:2],5)["matched_basis_windows"]==0
acc={};paired.merge(acc,same);paired.merge(acc,paired.pair_summary(q,None,5))
assert acc["cases"]==2 and acc["available"]==1 and len(acc["rate_errors"])==3
print("PASS paired periodic reference: unavailable vs zero, strict pairs, correct aggregate denominator and per-anchor median")

# Common-cycle comparison: sharing a reference midpoint/endpoint pair is
# insufficient when two other series disagree with each other. The strict
# all-pairs condition prevents the apparent error of comparing different
# physiological cycles. Unavailable is never silently counted as zero.
ref=[cyc(.3),cyc(.5)]
left=[cyc(.28),cyc(.48)]
right=[cyc(.32),cyc(.52)]
rows,n=paired.common_cycles({"ref":ref,"left":left,"right":right},"ref",5)
assert n==2 and rows==[]
rows,n=paired.common_cycles({"ref":ref,"left":[cyc(.29),cyc(.49)],"right":[cyc(.31)]},"ref",5)
assert n==1 and len(rows)==1
assert paired.common_cycles({"ref":ref,"left":None},"ref",5)==(None,0)
assert paired.common_cycles({"ref":ref,"left":[]},"ref",5)==([],0)
measures={"egg_masked":([cyc(.3,width=100)],[cyc(.3,width=98)]),
          "mic":([cyc(.301,width=90)],[cyc(.302,width=95)])}
o=paired.common_summary(measures,["mic"],5)
assert o["all_endpoints_strict"]==1
assert o["mic:local:source_app"]==[-10] and o["mic:local:source_vs"]==[-3]
assert o["mic:local:algorithm_acoustic"]==[-5] and o["mic:local:algorithm_egg"]==[2]
assert o["mic:local:interaction"]==[-7] and o["mic:local:cross"]==[-8]
assert paired.signed_stats([-10,10])["mean"]==0 and paired.signed_stats([-10,10])["mae"]==10
print("PASS common-cycle paired factorial comparison: all-pair boundaries, missing, signed contrasts, no accuracy ranking")
# Peaks and troughs overlap in time and are not independent observations.
# Preserve each basis and its own >=3-cycle median; no pooling to meet quota.
def block(w):
    return [cyc(.3+i*.2,width=w) for i in range(3)]+[cyc(.4+i*.2,width=w,kind="trough") for i in range(2)]
o=paired.common_summary({"egg_masked":(block(100),block(98)),"mic":(block(90),block(95))},["mic"],5)
assert o["peak_cycles"]==3 and o["trough_cycles"]==2 and o["basis_windows_ge3"]==1
assert o["mic:local:source_app:median_peak"]==[-10] and o["mic:local:source_app:median_trough"]==[]
print("PASS common-cycle crest/trough independent median support")
# Fixed rate×injected-depth cells reuse the exact all-source matched set.
# Test aggregation without the external implementation/recordings.
old_app,old_vs=paired.v.app_cycles,paired.v.vs_cycles
try:
    paired.v.app_cycles=lambda x:x
    paired.v.vs_cycles=lambda f,*args:block(98)
    row={"rate":5.5,"extent":50,"guide_rate":5.5,"scope":[0,2],
         "sources":{key:{"frames":[{"f":220}],"app":block(100)} for key in ("egg_masked","egg_direct","mic_gain1")},
         "coverage":{}}
    rows=[row,dict(row,extent=300)]
    o=paired.run(rows,None,None,None)
    assert o["groups"]["5.5"]["common"]["all_sources"]["all_endpoints_strict"]==10
    assert set(o["width_cells"])=={"5.5:50","5.5:300"}
    assert all(q["all_endpoints_strict"]==5 and q["cases"]==1 for q in o["width_cells"].values())
finally:
    paired.v.app_cycles,paired.v.vs_cycles=old_app,old_vs
print("PASS independent depth cells reuse strict common-cycle denominator")

# A single comparison set must include all three algorithms and both
# physical observation routes, not separately selected best agreements.
audit_spec=importlib.util.spec_from_file_location("version_audit",Path(__file__).with_name("paired-periodic-version-audit.py"))
audit=importlib.util.module_from_spec(audit_spec);audit_spec.loader.exec_module(audit)
egg={"app":block(100),"vs21":block(98),"vs22":block(101)}
mic={"app":block(90),"vs21":block(95),"vs22":block(93)}
o=audit.common_version_summary(egg,{"mic":mic},5)
assert o["available"]==1 and o["all_endpoints_strict"]==5
assert o["peak_cycles"]==3 and o["trough_cycles"]==2 and o["basis_windows_ge3"]==1
assert o["mic:local:source_app"]==[-10]*5
assert o["mic:local:source_vs21"]==[-3]*5
assert o["mic:local:source_vs22"]==[-8]*5
assert o["mic:local:app_minus_vs21_acoustic"]==[-5]*5
assert o["mic:local:app_minus_vs22_acoustic"]==[-3]*5
assert o["mic:local:vs22_minus_vs21_egg"]==[3]*5
assert o["mic:local:vs22_minus_vs21_acoustic"]==[-2]*5
assert o["mic:local:source_vs22:median_peak"]==[-8]
assert o["mic:local:source_vs22:median_trough"]==[]
assert audit.common_version_summary(egg,{"mic":dict(mic,vs22=None)},5)["available"]==0
assert audit.common_version_summary(egg,{"mic":dict(mic,vs22=[])},5)["all_endpoints_strict"]==0
# Every endpoint must be close, even if independently close to the anchor.
out=audit.common_version_summary({"app":[cyc(.28)],"vs21":[cyc(.3)],"vs22":[cyc(.3)]},
    {"mic":{"app":[cyc(.32)],"vs21":[cyc(.3)],"vs22":[cyc(.3)]}},5)
assert out["all_anchor_strict"]==1 and out["all_endpoints_strict"]==0
# Per-source matching must not imply all-source matching; the additional
# missing stream is distinct from an eligible stream with no cycles.
assert audit.common_version_summary(egg,{"mic":mic,"unavailable":dict(mic,vs22=None)},5)["available"]==0
orig_app=audit.v.app_cycles
try:
    audit.v.app_cycles=lambda x:x
    row={"rate":5.5,"extent":50,"guide_rate":5.5,"scope":[0,2],"sources":{
        "egg_masked":{"app":egg["app"]},"mic":{"app":mic["app"]}}}
    a={"egg_masked":egg["vs21"],"mic":mic["vs21"]}
    b={"egg_masked":egg["vs22"],"mic":mic["vs22"]}
    result=audit.aggregate([row,dict(row,extent=300)],[a,a],[b,b])
    assert result["groups"]["5.5"]["all_sources"]["all_endpoints_strict"]==10
    assert result["groups"]["5.5"]["mic"]["mic:local:source_vs22"]["mean"]==-8
    assert all(x["all_endpoints_strict"]==5 for x in result["width_cells"].values())
    assert set(result["reference_versions"])=={"2.1.1","2.2.0"}
    try:
        audit.aggregate([row],[],[b])
        raise AssertionError("unequal rows accepted")
    except ValueError:pass
finally:
    audit.v.app_cycles=orig_app
print("PASS dual-reference common cycles: same 3 methods and 2 physical routes, missing vs zero, per-anchor median, signed differences, fixed groups")
