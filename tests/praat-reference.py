"""Optional local Praat estimate exporter. Input: local WAV; output: numeric CSV."""
import argparse
import csv
import math
from pathlib import Path
import sys


def estimate(wav, step=.01, floor=60, ceiling=1600):
    if not all(math.isfinite(x) and x > 0 for x in (step, floor, ceiling)) or floor >= ceiling:
        raise ValueError("Invalid pitch settings")
    wav=Path(wav)
    if not wav.is_file() or wav.suffix.lower() != ".wav":
        raise ValueError("Input must be a local WAV file")
    import parselmouth
    sound=parselmouth.Sound(str(wav))
    # Same first-channel convention as reanalyze.cjs, not a stereo mixture.
    if sound.n_channels > 1:
        sound=parselmouth.Sound(sound.values[0],sampling_frequency=sound.sampling_frequency,start_time=sound.xmin)
    pitch=sound.to_pitch_ac(time_step=step,pitch_floor=floor,pitch_ceiling=ceiling)
    return [(float(t),float(hz)) for t,hz in zip(pitch.xs(),pitch.selected_array["frequency"])]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav",type=Path)
    parser.add_argument("--step",type=float,default=.01)
    parser.add_argument("--floor",type=float,default=60)
    parser.add_argument("--ceiling",type=float,default=1600)
    args=parser.parse_args()
    try:
        rows=estimate(args.wav,args.step,args.floor,args.ceiling)
    except ValueError as e:
        parser.error(str(e))
    import parselmouth
    writer=csv.writer(sys.stdout,lineterminator="\n")
    writer.writerow(["time_s","f0_hz"])
    writer.writerows(rows)
    print(f"Parselmouth {parselmouth.__version__}; Praat {parselmouth.PRAAT_VERSION}; "
          f"step={args.step} floor={args.floor} ceiling={args.ceiling}; estimate, not ground truth", file=sys.stderr)


if __name__ == "__main__":
    main()
