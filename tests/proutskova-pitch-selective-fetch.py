"""Fixed isolated-vowel pitch holdout, author-supplied OSF CC BY-NC-SA.
Private noncommercial research only; no data/manifest in repository.
Only the ZIP central directory and 20 fixed members are requested.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile
from scipy.io import wavfile

URL = "https://osf.io/download/cwquj/"
SIZE = 1122682895
TAIL = 1048576
PITCHES = ("A3", "G4", "a4", "c5", "G5")
NAMES = tuple(f"cut/{p}_{v}_{m}.wav" for p in PITCHES
              for v in ("A", "O") for m in ("breathy", "neutral"))


def fetch_range(lo, hi, directory):
    if not 0 <= lo <= hi < SIZE or hi-lo+1 > TAIL:
        raise ValueError("Unexpected or excessive ZIP range")
    with tempfile.TemporaryDirectory(dir=directory) as d:
        hdr, data = Path(d)/"headers", Path(d)/"chunk"
        subprocess.run(["curl", "-fsSL", "--max-time", "45", "--max-filesize",
                        str(hi-lo+1), "--remove-on-error", "-D", str(hdr),
                        "-H", f"Range: bytes={lo}-{hi}", URL, "-o", str(data)],
                       check=True)
        validate_response(hdr.read_text(), lo, hi, data.stat().st_size)
        return lo, data.read_bytes()


def validate_response(headers, lo, hi, length):
    last = headers.strip().split("\n\n")[-1]
    if not re.search(r"^HTTP/\S+ 206\b", last) or not re.search(
            rf"^content-range:\s*bytes {lo}-{hi}/{SIZE}\s*$", last,
            re.I | re.M) or length != hi-lo+1:
        raise ValueError("Unexpected partial-content response")


def prepare(output):
    if output.exists() and any(output.iterdir()):
        raise ValueError("Expected empty private output")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        archive = Path(d)/"sparse.zip"
        lo, data = fetch_range(SIZE-TAIL, SIZE-1, d)
        with archive.open("wb") as f:
            f.seek(lo)
            f.write(data)
        with zipfile.ZipFile(archive) as z:
            entries = z.infolist()
            if len(entries) != 5105 or any(sum(e.filename == n for e in entries) != 1 for n in NAMES):
                raise ValueError("Unexpected archive inventory")
            chosen = [z.getinfo(n) for n in NAMES]
            if sum(e.compress_size for e in chosen) != 5961322 or any(
                    e.file_size > 500000 for e in chosen):
                raise ValueError("Unexpected fixed member sizes")
            offsets = sorted({*[e.header_offset for e in entries], SIZE-TAIL})
            ranges = []
            for entry in chosen:
                i = offsets.index(entry.header_offset)
                ranges.append((entry.header_offset, offsets[i+1]-1))
        with ThreadPoolExecutor(max_workers=6) as pool:
            chunks = list(pool.map(lambda r: fetch_range(*r, d), ranges))
        with archive.open("r+b") as f:
            for lo, data in chunks:
                f.seek(lo)
                f.write(data)
        records, verified = [], []
        with zipfile.ZipFile(archive) as z:
            for name in NAMES:
                data = z.read(name)  # validates CRC
                sr, x = wavfile.read(io.BytesIO(data))
                if sr != 96000 or x.dtype.name != "int32" or x.ndim != 1 or not 0.5 <= len(x)/sr <= 5:
                    raise ValueError(f"Unexpected PCM format: rate={sr}, dtype={x.dtype}, ndim={x.ndim}, duration={len(x)/sr}")
                fname = Path(name).name
                verified.append((fname, data))
                records.append({"file": fname, "sha256": hashlib.sha256(data).hexdigest(),
                                "sample_rate": sr, "duration_s": len(x)/sr})
        for fname, data in verified:
            (output/fname).write_bytes(data)
        (output/"manifest.json").write_text(json.dumps({"source": URL, "files": records}, indent=2))
    return {"files": len(records), "rates": sorted({r["sample_rate"] for r in records}),
            "duration_min": min(r["duration_s"] for r in records),
            "duration_max": max(r["duration_s"] for r in records)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    print(json.dumps(prepare(parser.parse_args().output)))
