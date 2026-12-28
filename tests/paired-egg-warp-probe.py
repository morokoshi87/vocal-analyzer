"""Create paired local acoustic/EGG FM diagnostics from an authorized stereo
recording of isolated vocal exercises. Ch0 microphone, ch1 EGG, same clock.
Both channels use exactly the same time map. Direct EGG references remain
selective period estimates, not exact instantaneous or perceived F0.
"""
import argparse
import csv
import hashlib
import importlib.util
import json
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt
from scipy.interpolate import CubicSpline


def sibling(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name+".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


egg, warp = sibling("egg-cycle-reference"), sibling("warped-vowel-probe")
BINS = [(75,110),(110,140),(140,180),(180,220),(220,280),(280,350)]
DURATION = 1.6
CONDITIONS = [(0,0)]+[(rate,extent) for rate in (8,10) for extent in (50,150,300)]
BALANCED = [(0,0)]+[(rate,extent) for rate in (4,5.5,6,8,10) for extent in (50,150,300)]


def select_bins(rows):
    ref = np.asarray(rows, float)
    n = 196 # 1.95 seconds on inclusive 10ms grid
    result = []
    for lo, hi in BINS:
        flag = np.isfinite(ref[:,1]) & (ref[:,1]>=lo) & (ref[:,1]<hi)
        for i in range(len(ref)-n+1):
            coverage = np.mean(flag[i:i+n])
            if coverage >= .90:
                result.append(dict(lo=lo,hi=hi,start_s=float(ref[i,0]),end_s=float(ref[i+n-1,0]),support=float(coverage)))
                break
    return result


def create(path, output, grid=CONDITIONS):
    sr, pcm = wavfile.read(path)
    if pcm.ndim!=2 or pcm.shape[1]!=2 or not 16000<=sr<=96000:
        raise ValueError("Expected synchronized stereo WAV, microphone then EGG")
    x = pcm.astype(float)
    if np.issubdtype(pcm.dtype, np.integer):
        x /= max(abs(np.iinfo(pcm.dtype).min), np.iinfo(pcm.dtype).max)
    if not np.isfinite(x).all():
        raise ValueError("Nonfinite input")
    rows = egg.egg_ac_mask(egg.reference(x[:,1],sr),x[:,1],sr)
    regions = select_bins(rows)
    t = np.arange(round(DURATION*sr))/sr
    # Identical bandlimiting and resampling in both channels; avoid altering
    # relative temporal positions or calibrating audio from the EGG signal.
    filtered = sosfiltfilt(butter(8, sr*.39, fs=sr, output="sos"),x,axis=0)
    interp = CubicSpline(np.arange(len(x))/sr, filtered, axis=0, extrapolate=False)
    conditions = []
    for region in regions:
        for rate, extent in grid:
            s,_ = warp.time_map(t,region["start_s"]+.1,rate,extent)
            if s[-1]>region["end_s"]-.1:
                raise ValueError("Insufficient selected support")
            paired=interp(s).astype(np.float32)
            if not np.isfinite(paired).all():
                raise ValueError("Nonfinite time transform")
            ident=f'{region["lo"]}-{region["hi"]}-{rate}-{extent}'
            wavfile.write(output/(ident+"-mic.wav"),sr,paired[:,0])
            # dEGG from transformed EGG, not from acoustic F0 nor imposed ratio.
            direct=egg.reference(paired[:,1],sr)
            core=[(tt,f) for tt,f in direct if .2<=tt<=1.4]
            masked=[(tt,f) for tt,f in egg.egg_ac_mask(direct,paired[:,1],sr) if .2<=tt<=1.4]
            for tag,ref in [('direct',core),('masked',masked)]:
                with (output/(ident+"-"+tag+".csv")).open("w",newline="") as file:
                    writer=csv.writer(file,lineterminator="\n");writer.writerow(["time_s","f0_hz"])
                    writer.writerows((tt,f if np.isfinite(f) else "") for tt,f in ref)
            conditions.append(dict(id=ident,rate=rate,extent=extent,region=region,
                direct=int(sum(np.isfinite(f) for _,f in core)),masked=int(sum(np.isfinite(f) for _,f in masked)),n=len(core)))
    return dict(duration_s=len(x)/sr,selected_regions=regions,conditions=conditions)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("wav",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--balanced", action="store_true", help="Fixed slower/threshold/fast research grid; default unchanged")
    a=p.parse_args()
    if not a.wav.is_file() or a.wav.suffix.lower()!=".wav":
        p.error("Input must be a local isolated exercise WAV")
    if a.output.exists() and any(a.output.iterdir()):
        p.error("Output must be new or empty")
    a.output.mkdir(parents=True,exist_ok=True)
    report=create(a.wav,a.output,BALANCED if a.balanced else CONDITIONS)
    if a.balanced:
        raw=a.wav.read_bytes()
        report["source_blob"]=hashlib.sha1(f"blob {len(raw)}\0".encode()+raw).hexdigest()
        report["artifacts"]={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(a.output.iterdir()) if p.is_file()}
    (a.output/"manifest.json").write_text(json.dumps(report,indent=2))
    print(json.dumps({"selected":report["selected_regions"],"conditions":len(report["conditions"])}))


if __name__=="__main__":
    main()
