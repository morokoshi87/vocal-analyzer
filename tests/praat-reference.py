"""Optional local Praat estimate exporter. Input: local WAV; output: numeric CSV."""
import argparse
import csv
import math
from pathlib import Path
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path)
    parser.add_argument("--step", type=float, default=.01)
    parser.add_argument("--floor", type=float, default=60)
    parser.add_argument("--ceiling", type=float, default=1600)
    args = parser.parse_args()
    if not all(math.isfinite(x) and x > 0 for x in (args.step, args.floor, args.ceiling)) or args.floor >= args.ceiling:
        parser.error("Invalid pitch settings")
    if not args.wav.is_file() or args.wav.suffix.lower() != ".wav":
        parser.error("Input must be a local WAV file")
    import parselmouth
    sound = parselmouth.Sound(str(args.wav))
    # Same first-channel convention as reanalyze.cjs, not a stereo mixture.
    if sound.n_channels > 1:
        sound = parselmouth.Sound(sound.values[0], sampling_frequency=sound.sampling_frequency, start_time=sound.xmin)
    pitch = sound.to_pitch_ac(time_step=args.step, pitch_floor=args.floor, pitch_ceiling=args.ceiling)
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["time_s", "f0_hz"])
    for time, hz in zip(pitch.xs(), pitch.selected_array["frequency"]):
        writer.writerow([float(time), float(hz)])
    print(f"Parselmouth {parselmouth.__version__}; Praat {parselmouth.PRAAT_VERSION}; "
          f"step={args.step} floor={args.floor} ceiling={args.ceiling}; estimate, not ground truth", file=sys.stderr)


if __name__ == "__main__":
    main()
