"""Selective local VQS sustained-vowel acquisition.
Source: Kunstuniversität Graz PHAIDRA o:126552 and o:127326, Public Domain Mark
1.0; Brandner et al. 2023 (doi:10.1109/ACCESS.2023.3260187).
Only published labelled individual non-song vowel exercises are selected.
Never fetch the complete archive or upload audio/labels. Output is local.
"""
import argparse
import concurrent.futures
import csv
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

URL="https://phaidra.kug.ac.at/api/object/o:126552/download"
LABELS="https://phaidra.kug.ac.at/api/object/o:127326/download"
SIZE=326799390
TAIL=131072
# Fixed balanced subset: 10 singers, 2 vowels, 2 common pitches, 3 target
# phonation conditions. First pitch is development; second is held out.
PITCHES={"c1_","e1_"}
VOWELS={"a","i"}
MODES={"breathy","normal","pressed"}


def curl(url,path,max_bytes,limits=None):
    args=["curl","-fLsS","--max-time","45","--max-filesize",str(max_bytes),"--remove-on-error","-o",str(path)]
    if limits is not None:
        lo,hi=limits;args+=["-D",str(path)+".headers","-H",f"Range: bytes={lo}-{hi}"]
    subprocess.run([*args,url],check=True)
    if limits is not None:
        h=Path(str(path)+".headers").read_text().lower()
        if f"content-range: bytes {lo}-{hi}/{SIZE}" not in h or path.stat().st_size!=hi-lo+1:
            raise ValueError("Unexpected range response; do not download entire archive")


def fetch(output):
    output.mkdir(parents=True,exist_ok=True)
    if any(output.iterdir()):
        raise ValueError("Output must be new or empty")
    curl(LABELS,output/"ratings.txt",200000)
    with (output/"ratings.txt").open(newline="") as f:
        rows=list(csv.DictReader(f))
    selected=[r for r in rows if r["req_pitches"] in PITCHES and r["req_vowel"] in VOWELS and r["req_vq"] in MODES]
    if len(selected)!=120 or len(set(r["singer"] for r in selected))!=10 or len(set(r["filenames"] for r in selected))!=120:
        raise ValueError("Expected balanced local subset of 120 rated vowels")
    if any(not re.fullmatch(r"(c1|e1)_(a|i)_(breathy|normal|pressed)_S(?:[1-9]|10)\.wav",r["filenames"]) for r in selected):
        raise ValueError("Unexpected filename")
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp);tail=tmp/"tail";curl(URL,tail,TAIL,(SIZE-TAIL,SIZE-1))
        sparse=tmp/"sparse.zip"
        with sparse.open("wb") as f:f.truncate(SIZE);f.seek(SIZE-TAIL);f.write(tail.read_bytes())
        with zipfile.ZipFile(sparse) as z:
            entries=z.infolist()
            if len(entries)!=1140:raise ValueError("Unexpected central directory")
            lookup={Path(i.filename).name:i for i in entries}
            if len(lookup)!=len(entries):raise ValueError("Duplicate basenames")
            ordered=sorted(entries,key=lambda i:i.header_offset)
            next_offset={i.filename:ordered[n+1].header_offset if n+1<len(ordered) else z.start_dir for n,i in enumerate(ordered)}
        jobs=[]
        for r in selected:
            i=lookup[r["filenames"]];lo=i.header_offset;hi=next_offset[i.filename]-1
            if not (0<=lo<=hi<SIZE and hi-lo+1<=1024*1024 and i.file_size<=1024*1024 and not i.is_dir()):
                raise ValueError("Unexpected member size or range")
            jobs.append((r["filenames"],i.filename,lo,hi))
        def get(job):
            name,member,lo,hi=job;chunk=tmp/name
            curl(URL,chunk,hi-lo+1,(lo,hi))
            return name,member,lo,chunk
        # A small number of concurrent range requests, no full-object fallback.
        # Sparse file is filled only with selected members, extraction verifies
        # the archive CRC; unselected data remains absent.
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            for name,member,lo,chunk in pool.map(get,jobs):
                with sparse.open("r+b") as f:f.seek(lo);f.write(chunk.read_bytes())
                with zipfile.ZipFile(sparse) as z:
                    data=z.read(member)
                (output/name).write_bytes(data)
                chunk.unlink()
        print(f"Selected {len(jobs)} files; fetched {sum(hi-lo+1 for _,_,lo,hi in jobs)+TAIL} archive bytes, not the full archive")


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("output",type=Path);a=p.parse_args();fetch(a.output)
