# Portal data: snapshot staging only

No listing feed has been acquired or approved. Live UI consumption stays off until permission and data quality are reviewed. `--authorized` records operator intent for that run; it does not verify rights. Before running, document provider, written permission or license, allowed fields, display and redistribution scope, attribution, snapshot retrieval date, and removal/retention rules. Public access alone is not permission to copy or republish.

## Run locally

Use an R session with a UTF-8 locale.

```sh
Rscript scripts/prepare_portal_snapshot.R --authorized /path/to/approved.csv 2026-11-26
Rscript tests/test_portal_snapshot.R
```

First command validates the complete input before printing prepared CSV to stdout. Invalid input exits nonzero and prints diagnostics to stderr. No files are written by the script. If keeping output, capture it to a new staging file; review success, counts, and removals before replacement. Never redirect over the current snapshot or the input. Retain the previous approved snapshot subject to deletion and retention terms; recheck expiry and takedowns before any rollback.

## CSV contract

UTF-8, newline-terminated, one physical line per CSV record. Header must contain exactly these columns (input order flexible, output order fixed). Use standard CSV quoting. Blank means unknown only where specified.

| Columns | Rule |
|---|---|
| `source_id`, `listing_id` | Stable provider and listing IDs, unique as a pair across the entire snapshot. ASCII letters, digits, `.`, `_`, `:`, `-`; start with a letter or digit. Leading zeroes are preserved. |
| `title`, `company_name`, `location` | Required, authorized job or organization metadata. No contact or applicant details. |
| `company_url`, `listing_url` | Company URL may be blank; listing URL required. Plain public HTTPS links with no credentials, port, query, or fragment. Operator checks destination and rights; script does not fetch. |
| `posted_on`, `expires_on` | Required `YYYY-MM-DD` dates. No future posting relative to as-of date, no expiry before posting. Expiry date is inclusive; older rows are dropped after validation. Operator uses provider's local date and applies earlier closures/takedowns before staging. No guessed expiry. |
| `education_min` | Employer-stated job qualification only, blank if unavailable. No applicant education records. |
| `salary_min_idr_monthly`, `salary_max_idr_monthly` | Employer-disclosed monthly IDR, positive whole amounts up to 15 digits; each bound may be blank independently. Minimum cannot exceed maximum. No inferred values, conversions, or zero-as-unknown. |

Extra columns are rejected. This is a minimum staging contract, not the production feed schema. Add approved structured experience, sector, closure status, and other fields once a provider delivers a sample and definitions. Operator still checks values for private information; an allowlist cannot detect personal data pasted into a permitted field. No applicant records, public job-seeker profiles, or age/gender exclusion filters. Consider age/gender only as separately approved, lawful aggregate statistics with disclosure safeguards; never use them to exclude or rank applicants. A header-only result means all supplied listings expired, not an approved empty live feed.

## Bahan yang perlu diminta dari Disnakertrans/Nyari Gawe atau Karirhub

- Contoh snapshot Oktober atau November 2026, kamus kolom, dan izin tayang ulang/penyimpanan. Untuk lowongan, minta ID, status aktif/tutup, tanggal/tenggat, lokasi penempatan dan kode wilayah, perusahaan/sektor, pendidikan, pengalaman, gaji dan satuannya, serta URL lamaran sumber.
- Untuk rekap bulanan, pisahkan orang yang terdaftar, orang unik yang melamar jika terukur, dan jumlah pengiriman lamaran. Minta periode, wilayah yang dicakup, definisi, cara mengatasi duplikat, dan aturan penyembunyian sel kecil. Jangan minta nama, kontak, CV, atau NIK untuk portal publik.
- Sepakati jadwal, pemberitahuan penutupan/penghapusan, atribusi, dan pemilik data sebelum menyambungkan feed. Peta statistik BPS terpisah: [`WORKER_MAP_DATA.md`](WORKER_MAP_DATA.md).

## Refresh plan after approval

- **Listings/company details:** Review approved listing snapshots daily or faster if required by the provider; apply closed listings and takedowns promptly. Treat each approved delivery as a full snapshot, not an incremental feed. Block unexpected empty or sharply reduced output pending review; no scheduled job exists yet.
- **BPS labor statistics:** Check official releases and revisions on their release schedule, not as a daily listing feed or assumed monthly observation. For October/November 2026 coverage, label release and observation separately: a November 2026 Sakernas release for August 2026 observations is **August 2026 data**, not October or November observations. Verify actual release date, reference period, geography, coverage, and rights before labeling anything latest. No new BPS release was checked or ingested in this change.
