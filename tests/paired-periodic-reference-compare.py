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


def common_cycles(series, anchor_name, rate):
    """Every sequence has a mutual strict match to the SAME reference cycle.
    Additionally reject the set if any pair of endpoints exceeds tolerance.
    None means unavailable input, [] means eligible but no joint cycle."""
    if any(seq is None for seq in series.values()):
        return None, 0
    anchor=series[anchor_name]
    maps={name:{id(ref):x for x,ref in v.strict_pairs(v.mutual(seq,anchor,min(.045,.3/rate)),rate)}
          for name,seq in series.items() if name!=anchor_name}
    matched=[ref for ref in anchor if all(id(ref) in m for m in maps.values())]
    tolerance=min(.025,.2/rate)
    out=[]
    for ref in matched:
        row={anchor_name:ref,**{name:m[id(ref)] for name,m in maps.items()}}
        if all(max(x[side] for x in row.values())-min(x[side] for x in row.values())<=tolerance
               for side in ("start","end")):
            out.append(row)
    return out,len(matched)


def common_summary(measures, names, rate):
    series={"egg_app":measures["egg_masked"][0],"egg_vs":measures["egg_masked"][1]}
    for name in names:
        series[name+"_app"],series[name+"_vs"]=measures[name]
    out=dict(cases=1,available=0,reference_cycles=0,all_reference_strict=0,all_endpoints_strict=0,peak_cycles=0,trough_cycles=0,basis_windows_ge3=0)
    metrics=("source_app","source_vs","algorithm_acoustic","algorithm_egg","cross","interaction")
    for name in names:
        for prop in ("rate","local"):
            for m in metrics:
                for suffix in ("",":median_peak",":median_trough"):
                    out[f"{name}:{prop}:{m}"+suffix]=[]
    matched,n=common_cycles(series,"egg_vs",rate)
    if matched is None: return out
    out.update(available=1,reference_cycles=len(series["egg_vs"]),all_reference_strict=n,all_endpoints_strict=len(matched),
               peak_cycles=sum(r["egg_vs"]["kind"]=="peak" for r in matched),
               trough_cycles=sum(r["egg_vs"]["kind"]=="trough" for r in matched),
               basis_windows_ge3=sum(sum(r["egg_vs"]["kind"]==k for r in matched)>=3 for k in ("peak","trough")))
    by_basis={}
    for r in matched:
        for name in names:
            for prop in ("rate","local"):
                ea,ev,ma,mv=(r[k][prop] for k in ("egg_app","egg_vs",name+"_app",name+"_vs"))
                values=(ma-ea,mv-ev,ma-mv,ea-ev,ma-ev,(ma-ea)-(mv-ev))
                for k,value in zip(metrics,values):
                    key=f"{name}:{prop}:{k}"
                    out[key].append(value)
                    by_basis.setdefault((key,r["egg_vs"]["kind"]),[]).append(value)
    for (key,kind),values in by_basis.items():
        if len(values)>=3:out[key+":median_"+kind].append(float(np.median(values)))
    return out


def signed_stats(values):
    if not values:return None
    a=np.asarray(values,dtype=float)
    return dict(n=len(a),mean=float(a.mean()),mae=float(np.abs(a).mean()),
                p90_abs=float(np.quantile(np.abs(a),.9)),max_abs=float(np.abs(a).max()))


def merge(target,summary):
    for key,value in summary.items():
        if isinstance(value,list):target.setdefault(key,[]).extend(value)
        else:target[key]=target.get(key,0)+value


def run(rows,core,cm,filters):
    groups={}
    width_cells={}
    for row in rows:
        group=groups.setdefault(str(row["rate"]),dict(windows=0,support={},comparisons={},coverage={},common={}))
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
        names=[name for name in measures if not name.startswith("egg_")]
        for name in names:
            merge(group["common"].setdefault(name,{}),common_summary(measures,[name],rate))
        shared=common_summary(measures,names,rate)
        merge(group["common"].setdefault("all_sources",{}),shared)
        # Predeclared injected depth cells are diagnostic conditions, not
        # a claim of the true observed EGG width or a quality grouping.
        merge(width_cells.setdefault(f'{row["rate"]}:{row["extent"]}',{}),shared)
    for group in groups.values():
        for x in group["comparisons"].values():
            for k,value in x.items():
                if isinstance(value,list):x[k]=v.stats(value)
        for x in group["common"].values():
            for k,value in x.items():
                if isinstance(value,list):x[k]=signed_stats(value)
    for x in width_cells.values():
        for k,value in x.items():
            if isinstance(value,list):x[k]=signed_stats(value)
    return dict(scope="Fixed 0.2–1.4 s input, 0.3–1.3 s complete cycles; one original voice, artificial time warps, no quality ground truth",
                groups=groups,width_cells=width_cells)


if __name__=="__main__":
    if len(sys.argv) not in (2,3):raise ValueError("Pinned local VibratoScope source directory [version] required")
    version=sys.argv[2] if len(sys.argv)==3 else "2.1.1"
    _,commit=v.reference_version(version)
    result=run(json.load(sys.stdin),*v.import_reference(sys.argv[1],version))
    result["tool"]=f"VibratoScope v{version} {commit}"
    print(json.dumps(result,allow_nan=False))
