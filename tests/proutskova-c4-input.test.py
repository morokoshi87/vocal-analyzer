"""The source loader has no network and only creates private first-channel WAVs."""
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import zipfile
import numpy as np
from scipy.io import wavfile

spec = importlib.util.spec_from_file_location("proutskova_c4_input", Path(__file__).with_name("proutskova-c4-input.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    nd, olympus, metadata = [root / n for n in ("nd.zip", "olympus.zip", "metadata.ods")]
    def make_zip(path, indices, stereo):
        x = np.arange(100, dtype=np.int16)
        if stereo:
            x = np.column_stack((x, -x))
        b = io.BytesIO()
        wavfile.write(b, 44100, x)
        with zipfile.ZipFile(path, "w") as z:
            for i in indices:
                z.writestr(f"{1800+i}.wav", b.getvalue())
            z.writestr("../unrelated.txt", b"not an isolated WAV")
    make_zip(nd, range(52), False)
    make_zip(olympus, range(3, 54), True)
    rows = "".join("<t:table-row>"+"".join(f"<t:table-cell>{v}</t:table-cell>" for v in (1800+i, "C4", "A", "neutral"))+"</t:table-row>" for i in range(54))
    xml = '<root xmlns:t="urn:oasis:names:tc:opendocument:xmlns:table:1.0"><t:table>'+rows+'</t:table></root>'
    with zipfile.ZipFile(metadata, "w") as z:
        z.writestr("content.xml", xml)
    assert len(mod.labels(metadata)) == 54
    try:
        mod.prepare(nd, olympus, metadata, root / "rejected")
    except ValueError as e:
        assert "source hash" in str(e)
    else:
        raise AssertionError("unexpected source accepted")
    assert not (root / "rejected").exists()
    # Only this synthetic test substitutes known fixture hashes.
    mod.HASHES = {key: mod.digest(p) for key, p in (("nd", nd), ("olympus", olympus), ("metadata", metadata))}
    out = root / "private"
    assert mod.prepare(nd, olympus, metadata, out) == {"files":103, "takes":54, "paired":49}
    manifest = json.loads((out / "manifest.json").read_text())
    assert len(manifest["files"]) == 103
    sr, x = wavfile.read(out / "olympus-1803.wav")
    assert sr == 44100 and np.array_equal(x, np.arange(100, dtype=np.int16))
    assert not (root / "unrelated.txt").exists()
    try:
        mod.prepare(nd, olympus, metadata, out)
    except ValueError as e:
        assert "empty private" in str(e)
    else:
        raise AssertionError("existing data overwritten")
print("PASS fixed C4 input: source hashes, metadata, safe named members, first channel, no overwrite")
