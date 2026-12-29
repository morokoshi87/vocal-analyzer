#!/usr/bin/env python3
"""Fetch only five fixed CC BY-NC isolated overtone exercises, never demos,
arpeggios, scales, melodies, or full dataset archives. Local research only.
Pullen (2025), https://doi.org/10.5281/zenodo.17812972."""
import argparse
import hashlib
import urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

COMMIT = "5eef259ab4a68a71a6ea8c6183eac42ed84768af"
BASE = f"https://huggingface.co/datasets/Harmonic-Frontier-Audio/Overtone_Singing_Preview/resolve/{COMMIT}/Audio/"
PREFIX = "HFA_OvertoneSinging_Sustain_"
FILES = {
    PREFIX+"A3_Interval_h5toh6.wav": (5214319, "5f608f469dd06fc1c0a626c7f3f02f0ce44392a653e439437ca36e6cf5c9d901"),
    PREFIX+"B3_Interval_h4toh5.wav": (4680790, "95752d770bb4710c3bfeba6e561cf9e6e2e4dc3b885f3eba8658826e483e4343"),
    PREFIX+"Bflat3_Interval_h6toh7.wav": (4700530, "dbb59c53e71dfc281ae6a191d5f850a7f370904c2925c90f92a555deb1f12278"),
    PREFIX+"G3_Interval_h6toh7.wav": (4640851, "f835f62bfe88f06a0eec3a0ab595a84d806bd872f5598922a0c1ac13b0a38cec"),
    PREFIX+"D4_Glissando_h3toh8.wav": (4433290, "e0974c63e45c303b0d03f13ee2d088a74fdf956abeea756d56ccdb0a237a16f7"),
}

def verified(data, name):
    size, expected = FILES[name]
    if len(data) != size or hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Isolated exercise hash/size mismatch")
    return data

def fixed_inputs(directory):
    directory = Path(directory)
    if {p.name for p in directory.glob("*.wav")} != set(FILES):
        raise ValueError("Expected only five fixed isolated exercises")
    files = []
    for name in sorted(FILES):
        source = directory / name
        verified(source.read_bytes(), name)
        files.append(str(source.resolve()))
    return files

def fetch(directory):
    directory = Path(directory).resolve()
    repo = Path(__file__).resolve().parents[1]
    if directory == repo or repo in directory.parents:
        raise ValueError("Keep licensed raw audio outside the repository")
    directory.mkdir(parents=True, exist_ok=True)
    def one(name):
        dest = directory / name
        if dest.exists():
            verified(dest.read_bytes(), name)
        else:
            with urllib.request.urlopen(BASE+name, timeout=60) as response:
                data = verified(response.read(FILES[name][0]+1), name)
            dest.write_bytes(data)
    with ThreadPoolExecutor(max_workers=3) as executor:
        list(executor.map(one, FILES))
    fixed_inputs(directory)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory")
    args = parser.parse_args()
    fetch(args.directory)
    print("Verified five fixed isolated exercises; local non-commercial research only.")
