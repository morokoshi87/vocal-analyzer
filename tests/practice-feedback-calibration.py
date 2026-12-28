"""Prepare a PRIVATE calibration spec for lawful, isolated vowel/scale files.
No download, ratings, scores, source names or audio in public output.
VQS S1–S4 /a/, C4, normal (Public Domain Mark 1.0) and VocalSet F2
official illustrative non-song tasks (CC BY4.0, fixed blob references below).
This is development calibration, NOT an independent held-out evaluation.
"""
import argparse
import json
import os
import subprocess
from pathlib import Path

F2 = (
    ("f2_scales_vibrato_a(1).wav", "ba919c8a6da035d780cd3a36d2aed3c2e8bd6493", "ビブラートの音階", "representative", "periodic:crest_rate"),
    ("f2_long_trill_a.wav", "2dad83f87ac6bed8d1957c91d8fb0bff179361ae", "トリルの持続母音", "boundary", "periodic:crest_width"),
    ("f2_long_trillo_a.wav", "260b5ea8bc2e457d618785561054a37b29d186fb", "トリッロの持続母音", "boundary", "periodic:trough_rate"),
    ("f2_scales_straight_e.wav", "adfc175b465b06a63c33a9981667445ac0b0e762", "揺らさない音階", "boundary", "periodic:trough_width"),
)

def centered(p, seconds):
    value=json.loads(subprocess.check_output(["ffprobe","-v","error","-protocol_whitelist","file,pipe","-select_streams","a:0","-show_entries","stream=duration","-of","json",str(p)],text=True))
    d=float(value["streams"][0]["duration"])
    if d<seconds: raise ValueError("Fixed calibration window unavailable")
    # Fixed midpoint from decoded container length, never from app F0.
    start=round((d-seconds)/2,3)
    return start,start+seconds

def generate(source, quick=False):
    records=[]
    def add(cid,singer,origin,task,stratum,focus,context,filename,seconds,target=None,intent=None,gain=1,compare=False):
        p=source/filename
        if not p.is_file():raise ValueError("Missing fixed calibration source")
        start,end=centered(p,seconds)
        records.append(dict(case_id=cid,singer_group=singer,source_group=origin,split="development",
            task=task,stratum=stratum,focus_key=focus,context=context,target_note=target,intent=intent,
            file=filename,start_s=start,end_s=end,gain=gain,compare_original=compare,**({"surface":"quick"} if quick else {})))
    for n in range(1,5):
        filename=f"c1_a_normal_S{n}.wav"
        prompt="元の指定課題はC4の通常声質の母音aの持続音。録音内で次の1音の練習に役立つ項目を考える。声質そのものの優劣を判定しない。"
        focus="target:center" if n%2 else "target:width"
        common=(f"vqs-{n}",f"vqs-origin-{n}","target")
        add(f"c{n:02}",*common,"representative",focus,prompt,filename,1.5,"C4","direct" if quick else "steady")
        add(f"c{n+4:02}",*common,"boundary",focus,prompt,filename,1.5,"C4","direct" if quick else "steady",.02,not quick)
    if quick:
        records.extend([dict(case_id="c09",repeat_of="c01"),dict(case_id="c10",repeat_of="c06")])
        return dict(schema="practice-feedback-material-spec-v1",records=records)
    for n,(filename,blob,label,stratum,focus) in enumerate(F2,9):
        p=source/filename
        if subprocess.check_output(["git","hash-object",str(p)],text=True).strip()!=blob:raise ValueError("Unexpected official vowel/exercise file")
        add(f"c{n:02}","vocalset-dev-1",f"vocalset-origin-{n}","periodic",stratum,focus,
            "元の課題は"+label+"。収録された揺れを聞き、次の練習に役立つ項目や保留を考える。数値で上手さを決めない。",filename,4)
    records.extend([dict(case_id="c13",repeat_of="c01"),dict(case_id="c14",repeat_of="c10")])
    return dict(schema="practice-feedback-material-spec-v1",records=records)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("source",type=Path);p.add_argument("output",type=Path);p.add_argument("--quick",action="store_true",help="Only four isolated VQS sources; review initial simple screen");a=p.parse_args()
    # Do not write the case map into the public repository.
    root=Path(__file__).resolve().parent.parent
    if a.source.resolve()==root or a.output.resolve()==root or root in a.output.resolve().parents or root in a.source.resolve().parents:raise ValueError("Use a private directory outside repository")
    os.umask(0o077)
    with a.output.open("x") as f:json.dump(generate(a.source.resolve(),a.quick),f,ensure_ascii=False,indent=2)
