"""Development-only PDF extraction. Requires Poppler; shipped app does not.
Run from project root: python3 scripts/extract_source.py
PDF and rendered page images remain primary evidence, not generated CSV.
"""
from pathlib import Path
import csv
import re
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data/raw'
PDF = RAW / 'BPS3200-provinsi_jawa_barat_dalam_angka_2026.pdf'
BBOX = RAW / 'table_3_2_17_bbox.html'
subprocess.run(['pdftotext', '-bbox', '-f', '219', '-l', '221', str(PDF), str(BBOX)], check=True)
pages = [e for e in ET.parse(BBOX).getroot().iter() if e.tag.endswith('page')]
assert len(pages) == 3
indicators = ['pencari_kerja', 'lowongan', 'penempatan']
rows = []
for page_index, page in enumerate(pages):
    words = list(page)
    numeric = [w for w in words if re.fullmatch(r'\d+(?:\.\d{3})*', w.text or '')
               and 198 < float(w.attrib['xMin']) < 365
               and 200 < float(w.attrib['yMin']) < 500]
    ys = sorted({round(float(w.attrib['yMin']), 2) for w in numeric})
    assert len(numeric) == 84 and len(ys) == 28, (page_index, len(numeric), len(ys))
    for row_index, y in enumerate(ys):
        cells = sorted([w for w in numeric if abs(float(w.attrib['yMin']) - y) < .05],
                       key=lambda w: float(w.attrib['xMin']))
        assert len(cells) == 3
        name_words = sorted([w for w in words if float(w.attrib['xMin']) < 180
                             and abs(float(w.attrib['yMin']) - y) < .05],
                            key=lambda w: float(w.attrib['xMin']))
        name = ' '.join(w.text for w in name_words)
        assert name and not any(c.isdigit() for c in name), name
        kind = 'Kabupaten' if row_index < 18 else 'Kota' if row_index < 27 else 'Provinsi'
        for sex, cell in zip(['L', 'P', 'Total'], cells):
            rows.append(dict(source_page=219 + page_index, printed_page=163 + page_index,
                             source_row=row_index + 1, tipe_wilayah=kind, nama_wilayah=name,
                             indikator=indicators[page_index], jenis_kelamin=sex,
                             nilai_asli=cell.text, nilai=int(cell.text.replace('.', ''))))
assert len(rows) == 252
for index in range(28):
    assert len({r['nama_wilayah'] for r in rows if r['source_row'] == index + 1}) == 1
out = ROOT / 'data/extracted/source_cells.csv'
out.parent.mkdir(parents=True, exist_ok=True)
with out.open('w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0]))
    w.writeheader()
    w.writerows(rows)
print(f'Extracted {len(rows)} source cells, including printed provincial totals: {out}')
