#!/usr/bin/env python3
"""Assert-based self-check for TalentGage branding assets.
ponytail: checks file headers and basic metadata only; does not validate full raster rendering.
"""
from pathlib import Path
import struct
import xml.etree.ElementTree as ET

branding_dir = Path(__file__).resolve().parent

# Check SVGs
svg_files = [
    ("talentgage-symbol.svg", "0 0 256 256"),
    ("talentgage-symbol-mono.svg", "0 0 256 256"),
    ("talentgage-symbol-dark.svg", "0 0 256 256"),
    ("talentgage-wordmark.svg", "0 0 860 256"),
    ("talentgage-wordmark-mono.svg", "0 0 860 256"),
    ("talentgage-wordmark-dark.svg", "0 0 860 256"),
]

for filename, expected_viewbox in svg_files:
    file_path = branding_dir / filename
    assert file_path.is_file(), f"Missing SVG: {filename}"
    root = ET.parse(file_path).getroot()
    assert root.attrib.get("viewBox") == expected_viewbox, f"Wrong viewBox in {filename}"
    assert root.find("{http://www.w3.org/2000/svg}title") is not None, f"Missing title in {filename}"
    assert len(root.findall(".//{http://www.w3.org/2000/svg}script")) == 0, f"Script tag found in {filename}"

# Check PNGs
png_files = [
    ("talentgage-symbol-256.png", (256, 256)),
    ("talentgage-symbol-512.png", (512, 512)),
    ("talentgage-wordmark.png", (860, 256)),
]

for filename, (expected_w, expected_h) in png_files:
    file_path = branding_dir / filename
    assert file_path.is_file(), f"Missing PNG: {filename}"
    data = file_path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"Invalid PNG magic in {filename}"
    w, h = struct.unpack(">II", data[16:24])
    assert (w, h) == (expected_w, expected_h), f"Wrong PNG dimensions in {filename}: {(w, h)}"

# Check ICO
ico_path = branding_dir / "talentgage.ico"
assert ico_path.is_file(), "Missing talentgage.ico"
ico_data = ico_path.read_bytes()
reserved, image_type, count = struct.unpack("<HHH", ico_data[:6])
assert (reserved, image_type) == (0, 1), "Invalid ICO header"
assert count == 6, f"Expected 6 icon frames in ICO, got {count}"

# Check ICNS
icns_path = branding_dir / "talentgage.icns"
assert icns_path.is_file(), "Missing talentgage.icns"
icns_data = icns_path.read_bytes()
assert icns_data[:4] == b"icns", "Invalid ICNS magic"
total_len = struct.unpack(">I", icns_data[4:8])[0]
assert total_len == len(icns_data), f"ICNS length header mismatch: {total_len} vs {len(icns_data)}"

print("OK: all 6 SVGs, 3 PNGs, ICO, and ICNS verified.")
