"""Record actual audit artifacts, no invented access times or licensing claims."""
from pathlib import Path
import csv
import hashlib
from datetime import datetime, timezone
ROOT = Path(__file__).resolve().parents[1]
META = ROOT / 'data/metadata'
def save(name, rows):
    with (META / name).open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader(); w.writerows(rows)
pdf = ROOT / 'data/raw/BPS3200-provinsi_jawa_barat_dalam_angka_2026.pdf'
manifest = list(csv.DictReader((META / 'manifest.csv').open()))
m = manifest[0]
m.update(ukuran_byte=pdf.stat().st_size, sha256=hashlib.sha256(pdf.read_bytes()).hexdigest(),
         status_dq_tech='PASS: extracted cells, structure, integers, uniqueness',
         status_dq_fit='CONDITIONAL: unresolved provincial mismatch and operational definitions',
         source_page_url='https://jabar.bps.go.id/id/publication/2026/02/27/2f027354da10870634aa1648/provinsi-jawa-barat-dalam-angka-2026.html',
         download_completed_at_from_file_mtime=datetime.fromtimestamp(pdf.stat().st_mtime, timezone.utc).isoformat(),
         audit_recorded_at=datetime.now(timezone.utc).isoformat(),
         license_status='Not verified for redistribution; check publisher terms',
         transformation='PDF positional extraction via Poppler/Python; base R transformation and audit',
         visual_review='PDF pages 219,220,221 rendered and reviewed by agent; no independent human double check')
save('manifest.csv', manifest)
save('quality_report.csv', [
 dict(check='Coverage',status='PASS',finding='18 kabupaten + 9 kota, 2025, 3 indicators x L/P/Total',action='Keep province row and sex total out of duplicate sums'),
 dict(check='Horizontal',status='PASS',finding='84 rows: L+P equals printed total',action='Preserve original values'),
 dict(check='Vertical applicants',status='UNRESOLVED',finding='Regional sum 335871 vs printed province 333925; difference 1946',action='Display both; request clarification; no assumed explanation'),
 dict(check='Vertical vacancies and placements',status='PASS_ARITHMETIC_ONLY',finding='Sums match printed totals 186926 and 198649',action='Not evidence of matched cohorts or identical units'),
 dict(check='Operational units',status='UNRESOLVED',finding='Table labels known, detailed units/stock-flow/registration/cohorts unverified',action='No AK1 assertion, TPT, shortage, acceptance or absorption ratio'),
 dict(check='Region codes',status='NOT_INCLUDED',finding='Official code mapping not sourced in this table',action='Use full type+name as local identifier'),
 dict(check='Recency',status='LIMITED',finding='Data year 2025 from downloaded 2026 edition',action='Do not claim globally latest release'),
 dict(check='Redistribution',status='NOT_VERIFIED',finding='No blanket license assumption',action='Check BPS terms before public distribution')])
cols = {
 'source_page':'1-based page index in source PDF', 'printed_page':'Printed book page',
 'source_row':'1-based table row including province at 28; not official region code',
 'tipe_wilayah':'Kabupaten or Kota; province retained separately',
 'nama_wilayah':'Name as printed; combine with type for uniqueness',
 'indikator':'pencari_kerja / lowongan / penempatan; separate administrative counts',
 'jenis_kelamin':'L / P / Total from printed column; Total is derived category, do not sum all three',
 'nilai_asli':'Source text, keep character including thousands dots',
 'nilai':'Nonnegative integer parsed by removing dot thousands separator',
 'tahun':'Reference year 2025, not publication year',
 'wilayah_id':'Local full-name identifier, NOT official BPS code',
 'dataset_id':'Source provenance identifier',
 'satuan':'Provisional administrative count; detailed operational unit awaiting clarification',
 'status_audit':'Conditional analytical eligibility; see validation report'}
save('data_dictionary.csv',[dict(column=k,description=v,source='Table 3.2.17 or explicitly derived field; see description') for k,v in cols.items()])
files = sorted(p for p in (ROOT/'data').rglob('*') if p.is_file() and p.name != 'checksums.csv')
save('checksums.csv',[dict(path=str(p.relative_to(ROOT)),bytes=p.stat().st_size,sha256=hashlib.sha256(p.read_bytes()).hexdigest()) for p in files])
print(f'Metadata recorded; {len(files)} actual files checksummed; PDF bytes={pdf.stat().st_size}')
