# TalentGage

Portal pencarian kerja dan eksplorasi data tenaga kerja Jawa Barat berbasis React + TypeScript, server lokal Rust (`axum` + SQLite WAL), dan mesin statistik R.

## Demo Live

- **Tautan Demo Publik Saat Ini:** https://downloads-brave-computing-permitted.trycloudflare.com
- **Jalankan Lokal + Tunnel Publik Otomatis:** perintah `npm start` langsung menyalakan server lokal dan membuka tautan HTTPS Cloudflare Quick Tunnel secara otomatis (jika `cloudflared` terpasang). Untuk mode lokal saja tanpa tunnel, jalankan `npm run start:local`.

## Isi Aplikasi & Fitur Utama

- **Beranda Adaptif (`#/`)**: gulir halus dengan Lenis + GSAP ScrollTrigger (pada perangkat pointer presisi dengan hormat terhadap `prefers-reduced-motion`), kotak pencarian dengan saran otomatis, pil filter cepat, bagian **Rekomendasi Untukmu** yang belajar dari riwayat pencarian dan interaksi pengguna, pratinjau peta TPT Jawa Barat, serta maskot Gagi untuk pintasan cepat.
- **Lowongan (`#/lowongan`)**: katalog lowongan di 27 kabupaten/kota Jawa Barat lengkap dengan logo perusahaan yang di-cache lokal, label kesegaran lowongan (maksimal 90 hari), filter lokasi, mode kerja (`Onsite`/`Hybrid`/`Remote`), tipe kerja (`Full-time`/`Magang`/`Kontrak`/`Part-time`), pendidikan, pengalaman, perusahaan, rentang gaji, serta tombol **Lamar di Situs Perusahaan**.
- **Detail Lowongan & Tren Pelamar (`#/lowongan/:id`)**: menampilkan tautan lamaran resmi, profil perusahaan beserta situs dan media sosial, grafik **Tren pelamar dan peluang diterima** (Harian, Mingguan, Bulanan), serta rincian skor kecocokan dan estimasi peluang diterima dari mesin R + AI.
- **Perusahaan (`#/perusahaan` & `#/perusahaan/:id`)**: direktori perusahaan di Jawa Barat dengan pencarian kata kunci, filter sektor dan lokasi, tautan situs resmi serta media sosial, dan daftar lowongan terbuka per perusahaan.
- **Data Tenaga Kerja (`#/data-tenaga-kerja`)**: peta *choropleth* dan tabel peringkat 27 kabupaten/kota Jawa Barat untuk indikator **TPT (Agustus 2026)** dan **Penduduk bekerja (Agustus 2025)** dengan periode terpisah, filter jenis wilayah, perbandingan dua wilayah, dan catatan sumber resmi BPS Jawa Barat.
- **Akun, Profil Lengkap & Hub Koneksi AI Universal (`#/daftar`, `#/masuk`, `#/onboarding`, `#/dashboard`)**: manajemen akun lokal terenkripsi dengan profil kerja lengkap (jenjang pendidikan, status lulus/sedang kuliah/sedang sekolah, kampus, jurusan, IPK, portofolio, dan keahlian) serta **Hub Koneksi AI Universal** di `#/dashboard` yang mendukung:
  - Login 1-klik **OpenRouter OAuth PKCE**
  - **OpenAI**, **Google Gemini API Key**, **Groq**, **DeepSeek**
  - **Ollama** lokal maupun **Custom Router** kompatibel OpenAI

## Prasyarat

- **Rust & Cargo**: untuk membangun dan menjalankan server lokal `talentgage-server` serta pekerja sinkronisasi `sync-jobs`.
- **Node.js & npm**: untuk membangun antarmuka React/Vite (`frontend/dist/`).
- **R** (`httpuv`, `jsonlite`, `openssl`, opsional `shiny`, `curl`): untuk perhitungan statistik, model pencocokan & tren di R, regenerasi data, serta baseline arsip Shiny (`app.R`).
- **Python 3**: opsional untuk menjalankan tes transport HTTP (`tests/test_http.py` dan `tests/test_account_http.py`).

## Cara Menjalankan (1 Perintah)

```sh
git clone https://github.com/Gariqz/talentgage.git
cd talentgage
npm --prefix frontend ci
npm start
```

Perintah `npm start` otomatis membangun `frontend/dist/` dan biner release Rust `server/target/release/talentgage-server` bila belum tersedia, membuat database SQLite lokal beserta kunci enkripsi, menjalankan sinkronisasi harian otomatis, serta langsung membuka tautan publik Cloudflare Quick Tunnel apabila `cloudflared` tersedia di sistem (pakai `npm run start:local` bila hanya ingin akses lokal).

Buka **`http://localhost:8765/`** atau **`http://127.0.0.1:8765/`** di browser. Untuk mengganti port bawaan (`8765`), set `TALENTGAGE_PORT` sebelum menjalankan `npm start`:

```sh
TALENTGAGE_PORT=8766 npm start
```

## Sinkronisasi Data & Pengayaan API Opsional (`.env`)

Secara bawaan, sumber **Public ATS** (Greenhouse, Lever), **JSON-LD** halaman karier perusahaan, dan direktori perusahaan Jawa Barat (`data/portal/real_companies_jabar.json`) sudah langsung berjalan tanpa API key apa pun.

Bila ingin memperkaya hasil sinkronisasi dengan agregator tambahan, salin contoh konfigurasi lalu isi key gratis sesuai kebutuhan:

```sh
cp .env.example .env
```

