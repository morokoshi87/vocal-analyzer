"""Aggregate paired local study; independent implementation on the EGG and
acoustic time series. Both are selective observations, not singing quality."""
import importlib.util
import json
from pathlib import Path
import sys
import numpy as np

spec=importlib.util.spec_from_file_location("vibratoscope_reference",Path(__file__).with_name("vibratoscope-reference-compare.py"))
v=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)


def pair_summary(a,b,rate):
    out=dict(cases=1,available=0,a_cycles=0,b_cycles=0,center_matches=0,strict_matches=0,
             matched_basis_windows=0,rate_errors=[],local_width_errors=[],median_rate_errors=[],median_local_width_errors=[])
    if a is None or b is None:
        return out
    out.update(available=1,a_cycles=len(a),b_cycles=len(b))
    pairs=v.mutual(a,b,min(.045,.3/rate))
    strict=v.strict_pairs(pairs,rate)
    out.update(center_matches=len(pairs),strict_matches=len(strict))
    for x,y in strict:
        out["rate_errors"].append(abs(x["rate"]-y["rate"]))
        out["local_width_errors"].append(abs(x["local"]-y["local"]))
    for kind in ("peak","trough"):
        q=[(x,y) for x,y in strict if x["kind"]==kind]
        if len(q)<3: continue
        out["matched_basis_windows"]+=1
        for field,k in (("rate","median_rate_errors"),("local","median_local_width_errors")):
            out[k].append(abs(float(np.median([x[field] for x,y in q]))-float(np.median([y[field] for x,y in q]))))
    return out


def merge(target,summary):
    for key,value in summary.items():
        if isinstance(value,list):target.setdefault(key,[]).extend(value)
        else:target[key]=target.get(key,0)+value


def run(rows,core,cm,filters):
    groups={}
    for row in rows:
        group=groups.setdefault(str(row["rate"]),dict(windows=0,support={},comparisons={},coverage={}))
        group["windows"]+=1
        rate=row["guide_rate"]
        measures={}
        for name,s in row["sources"].items():
            a=v.within(v.app_cycles(s["app"]),row["scope"])
            raw=v.vs_cycles(s["frames"],core,cm,filters)
            b=None if raw is None else v.within(raw,row["scope"])
            measures[name]=(a,b)
            merge(group["support"].setdefault(name,{}),dict(frames=len(s["frames"]),
                supported_frames=sum(bool(p.get("f") and p["f"]>0) and not p.get("recovered",False) for p in s["frames"]),
                app_cycles=len(a),vs_eligible=int(b is not None),vs_cycles=0 if b is None else len(b),
                app_ge3=int(len(a)>=3),vs_ge3=int(b is not None and len(b)>=3)))
        for name,coverage in row["coverage"].items():merge(group["coverage"].setdefault(name,{}),coverage)
        direct,masked=measures["egg_direct"],measures["egg_masked"]
        pairs={"egg_app_direct_vs_masked":(direct[0],masked[0]),"egg_vs_direct_vs_masked":(direct[1],masked[1]),
               "egg_app_vs_independent":masked}
        for name,(a,b) in measures.items():
            if name.startswith("egg_"):continue
            pairs.update({name+"_app_vs_egg_app":(a,masked[0]),name+"_independent_vs_egg_independent":(b,masked[1]),
                         name+"_app_vs_egg_independent":(a,masked[1]),name+"_same_input_app_vs_independent":(a,b)})
        for key,(a,b) in pairs.items():
            merge(group["comparisons"].setdefault(key,{}),pair_summary(a,b,rate))
    for group in groups.values():
        for x in group["comparisons"].values():
            for k,value in x.items():
                if isinstance(value,list):x[k]=v.stats(value)
    return dict(scope="Fixed 0.2–1.4 s input, 0.3–1.3 s complete cycles; one original voice, artificial time warps, no quality ground truth",
                groups=groups)


if __name__=="__main__":
    if len(sys.argv)!=2:raise ValueError("Pinned local VibratoScope source directory required")
    print(json.dumps(run(json.load(sys.stdin),*v.import_reference(sys.argv[1])),allow_nan=False))
