# TalentGage

Pratinjau portal pencarian kerja dan eksplorasi data tenaga kerja Jawa Barat dengan frontend React + TypeScript dan backend lokal R (`httpuv`). Katalog lowongan serta perusahaan di aplikasi ini berisi data contoh fiktif (bukan lowongan aktif), sedangkan peta dan statistik tenaga kerja menggunakan angka resmi BPS Jawa Barat.

## Isi Aplikasi & Cara Pakai

Setelah server berjalan, rute berikut tersedia lewat hash routing:

- **Beranda (`#/`)**: pencarian cepat kata kunci lowongan, pratinjau peta tenaga kerja Jawa Barat, dan dua adegan gulir (*scroll*) interaktif bersama maskot Gagi (klik atau tekan tombol pada Gagi untuk membuka dialog pintasan).
- **Lowongan (`#/lowongan`)**: katalog contoh lowongan kerja Jawa Barat dengan filter kata kunci, lokasi penempatan, pendidikan minimum, pengalaman minimum, perusahaan, dan rentang gaji; klik judul posisi untuk membuka detail syarat serta tautan ke portal resmi [Karirhub Kemnaker](https://karirhub.kemnaker.go.id/).
- **Perusahaan (`#/perusahaan`)**: daftar perusahaan contoh fiktif dengan pencarian kata kunci serta filter sektor dan lokasi.
- **Data Tenaga Kerja (`#/data-tenaga-kerja`)**: peta *choropleth* dan grafik/tabel interaktif untuk 27 kabupaten/kota di Jawa Barat. Anda dapat beralih indikator antara **TPT (Agustus 2026)** dan **Penduduk bekerja (Agustus 2025)**, mencari atau mengklik wilayah untuk melihat angka detail, serta memeriksa rujukan rilis resmi BPS Jawa Barat.
- **Akun Demo Lokal (`#/daftar` & `#/masuk`)** *(opsional, aktif jika `TALENTGAGE_DEV_ACCOUNTS` diisi)*: daftar menggunakan alamat email uji berakhiran `.test`, ambil kode verifikasi 8 digit dari berkas `email-lokal.txt`, lalu isi profil kerja (minat peran, wilayah, keterampilan, pengalaman, pendidikan terakhir, dan target gaji) untuk melihat saran peran di `#/dashboard` atau mencoba panel **Impor dari CV (opsional)** dengan menempel kutipan teks teranonimkan.
- **Baseline R Shiny (`app.R`)**: arsip modul pembelajaran statistik deskriptif (rata-rata, median, simpangan baku) 5 tahap interaktif pada data ketenagakerjaan Jawa Barat 2025.

## Prasyarat

- **R** (diuji pada R 4.6) dengan paket wajib `httpuv`, `jsonlite`, dan `openssl`:

```sh
Rscript -e 'install.packages(c("httpuv", "jsonlite", "openssl"))'
```

Paket R opsional untuk menjalankan baseline Shiny (`app.R`) dan mengaktifkan fitur impor kutipan CV via OpenAI:

```sh
Rscript -e 'install.packages(c("shiny", "curl"))'
```

- **Node.js & npm**: diperlukan untuk memasang dependensi dan membuild aset frontend React/Vite (`frontend/dist/`). Saat runtime, aplikasi dilayani penuh oleh R tanpa server Node.
- **Python 3**: hanya diperlukan jika menjalankan tes transport HTTP (`tests/test_http.py` dan `tests/test_account_http.py`).

## Cara Menjalankan (Cepat)

```sh
git clone https://github.com/Gariqz/talentgage.git
cd talentgage
npm --prefix frontend ci
npm run build:react
npm run serve:react
```

Buka `http://127.0.0.1:8765/` di browser. **Gunakan `127.0.0.1`, bukan `localhost`**, karena validasi `Host` dan `Origin` pada server R (`scripts/serve.R` dan `R/api.R`) dikunci ke alamat loopback `127.0.0.1`. Server menolak startup apabila `frontend/dist/index.html` belum dibuild. Hentikan server dengan `Ctrl+C`.

Untuk mengganti port bawaan (`8765`), set `TALENTGAGE_PORT` (rentang `1024–65535`):

```sh
TALENTGAGE_PORT=8766 Rscript scripts/serve.R
```

## Mode Tambahan

### 1. Mengaktifkan Akun Demo Lokal

Buat direktori privat berizin `0700`, lalu arahkan `TALENTGAGE_DEV_ACCOUNTS` ke direktori tersebut:

```sh
mkdir -p -m 700 "$HOME/.local/share/talentgage-preview"
TALENTGAGE_PORT=8768 TALENTGAGE_DEV_ACCOUNTS="$HOME/.local/share/talentgage-preview" npm run serve:react
```

Cara mencoba alur akun:

1. Buka `http://127.0.0.1:8768/#/daftar`.
2. Masukkan email contoh berakhiran `.test` (misalnya `pelamar@example.test`) dan kata sandi minimal 12 karakter (maksimal 72 byte UTF-8).
3. Buka `$HOME/.local/share/talentgage-preview/email-lokal.txt` untuk menyalin kode verifikasi 8 digit, lalu selesaikan verifikasi di `#/verifikasi` dan masuk di `#/masuk`.
4. Jangan gunakan email, kata sandi, atau CV asli pada pratinjau lokal.

Gunakan satu proses server untuk satu direktori akun. Apabila server berhenti paksa dan folder kunci `.running` tertinggal, pastikan tidak ada proses server lain yang masih memakai direktori tersebut sebelum menghapus `.running`.

### 2. Mengaktifkan Impor Kutipan CV (Opsional)

Saat menjalankan server dengan akun lokal aktif, set `OPENAI_API_KEY` dan `TALENTGAGE_CV_MODEL` (misalnya `gpt-4o-mini`) serta pastikan paket R `curl` sudah terpasang. Panel **Impor dari CV (opsional)** hanya menerima kutipan teks biasa (maksimal 3.200 byte UTF-8) dan tidak menerima unggahan berkas PDF. Jika kedua variabel lingkungan tersebut atau paket `curl` tidak tersedia, endpoint mengembalikan `503 CV_DISABLED` tanpa mengirim permintaan keluar. Rincian kontrak dan privasi tercatat di [`docs/CV_IMPORT.md`](docs/CV_IMPORT.md).

### 3. Menjalankan Baseline R Shiny (Arsip Probstat)

```sh
Rscript -e 'shiny::runApp(".", host="127.0.0.1", launch.browser=TRUE)'
```

Berkas CSS `www/css/talentgage.css` sudah tersedia di repositori sehingga baseline Shiny dapat dijalankan langsung tanpa build Tailwind terpisah.

## Pengujian & Regenerasi Data

Jalankan dari direktori root repositori:

- Tes inti R & aplikasi Shiny:

```sh
npm test
```

- Tes kontrak API R (162 kombinasi parameter) & transport HTTP:

```sh
npm run test:api
```

- Tes evaluasi UX (data sintetis):

```sh
npm run test:ux
```

- Tes kontrak klien API frontend TypeScript:

```sh
node --experimental-strip-types tests/test_frontend_api.ts
```

- Tes alur akun HTTP & ekstraksi CV offline (menggunakan data dan provider tiruan):

```sh
python3 tests/test_account_http.py
Rscript tests/test_account_cv.R
```

- Tes validasi snapshot peta & staging snapshot portal:

```sh
Rscript tests/test_worker_map.R
Rscript tests/test_portal_snapshot.R
```

- Regenerasi snapshot JSON peta (`frontend/public/data/worker-map.json` dan `worker-map-employed.json`) dari CSV & GeoJSON:

```sh
Rscript scripts/prepare_worker_map.R
```

- Analisis observasi peserta nyata (berkas CSV eksternal):

```sh
Rscript scripts/evaluate_ux.R path/ke/observasi.csv
```

Kolom wajib CSV evaluasi: `participant_id,task_id,status,seconds,interpretation_errors` (`status` bernilai `unassisted`, `assisted`, atau `failed`).

- Tes browser Playwright (opsional): jalankan `tests/browser_portal.js` terhadap preview aktif di port `8768` (`TALENTGAGE_PORT=8768 npm run serve:react`), dan `tests/browser_check.js` untuk arsip UI Probstat lama.

## Struktur Proyek

```text
talentgage/
├── frontend/   # Aplikasi React + TypeScript + Vite (src/, public/data/, dist/ hasil build)
├── R/          # Modul logika R, adapter HTTP loopback (api.R), akun lokal, dan ekstraksi CV
├── scripts/    # Launcher serve.R, generator peta, staging snapshot portal, audit & evaluasi UX
├── data/       # CSV olahan, GeoJSON/crosswalk peta portal, dan metadata audit
├── tests/      # Suite pengujian R, Python HTTP, TypeScript API, dan skrip Playwright
├── docs/       # Dokumentasi teknis data peta, feed portal, impor CV, validasi, dan vault
├── app.R       # Baseline aplikasi R Shiny (arsip modul statistik deskriptif)
├── www/        # Aset statis untuk baseline R Shiny (css/, js/, brand/)
└── assets/     # Sumber CSS Tailwind dan aset desain awal
```

Berkas sumber mentah berukuran besar (PDF/XLSX pihak ketiga) serta biner Tailwind macOS dikecualikan melalui `.gitignore`, sementara CSV olahan, GeoJSON, dan metadata audit yang dibutuhkan untuk menjalankan aplikasi serta tes tetap disertakan.

## Batasan Penting

- **Keamanan lokal**: server hanya bind ke `127.0.0.1` dengan validasi `Host`/`Origin`, cookie sesi `HttpOnly SameSite=Strict` (tanpa atribut `Secure` di HTTP loopback), pembatasan ukuran body, dan header keamanan khusus. Jangan ekspos layanan ini ke LAN atau internet tanpa HTTPS dan audit keamanan.
- **Katalog contoh**: seluruh posisi dan profil perusahaan pada `#/lowongan` dan `#/perusahaan` merupakan fixture lokal fiktif, bukan lowongan aktif dan tidak menerima lamaran.
- **Pemisahan periode data BPS**: peta **TPT** bersumber dari periode **Agustus 2026**, sedangkan peta **Penduduk bekerja** bersumber dari **Agustus 2025** — keduanya tidak boleh digabung seolah berasal dari satu periode yang sama.
- **Selisih audit data BPS 2025**: pada dataset arsip Probstat/Shiny (`data/processed/jabar_labour_2025_wide.csv`), jumlah 27 kabupaten/kota untuk indikator pencari kerja berbeda dengan total provinsi tercetak (`L +1.083`, `P +863`, `Total +1.946`); angka sumber dipertahankan tanpa diubah.

## Dokumentasi Terkait

- [`PRODUCT.md`](PRODUCT.md) — batasan produk dan status pratinjau portal.
- [`DESIGN.md`](DESIGN.md) — catatan sistem desain dan antarmuka portal.
- [`docs/WORKER_MAP_DATA.md`](docs/WORKER_MAP_DATA.md) — sumber statistik BPS, geometri batas wilayah, dan kontrak JSON peta.
- [`docs/PORTAL_DATA.md`](docs/PORTAL_DATA.md) — kontrak staging CSV untuk integrasi feed lowongan berizin.
- [`docs/CV_IMPORT.md`](docs/CV_IMPORT.md) — konfigurasi, batas privasi, dan kontrak API impor kutipan CV.
- [`docs/VALIDATION_REPORT.md`](docs/VALIDATION_REPORT.md) — laporan audit ekstraksi dan rekonsiliasi data BPS 2025.
- [`docs/SURVEY_DATA_REVIEW.md`](docs/SURVEY_DATA_REVIEW.md) — kajian kandidat data survei dan batasan geografinya.
- [`docs/vault/Home.md`](docs/vault/Home.md) — indeks catatan proyek format Obsidian vault.