Variabel opsional di `.env`:

- `JSEARCH_API_KEY`: RapidAPI free tier untuk menjangkau hasil JobStreet, Glints, LinkedIn, dan Indeed.
- `JOOBLE_API_KEY`: agregator lowongan Jooble.
- `ADZUNA_APP_ID` dan `ADZUNA_APP_KEY`: agregator lowongan Adzuna.
- `FIRECRAWL_BASE_URL` dan `FIRECRAWL_API_KEY`: ekstraksi halaman karier perusahaan opsional via Firecrawl.
- `OPENAI_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_OAUTH_CLIENT_ID`: fallback env opsional untuk penyedia AI.

Untuk menjalankan sinkronisasi manual kapan saja:

```sh
npm run sync:jobs
```

Di macOS, Anda juga dapat memasang jadwal sinkronisasi otomatis harian melalui `launchd` (berjalan setiap pukul 07:00):

```sh
./scripts/install_daily_sync.sh
```

Hapus jadwal kapan saja dengan `./scripts/install_daily_sync.sh --uninstall`.

## Mode Pengembangan & Pengujian

Jalankan server API Rust dan server dev Vite HMR di dua terminal terpisah:

```sh
npm run dev:api
```

```sh
npm run dev:web
```

Server dev Vite (`frontend/vite.config.ts`) memproksikan permintaan `/api` dan `/account` ke `http://127.0.0.1:8765`.

Perintah build dan server tambahan:

- Build ulang frontend + server Rust release: `npm run rebuild`
- Jalankan server R (kompatibilitas/arsip): `npm run serve:r` (atau `npm run serve:react`)
- Jalankan baseline R Shiny (arsip modul statistik): `Rscript -e 'shiny::runApp(".", host="127.0.0.1", launch.browser=TRUE)'`

Jalankan seluruh suite pengujian (Rust + R + Python + TypeScript) dari root repositori:

```sh
npm run test:all
```

Suite individual yang tersedia:

- Tes Rust server: `npm run test:rust`
- Tes logika pencocokan & tren R: `npm run test:matching`
- Tes inti R & aplikasi Shiny: `npm test`
- Tes kontrak API R & transport HTTP: `npm run test:api`
- Tes evaluasi UX: `npm run test:ux`
- Tes TypeScript frontend API & logika portal: `node --experimental-strip-types tests/test_frontend_api.ts` dan `node --experimental-strip-types tests/test_portal_logic.ts`
- Tes akun HTTP, CV, katalog, snapshot, & peta: `python3 tests/test_account_http.py`, `Rscript tests/test_account_cv.R`, `Rscript tests/test_portal_snapshot.R`, `Rscript tests/test_portal_catalog.R`, `Rscript tests/test_worker_map.R`
- Tes browser Playwright (opsional): jalankan `tests/browser_portal.js` terhadap server aktif (`npm start`).

## Struktur Proyek

```text
talentgage/
├── frontend/   # Aplikasi React + TypeScript + Vite (src/, public/data/, dist/ hasil build)
├── server/     # Server HTTP Rust axum, SQLite WAL, sync harian, cache logo, auth, Hub AI
├── R/          # Modul statistik, validasi data, pencocokan pelamar, dan server R arsip
├── scripts/    # Skrip launcher, generator data peta/katalog, dan installer launchd harian
├── data/       # Direktori perusahaan Jawa Barat, CSV olahan, GeoJSON, dan metadata audit
├── tests/      # Suite pengujian Rust, R, Python HTTP, TypeScript, dan skrip Playwright
├── docs/       # Dokumentasi teknis data peta, feed portal, impor CV, dan audit validasi
└── app.R       # Arsip aplikasi R Shiny (modul statistik deskriptif)
```

## Batasan Penting

- **Keamanan lokal**: server hanya bind ke `127.0.0.1` dengan validasi `Host`/`Origin` (`127.0.0.1` dan `localhost`), sesi cookie `HttpOnly SameSite=Strict`, serta enkripsi kredensial lokal. Jangan ekspos ke LAN atau internet publik tanpa audit keamanan dan HTTPS.
- **Pemisahan periode data BPS**: data **TPT** bersumber dari **Agustus 2026**, sedangkan **Penduduk bekerja** bersumber dari **Agustus 2025**. Keduanya tidak boleh digabung sebagai satu periode yang sama.
- **Selisih audit data BPS 2025**: pada dataset arsip (`data/processed/jabar_labour_2025_wide.csv`), jumlah 27 kabupaten/kota untuk indikator pencari kerja berbeda dengan total provinsi tercetak (`L +1.083`, `P +863`, `Total +1.946`); angka sumber dipertahankan tanpa diubah.

## Dokumentasi Terkait

- [`PRODUCT.md`](PRODUCT.md): ruang lingkup produk dan prinsip antarmuka.
- [`DESIGN.md`](DESIGN.md): sistem desain, tipografi, warna, dan panduan gerak antarmuka.
- [`docs/WORKER_MAP_DATA.md`](docs/WORKER_MAP_DATA.md): sumber statistik BPS, batas wilayah, dan kontrak JSON peta.
- [`docs/PORTAL_DATA.md`](docs/PORTAL_DATA.md): kontrak data lowongan dan direktori portal.
- [`docs/CV_IMPORT.md`](docs/CV_IMPORT.md): privasi dan kontrak ekstraksi CV.
- [`docs/VALIDATION_REPORT.md`](docs/VALIDATION_REPORT.md): laporan audit ekstraksi dan rekonsiliasi data BPS 2025.
