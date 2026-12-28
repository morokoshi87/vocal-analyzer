"""Prepare fixed, lawful single-vowel C4 MIC collections from author-supplied
OSF archives, for private noncommercial research only (CC BY-NC-SA).
No downloaded data/derived PCM belongs in the public repository.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import zipfile
from xml.etree import ElementTree as ET
from scipy.io import wavfile

HASHES = {
    "nd": "d1652971a6b79f820c5a5037a7f73157dc2de351b6779687f67cf6ae0c014dd4",
    "olympus": "a34c93baf9b6d149b08c8be7551cee80a668a75c294be11da4b694aee5655902",
    "metadata": "0e36accbe4c45dcfe5119742adc4455d9b5766ad0ae352af9afcf0ee01ec238e",
}
MODES = {"breathy", "neutral", "flow", "pressed"}
VOWELS = {"A", "E", "I", "O", "U", "OE", "UE", "AE", "Y"}
T = "{urn:oasis:names:tc:opendocument:xmlns:table:1.0}"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def labels(path):
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read("content.xml"))
    table = root.find(".//" + T + "table")
    out = {}
    for r in table.findall(T + "table-row"):
        cells = []
        for c in r.findall(T + "table-cell"):
            value = "".join(c.itertext()).strip()
            cells.extend([value] * min(int(c.get(T + "number-columns-repeated", "1")), 9))
            if len(cells) >= 9:
                break
        if len(cells) < 4 or cells[1] != "C4":
            continue
        if not re.fullmatch(r"\d{4}", cells[0]) or cells[2] not in VOWELS or cells[3] not in MODES:
            continue
        if cells[0] in out:
            raise ValueError("Duplicate metadata identifier")
        out[cells[0]] = {"vowel": cells[2], "mode": cells[3], "nominal_note": cells[1]}
    return out


def prepare(nd, olympus, metadata, output):
    for key, p in [("nd", nd), ("olympus", olympus), ("metadata", metadata)]:
        if digest(p) != HASHES[key]:
            raise ValueError("Unexpected fixed source hash: " + key)
    if output.exists() and any(output.iterdir()):
        raise ValueError("Use an empty private output folder")
    output.mkdir(parents=True, exist_ok=True)
    source_labels = labels(metadata)
    files = []
    for device, path, expected in [("nd", nd, 52), ("olympus", olympus, 51)]:
        with zipfile.ZipFile(path) as archive:
            members = [m for m in archive.infolist()
                       if re.fullmatch(r"\d{4}\.wav", m.filename, re.I)]
            if len(members) != expected or len({m.filename.lower() for m in members}) != expected:
                raise ValueError("Unexpected C4 member list")
            for m in sorted(members, key=lambda m: m.filename.lower()):
                take = m.filename.split(".")[0]
                if take not in source_labels or m.file_size > 4_000_000:
                    raise ValueError("Missing isolated-vowel metadata or unexpected size")
                sr, x = wavfile.read(io.BytesIO(archive.read(m)))
                if sr != 44100 or x.dtype.name != "int16" or (device == "nd" and x.ndim != 1) or (device == "olympus" and (x.ndim != 2 or x.shape[1] != 2)):
                    raise ValueError("Unexpected recording format")
                # Same first-channel convention as the app. No downmix or
                # alignment: archive clips have different trimming.
                if x.ndim == 2:
                    x = x[:, 0]
                out = f"{device}-{take}.wav"
                wavfile.write(output / out, sr, x)
                files.append({"file": out, "device": device, "take": take, "duration_s": len(x) / sr,
                              "sha256": digest(output / out), **source_labels[take]})
    if len({x["take"] for x in files}) != 54 or sum(x["device"] == "nd" for x in files) != 52:
        raise ValueError("Unexpected paired collection")
    (output / "manifest.json").write_text(json.dumps({"source_hashes": HASHES, "files": files}, indent=2))
    return {"files": len(files), "takes": len({x["take"] for x in files}), "paired": len(files) - 54}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("nd", type=Path)
    p.add_argument("olympus", type=Path)
    p.add_argument("metadata", type=Path)
    p.add_argument("output", type=Path)
    a = p.parse_args()
    print(json.dumps(prepare(a.nd, a.olympus, a.metadata, a.output)))
