# TalentGage

Pratinjau portal pencarian kerja dan eksplorasi data tenaga kerja Jawa Barat dengan frontend React + TypeScript dan backend lokal R (`httpuv`). Katalog lowongan serta perusahaan di aplikasi ini berisi data simulasi (bukan lowongan aktif), sedangkan peta dan statistik tenaga kerja menggunakan angka resmi BPS Jawa Barat.

## Isi Aplikasi & Cara Pakai

Setelah server berjalan, rute berikut tersedia lewat hash routing:

- **Beranda (`#/`)**: pencarian cepat kata kunci lowongan, pil filter cepat, pratinjau peta tenaga kerja Jawa Barat, dan panduan ringkas cara pakai bersama maskot Gagi (klik atau aktifkan tombol pada Gagi untuk membuka pintasan).
- **Lowongan (`#/lowongan`)**: katalog simulasi yang mencakup 27 kabupaten/kota Jawa Barat (dibangun dari `data/portal/portal-catalog-sample.csv` ke `frontend/public/data/portal-catalog.json`) dengan filter kata kunci, lokasi penempatan, pendidikan minimum, pengalaman minimum, perusahaan, rentang gaji, pengurutan, dan filter lowongan tersimpan; klik judul posisi untuk membuka detail syarat, tombol simpan lowongan, serta tautan ke portal resmi [Karirhub Kemnaker](https://karirhub.kemnaker.go.id/).
- **Perusahaan (`#/perusahaan` & `#/perusahaan/:id`)**: daftar perusahaan simulasi dengan pencarian kata kunci serta filter sektor dan lokasi, lengkap dengan halaman detail perusahaan yang menampilkan profil dan daftar lowongan terkait.
- **Data Tenaga Kerja (`#/data-tenaga-kerja`)**: peta *choropleth* dan tabel peringkat wilayah yang langsung terlihat untuk 27 kabupaten/kota di Jawa Barat. Tersedia peralihan indikator antara **TPT (Agustus 2026)** dan **Penduduk bekerja (Agustus 2025)** dengan periode tetap terpisah, filter cakupan (`Semua`, `Kabupaten`, `Kota`), pencarian wilayah, perbandingan 2 wilayah berdampingan, serta panel sumber dan metodologi BPS Jawa Barat.
- **Akun Demo Lokal (`#/daftar`, `#/masuk`, & `#/dashboard`)**: aktif otomatis saat menjalankan server (kecuali dinonaktifkan). Daftar menggunakan email uji berakhiran `.test`, salin kode verifikasi 8 digit dari terminal atau berkas `email-lokal.txt`, simpan lowongan favorit (`Simpan` / `Tersimpan`) untuk dikelola di `#/dashboard`, lalu isi profil kerja untuk melihat rekomendasi peran atau mencoba impor kutipan CV teks (jika diaktifkan).
- **Halaman 404**: rute hash yang tidak dikenal diarahkan ke halaman `Halaman tidak ditemukan` dengan tautan kembali ke beranda, katalog lowongan, dan data tenaga kerja.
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

- **Node.js & npm**: diperlukan untuk memasang dependensi dan membuild aset frontend React/Vite (`frontend/dist/`). Saat runtime, aplikasi dilayani oleh R tanpa server Node.
- **Python 3**: diperlukan jika menjalankan tes transport HTTP (`tests/test_http.py` dan `tests/test_account_http.py`).

## Cara Menjalankan (Cepat)

```sh
git clone https://github.com/Gariqz/talentgage.git
cd talentgage
npm --prefix frontend ci
npm start
```

Perintah `npm start` otomatis membuild `frontend/dist/` bila belum tersedia, lalu menjalankan server R pada port `8765`. Buka **`http://127.0.0.1:8765/`** atau **`http://localhost:8765/`** di browser (keduanya diizinkan oleh validasi `Host` dan `Origin`). Akun pratinjau lokal aktif secara bawaan di direktori data pengguna R (`tools::R_user_dir("talentgage", "data")/accounts`), dan kode verifikasi dicetak langsung di terminal sekaligus disimpan ke `email-lokal.txt`. Hentikan server dengan `Ctrl+C`.

Untuk mengganti port bawaan (`8765`), set `TALENTGAGE_PORT` (rentang `1024–65535`):

```sh
TALENTGAGE_PORT=8766 npm start
```

## Mode Tambahan

### 1. Menyesuaikan atau Menonaktifkan Akun Demo Lokal

- Nonaktifkan akun lokal sepenuhnya (server berjalan tanpa rute masuk/daftar/simpan lowongan):

```sh
TALENTGAGE_DISABLE_ACCOUNTS=1 npm start
```

- Gunakan port dan direktori akun lokal khusus:

```sh
mkdir -p -m 700 "$HOME/.local/share/talentgage-preview"
TALENTGAGE_PORT=8768 TALENTGAGE_DEV_ACCOUNTS="$HOME/.local/share/talentgage-preview" npm run serve:react
```

Cara mencoba alur akun:

1. Buka `http://127.0.0.1:8765/#/daftar` (atau port yang Anda pilih).
2. Masukkan email contoh berakhiran `.test` (misalnya `pelamar@example.test`) dan kata sandi minimal 12 karakter (maksimal 72 karakter).
3. Salin kode verifikasi 8 digit dari output terminal atau dari berkas `email-lokal.txt` di direktori akun lokal, selesaikan verifikasi di `#/verifikasi`, lalu masuk di `#/masuk`.
4. Jangan gunakan email, kata sandi, atau CV asli pada pratinjau lokal.

Gunakan satu proses server untuk satu direktori akun. Apabila server berhenti paksa dan folder kunci `.running` tertinggal, pastikan tidak ada proses server lain yang masih memakai direktori tersebut sebelum menghapus `.running`.

### 2. Mode Pengembangan dengan Vite HMR

Jalankan backend R dan server dev Vite di dua terminal terpisah:

```sh
npm run dev:api
```

```sh
npm run dev:web
```

Server Vite (`frontend/vite.config.ts`) memproksikan permintaan `/account` dan `/api` ke server R di `http://127.0.0.1:8765`.

### 3. Mengaktifkan Impor Kutipan CV (Opsional)

Saat menjalankan server dengan akun lokal aktif, set `OPENAI_API_KEY` dan `TALENTGAGE_CV_MODEL` (misalnya `gpt-4o-mini`) serta pastikan paket R `curl` sudah terpasang. Frontend memeriksa kesiapan fitur ini lebih dulu melalui `/account/status` sebelum menampilkan panel **Impor dari CV (opsional)**; jika belum aktif, panel tidak ditampilkan dan endpoint mengembalikan `503 CV_DISABLED` tanpa mengirim permintaan keluar. Rincian kontrak dan privasi tercatat di [`docs/CV_IMPORT.md`](docs/CV_IMPORT.md).

### 4. Menjalankan Baseline R Shiny (Arsip Probstat)

```sh
Rscript -e 'shiny::runApp(".", host="127.0.0.1", launch.browser=TRUE)'
```

Berkas CSS `www/css/talentgage.css` sudah tersedia di repositori sehingga baseline Shiny dapat dijalankan langsung tanpa build Tailwind terpisah.

## Pengujian & Regenerasi Data

Jalankan seluruh 10 suite pengujian sekaligus dari direktori root repositori:

```sh
npm run test:all
```

Suite individual yang tercakup dalam `npm run test:all`:

- Tes inti R & aplikasi Shiny: `npm test`
- Tes kontrak API R (162 kombinasi parameter) & transport HTTP: `npm run test:api`
- Tes evaluasi UX (data sintetis): `npm run test:ux`
- Tes kontrak klien API frontend & logika portal TypeScript:

```sh
node --experimental-strip-types tests/test_frontend_api.ts
node --experimental-strip-types tests/test_portal_logic.ts
```

- Tes alur akun HTTP & ekstraksi CV offline (menggunakan data dan provider tiruan):

```sh
python3 tests/test_account_http.py
Rscript tests/test_account_cv.R
```

- Tes validasi katalog portal, staging snapshot portal, & snapshot peta:

```sh
Rscript tests/test_portal_snapshot.R
Rscript tests/test_portal_catalog.R
Rscript tests/test_worker_map.R
```

Regenerasi data JSON dari CSV/GeoJSON sumber:

```sh
Rscript scripts/prepare_portal_catalog.R
Rscript scripts/prepare_worker_map.R
```

Analisis observasi peserta nyata (berkas CSV eksternal dengan kolom wajib `participant_id,task_id,status,seconds,interpretation_errors`, di mana `status` bernilai `unassisted`, `assisted`, atau `failed`):

```sh
Rscript scripts/evaluate_ux.R path/ke/observasi.csv
```

Tes browser Playwright (opsional): jalankan `tests/browser_portal.js` terhadap preview aktif di port `8768` (`TALENTGAGE_PORT=8768 npm start`), dan `tests/browser_check.js` untuk arsip UI Probstat lama.

## Struktur Proyek

```text
talentgage/
├── frontend/   # Aplikasi React + TypeScript + Vite (src/, public/data/, dist/ hasil build)
├── R/          # Modul logika R, adapter HTTP loopback (api.R), akun lokal, dan ekstraksi CV
├── scripts/    # Launcher serve.R, generator katalog & peta, staging snapshot portal, audit & evaluasi UX
├── data/       # CSV olahan, GeoJSON/crosswalk peta portal, dan metadata audit
├── tests/      # Suite pengujian R, Python HTTP, TypeScript, dan skrip Playwright
├── docs/       # Dokumentasi teknis data peta, feed portal, impor CV, validasi, dan vault
├── app.R       # Baseline aplikasi R Shiny (arsip modul statistik deskriptif)
├── www/        # Aset statis untuk baseline R Shiny (css/, js/, brand/)
└── assets/     # Sumber CSS Tailwind dan aset desain awal
```

Berkas sumber mentah berukuran besar (PDF/XLSX pihak ketiga) serta biner Tailwind macOS dikecualikan melalui `.gitignore`, sementara CSV olahan, GeoJSON, dan metadata audit yang dibutuhkan untuk menjalankan aplikasi serta tes tetap disertakan.

## Batasan Penting

- **Keamanan lokal**: server hanya bind ke `127.0.0.1` dengan validasi `Host`/`Origin` (`127.0.0.1` dan `localhost`), cookie sesi `HttpOnly SameSite=Strict` (tanpa atribut `Secure` di HTTP loopback), pembatasan ukuran body, dan header keamanan khusus. Jangan ekspos layanan ini ke LAN atau internet tanpa HTTPS dan audit keamanan.
- **Katalog simulasi**: seluruh posisi dan profil perusahaan pada `#/lowongan` dan `#/perusahaan` merupakan fixture lokal simulasi, bukan lowongan aktif dan tidak menerima lamaran.
- **Pemisahan periode data BPS**: peta **TPT** bersumber dari periode **Agustus 2026**, sedangkan peta **Penduduk bekerja** bersumber dari **Agustus 2025**. Keduanya tidak boleh digabung seolah berasal dari satu periode yang sama.
- **Selisih audit data BPS 2025**: pada dataset arsip Probstat/Shiny (`data/processed/jabar_labour_2025_wide.csv`), jumlah 27 kabupaten/kota untuk indikator pencari kerja berbeda dengan total provinsi tercetak (`L +1.083`, `P +863`, `Total +1.946`); angka sumber dipertahankan tanpa diubah.

## Dokumentasi Terkait

- [`PRODUCT.md`](PRODUCT.md): batasan produk dan status pratinjau portal.
- [`DESIGN.md`](DESIGN.md): catatan sistem desain dan antarmuka portal.
- [`docs/WORKER_MAP_DATA.md`](docs/WORKER_MAP_DATA.md): sumber statistik BPS, geometri batas wilayah, dan kontrak JSON peta.
- [`docs/PORTAL_DATA.md`](docs/PORTAL_DATA.md): kontrak staging CSV untuk integrasi feed lowongan berizin.
- [`docs/CV_IMPORT.md`](docs/CV_IMPORT.md): konfigurasi, batas privasi, dan kontrak API impor kutipan CV.
- [`docs/VALIDATION_REPORT.md`](docs/VALIDATION_REPORT.md): laporan audit ekstraksi dan rekonsiliasi data BPS 2025.
- [`docs/SURVEY_DATA_REVIEW.md`](docs/SURVEY_DATA_REVIEW.md): kajian kandidat data survei dan batasan geografinya.
- [`docs/vault/Home.md`](docs/vault/Home.md): indeks catatan proyek format Obsidian vault.
