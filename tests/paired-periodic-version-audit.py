"""Common-cycle three-implementation comparison on fixed isolated MIC/EGG.
Two pinned reference versions are evaluated in separate local processes.
Only aggregate metrics go to stdout in the public CLI; the small worker
protocol goes through local pipes, never an external service or artifact.
"""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import numpy as np

spec=importlib.util.spec_from_file_location("paired_reference",Path(__file__).with_name("paired-periodic-reference-compare.py"))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
v=p.v
METHODS=("app","vs21","vs22")
PROPS=("rate","local")


def common_version_summary(egg, sources, rate):
    """Use identical cycles for all 3 methods and every requested source."""
    series={f"egg_{method}":egg[method] for method in METHODS}
    for name,measures in sources.items():
        series.update({f"{name}_{method}":measures[method] for method in METHODS})
    matched,anchor_matched=p.common_cycles(series,"egg_vs22",rate)
    out=dict(cases=1,available=int(matched is not None),reference_cycles=0,
        all_anchor_strict=anchor_matched,all_endpoints_strict=0,peak_cycles=0,trough_cycles=0,basis_windows_ge3=0)
    deltas=("source_app","source_vs21","source_vs22","app_minus_vs21_acoustic","app_minus_vs22_acoustic",
        "app_minus_vs21_egg","app_minus_vs22_egg","vs22_minus_vs21_acoustic","vs22_minus_vs21_egg")
    for name in sources:
        for prop in PROPS:
            for kind in deltas:
                for suffix in ("",":median_peak",":median_trough"):
                    out[f"{name}:{prop}:{kind}"+suffix]=[]
    if matched is None:return out
    out.update(reference_cycles=len(series["egg_vs22"]),all_endpoints_strict=len(matched),
        peak_cycles=sum(r["egg_vs22"]["kind"]=="peak" for r in matched),
        trough_cycles=sum(r["egg_vs22"]["kind"]=="trough" for r in matched),
        basis_windows_ge3=sum(sum(r["egg_vs22"]["kind"]==k for r in matched)>=3 for k in ("peak","trough")))
    by_basis={}
    for row in matched:
        for name in sources:
            for prop in PROPS:
                ea,e1,e2=(row[f"egg_{m}"][prop] for m in METHODS)
                a,b,c=(row[f"{name}_{m}"][prop] for m in METHODS)
                values=(a-ea,b-e1,c-e2,a-b,a-c,ea-e1,ea-e2,c-b,e2-e1)
                for kind,value in zip(deltas,values):
                    key=f"{name}:{prop}:{kind}"
                    out[key].append(value)
                    by_basis.setdefault((key,row["egg_vs22"]["kind"]),[]).append(value)
    for (key,kind),values in by_basis.items():
        if len(values)>=3:out[key+":median_"+kind].append(float(np.median(values)))
    return out


def cycle_rows(rows,reference,version):
    core,cm,filters=v.import_reference(reference,version)
    out=[]
    for row in rows:
        measured={}
        for name,s in row["sources"].items():
            cycles=v.vs_cycles(s["frames"],core,cm,filters)
            measured[name]=None if cycles is None else v.within(cycles,row["scope"])
        out.append(measured)
    return out


def worker(rows,root,version):
    # A fresh process per version prevents Python's module cache or path
    # order from silently loading the other version.
    proc=subprocess.run([sys.executable,str(Path(__file__).resolve()),"--worker",str(root),version],
        input=json.dumps(rows,allow_nan=False),text=True,capture_output=True,timeout=90,check=True)
    data=json.loads(proc.stdout)
    if data["version"]!=version or data["commit"]!=v.reference_version(version)[1] or len(data["cycles"])!=len(rows):
        raise ValueError("Unexpected fixed local comparison worker")
    return data["cycles"]


def aggregate(rows,old,new):
    if not len(rows)==len(old)==len(new):raise ValueError("Unequal reference rows")
    groups={};cells={}
    for row,r21,r22 in zip(rows,old,new):
        if set(row["sources"])!=set(r21) or set(row["sources"])!=set(r22):
            raise ValueError("Unequal reference conditions")
        measures={name:{"app":v.within(v.app_cycles(s["app"]),row["scope"]),"vs21":r21[name],"vs22":r22[name]}
            for name,s in row["sources"].items()}
        egg=measures["egg_masked"]
        acoustic={name:m for name,m in measures.items() if not name.startswith("egg_")}
        group=groups.setdefault(str(row["rate"]),{})
        for name,m in acoustic.items():
            p.merge(group.setdefault(name,{}),common_version_summary(egg,{name:m},row["guide_rate"]))
        common=common_version_summary(egg,acoustic,row["guide_rate"])
        p.merge(group.setdefault("all_sources",{}),common)
        p.merge(cells.setdefault(f'{row["rate"]}:{row["extent"]}',{}),common)
    def summarize(obj):
        return {k:p.signed_stats(a) if isinstance(a,list) else a for k,a in obj.items()}
    return dict(scope="Fixed common anchor and all-pairs endpoints; same original vowel and artificial transformations; no quality truth",
        reference_versions={version:v.reference_version(version)[1] for version in ("2.1.1","2.2.0")},
        groups={rate:{name:summarize(data) for name,data in group.items()} for rate,group in groups.items()},
        width_cells={key:summarize(data) for key,data in cells.items()})


if __name__=="__main__":
    args=sys.argv[1:]
    rows=json.load(sys.stdin)
    if len(args)==3 and args[0]=="--worker":
        _,root,version=args
        # Private pipe protocol only. No waveforms or F0 are emitted.
        result=dict(version=version,commit=v.reference_version(version)[1],cycles=cycle_rows(rows,root,version))
    elif len(args)==2:
        result=aggregate(rows,worker(rows,args[0],"2.1.1"),worker(rows,args[1],"2.2.0"))
    else:raise ValueError("Two pinned reference source directories required")
    print(json.dumps(result,allow_nan=False))
