"""Private fixture for the whole-glide quick display, not a quality dataset.

Consumes the existing paired-egg-glide-probe.py --holdout output, exactly
48 known time transformations of one authorized original vowel recording.
Use only the isolated microphone WAVs, not the reference csvs or EGG audio.
No choice based on the app's result and no invented musical goal.
"""
import argparse
import json
import os
from pathlib import Path

def spec(folder):
    manifest=json.loads((folder/"manifest.json").read_text())
    cases=manifest.get("conditions",[])
    if len(cases)!=48:
        raise ValueError("Expected existing fixed 48-condition holdout probe")
    ids=set()
    records=[]
    for i,c in enumerate(cases,1):
        ident=c["id"];span=round(c["end_s"]-c["start_s"],2)
        if (ident in ids or Path(ident).name!=ident or c["kind"] not in ("interior_up","interior_down")
            or c["extent"] not in (85,235,430) or span not in (.18,.34) or c["duration_s"]!=1.6):
            raise ValueError("Unexpected condition")
        ids.add(ident)
        file=ident+"-mic.wav"
        if not (folder/file).is_file():
            raise ValueError("Missing microphone transform")
        records.append(dict(case_id=f"m{i:02}",singer_group="fonadyn-dev-1",source_group="fonadyn-origin-1",
          split="development",task="glide",stratum="boundary",focus_key="glide:width" if i%2 else "glide:time",
          context="同期音声の単独母音練習に既知の人工時間変換を加えた測定対照。自然な歌唱技法の正解ではなく、見本音は指定しない。録音全体の観測を考える。",
          target_note=None,intent=None,file=file,start_s=0,end_s=1.6,gain=1,compare_original=False,
          surface="quickGlide",reference_notes=None))
    return dict(schema="practice-feedback-material-spec-v1",records=records)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder",type=Path);p.add_argument("output",type=Path)
    a=p.parse_args();root=Path(__file__).resolve().parent.parent
    if any(q.resolve()==root or root in q.resolve().parents for q in (a.folder,a.output)):
        raise ValueError("Private paths outside repository only")
    os.umask(0o077)
    with a.output.open("x") as f:json.dump(spec(a.folder.resolve()),f,ensure_ascii=False,indent=2)
