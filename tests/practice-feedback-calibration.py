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

def generate_interval(source, replication=False, quick=False, gap=.3):
    records=[]
    for i,n in enumerate(range(5,9) if replication else range(1,5),1):
        for boundary in (False,True):
            # Fixed ascending and descending elementary intervals, same
            # original source group for all variants. Not a natural glide.
            descending=n%2==0
            a,b=("e1","c1") if descending else ("c1","e1")
            na,nb=("E4","C4") if descending else ("C4","E4")
            first,second=(f"{v}_a_normal_S{n}.wav" for v in (a,b))
            start,end=centered(source/first,1.5)
            start2,end2=centered(source/second,1.5)
            records.append(dict(case_id=f"i{i+4*boundary:02}",singer_group=f"vqs-{n}",source_group=f"vqs-origin-{n}",
                split="development",task="interval",stratum="boundary" if boundary else "representative",
                focus_key="interval:spacing" if quick or n%2 else "interval:second",
                context="同じ歌手が別々に収録した指定音の母音aを、固定中央区間と無音で連結した測定対照。各音の高さと間隔を別々に考え、滑らかな移動や上手さは評価しない。",
                target_note=na,intent=None,file=first,start_s=start,end_s=end,gain=1,compare_original=False,
                second_file=second,second_start_s=start2,second_end_s=end2,second_target_note=nb,second_gain=.02 if boundary else 1,
                gap_s=gap,phase="whole",**({"surface":"quickInterval"} if quick else {})))
    records.extend([dict(case_id="i09",repeat_of="i01"),dict(case_id="i10",repeat_of="i06")])
    return dict(schema="practice-feedback-material-spec-v1",records=records)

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

def generate_quick_periodic(source):
    records=[]
    def add(cid,singer,origin,path,note,context,focus,gain=1):
        meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-protocol_whitelist","file,pipe","-select_streams","a:0","-show_entries","stream=duration","-of","json",str(source/path)],text=True))
        duration=float(meta["streams"][0]["duration"])
        if not .5<=duration<=15:raise ValueError("Unexpected isolated exercise duration")
        records.append(dict(case_id=cid,singer_group=singer,source_group=origin,split="development",task="periodic",stratum="boundary",
            focus_key="periodic:crest_"+focus,context=context,target_note=None,intent=None,file=path,start_s=0,end_s=duration,gain=gain,
            compare_original=False,surface="quickPeriodic",reference_note=note))
    # Fixed full isolated vowels, independent of candidate selection.
    for n in range(1,9):
        for prefix,note,focus in (("c1","C4","rate"),("e1","E4","width")):
            file=f"vqs-{'a' if n<=4 else 'b'}/{prefix}_a_normal_S{n}.wav"
            common=(f"vqs-{n}",f"vqs-origin-{n}",file,note,
                "元の課題は指定音の通常声質の持続母音a。揺れの種類や意図は指定されていない。単独の録音を聞き、次の練習に役立つ観測と保留を考える。",focus)
            add(f"p{len(records)+1:02}",*common)
    for n in range(1,5):
        add(f"p{len(records)+1:02}",f"vqs-{n}",f"vqs-origin-{n}",f"vqs-a/c1_a_normal_S{n}.wav","C4",
            "元の課題は指定音の通常声質の持続母音a。揺れの種類や意図は指定されていない。単独の録音を聞き、次の練習に役立つ観測と保留を考える。","rate",.02)
    for filename,blob,label,_,focus in F2:
        file="vocalset/"+filename
        if subprocess.check_output(["git","hash-object",str(source/file)],text=True).strip()!=blob:raise ValueError("Unexpected official exercise")
        add(f"p{len(records)+1:02}","vocalset-dev-1",f"vocalset-origin-{filename.split('.')[0].replace('(','').replace(')','')}",file,None,
            "元の課題は"+label+"。一つの持続音ではない場合も含む。意図した揺れの確認と助言の保留を分ける。",focus.split("_")[-1])
    records.extend(dict(case_id=f"p{25+i:02}",repeat_of=f"p{n:02}") for i,n in enumerate([1,8,18,24]))
    return dict(schema="practice-feedback-material-spec-v1",records=records)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("source",type=Path);p.add_argument("output",type=Path);g=p.add_mutually_exclusive_group();g.add_argument("--quick",action="store_true",help="Only four isolated VQS sources; review initial simple screen");g.add_argument("--quick-periodic",action="store_true",help="Whole isolated vowel/official basic-exercise controls for simple periodic screen");g.add_argument("--interval",action="store_true",help="Eight isolated VQS notes; separated elementary interval control");g.add_argument("--interval-replication",action="store_true",help="Same protocol, four additional previously available VQS singers");p.add_argument("--quick-interval-surface",action="store_true");p.add_argument("--gap",type=float,choices=(.3,.6),default=.3);a=p.parse_args()
    if (a.quick_interval_surface or a.gap!=.3) and not (a.interval or a.interval_replication):p.error("Interval options require an interval mode")
    # Do not write the case map into the public repository.
    root=Path(__file__).resolve().parent.parent
    if a.source.resolve()==root or a.output.resolve()==root or root in a.output.resolve().parents or root in a.source.resolve().parents:raise ValueError("Use a private directory outside repository")
    os.umask(0o077)
    with a.output.open("x") as f:json.dump(generate_quick_periodic(a.source.resolve()) if a.quick_periodic else generate_interval(a.source.resolve(),a.interval_replication,a.quick_interval_surface,a.gap) if a.interval or a.interval_replication else generate(a.source.resolve(),a.quick),f,ensure_ascii=False,indent=2)
