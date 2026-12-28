"""Private local batch of the existing Praat reference operation.
Input and output stay in the parent process's local pipes, no upload.
The single-file CLI and batch use the identical first-channel estimate."""
import importlib.util
import json
from pathlib import Path
import sys

spec=importlib.util.spec_from_file_location("praat_reference",Path(__file__).with_name("praat-reference.py"))
p=importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


def run(queries):
    if not isinstance(queries,list) or not 1<=len(queries)<=256:
        raise ValueError("Expected a nonempty bounded list of local WAV queries")
    rows=[]
    for q in queries:
        if not isinstance(q,dict) or set(q)!={"wav","floor","ceiling"} or not isinstance(q["wav"],str) or not all(type(q[k]) in (int,float) for k in ("floor","ceiling")):
            raise ValueError("Invalid local Praat query")
        rows.append(p.estimate(q["wav"],floor=q["floor"],ceiling=q["ceiling"]))
    return rows


if __name__=="__main__":
    print(json.dumps(run(json.load(sys.stdin)),allow_nan=False))
