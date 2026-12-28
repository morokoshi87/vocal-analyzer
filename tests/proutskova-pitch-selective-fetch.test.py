"""No network/audio in this test; range and fixed inventory guards."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("fixed", Path(__file__).with_name("proutskova-pitch-selective-fetch.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
assert len(m.NAMES) == len(set(m.NAMES)) == 20
assert m.NAMES[0] == "cut/A3_A_breathy.wav"
assert m.NAMES[-1] == "cut/G5_O_neutral.wav"
assert "cut/a4_A_neutral.wav" in m.NAMES and "cut/A4_A_neutral.wav" not in m.NAMES
lo, hi = m.SIZE-100, m.SIZE-1
hdr = f"HTTP/2 302\nlocation: https://example.invalid\n\nHTTP/2 206\nContent-Range: bytes {lo}-{hi}/{m.SIZE}\n\n"
m.validate_response(hdr, lo, hi, 100)
for bad, length in [(hdr.replace("206", "200"), 100),
                    (hdr.replace(str(lo), str(lo-1)), 100),
                    (hdr.replace(str(m.SIZE), str(m.SIZE+1)), 100),
                    (hdr, 99)]:
    try:
        m.validate_response(bad, lo, hi, length)
    except ValueError:
        pass
    else:
        raise AssertionError("Accepted incorrect range")
print("PASS fixed vowel-only ZIP selection and exact HTTP response guards")
