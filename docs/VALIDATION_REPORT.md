# Milestone 0 — audit sumber TalentGage

Tanggal pemeriksaan: 5 November 2026. **Status: pengadaan dan ekstraksi berhasil; kelayakan analitis BERSYARAT, bukan lolos penuh.**

## 1. Bukti yang tersedia

PDF resmi *Provinsi Jawa Barat Dalam Angka 2026* berhasil diunduh utuh dan dibaca. Tabel 3.2.17 memuat data **2025**, 18 kabupaten dan 9 kota, tiga indikator, masing-masing Laki-laki/Perempuan/Jumlah. Sumber tercetak: Dinas Tenaga Kerja dan Transmigrasi Provinsi Jawa Barat.

- Halaman buku 163–165; halaman PDF 219–221 (indeks mulai 1).
- SHA-256 PDF: `8402fdd884206a8c0c74c82ff973439b49103e127ea32393abf28b1c9df9a60d`.
- Halaman publikasi: https://jabar.bps.go.id/id/publication/2026/02/27/2f027354da10870634aa1648/provinsi-jawa-barat-dalam-angka-2026.html
- Tanggal rilis 27 Februari 2026; tanggal revisi yang ditampilkan halaman publikasi 10 Maret 2026. Ini metadata publikasi, bukan bukti tanggal revisi tabel tertentu.
- Data 2025 adalah tahun yang berhasil diperoleh dari edisi 2026, **bukan klaim tidak ada rilis lebih baru di sumber lain**.

## 2. Ekstraksi dan pemeriksaan

`pdftotext` menghasilkan teks dan posisi kata. `scripts/extract_source.py` mengelompokkan sel berdasarkan koordinat PDF, memeriksa 28 baris per halaman termasuk provinsi, dan menyimpan **252 sel sumber** dalam `data/extracted/source_cells.csv`. Nilai asli seperti `3.548` disimpan terpisah dari integer `3548`. Tidak ada OCR atau imputasi.

Ketiga halaman dirender ke PNG dan diperiksa visual dalam sesi ini untuk tata letak, urutan kabupaten/kota, nilai dan total. Skrip ekstraksi menghasilkan ulang angka tanpa bergantung pada transkripsi manual awal. Ini pemeriksaan oleh satu agent, **belum double-entry review oleh penelaah independen**.

`R/milestone0.R` menggunakan base R untuk validasi dan membentuk CSV: 27 baris wide serta **243 sel tidy**, bukan 243 observasi wilayah independen. Total jenis kelamin bukan kategori yang boleh dijumlahkan lagi dengan L dan P. Baris provinsi dipisahkan dari data analisis wilayah.

Kode BPS tidak tercantum dalam tabel. Kode tambahan dari draf awal telah dikeluarkan; `wilayah_id` menggunakan nama lengkap seperti `Kabupaten Bogor`, bukan kode resmi yang diasumsikan. Dataset turunan tidak disebut CSV unduhan resmi.

## 3. Temuan aritmatika

Seluruh 84 pemeriksaan horizontal (27 wilayah + provinsi, tiga indikator) memenuhi L + P = Jumlah.

| Indikator | Jenis kelamin | Jumlah 27 wilayah | Total provinsi tercetak | Selisih |
|---|---|---:|---:|---:|
| Pencari kerja | L | 165142 | 164059 | +1083 |
| Pencari kerja | P | 170729 | 169866 | +863 |
| Pencari kerja | Jumlah | 335871 | 333925 | **+1946** |
| Lowongan | L | 76931 | 76931 | 0 |
| Lowongan | P | 109995 | 109995 | 0 |
| Lowongan | Jumlah | 186926 | 186926 | 0 |
| Penempatan | L | 73523 | 73523 | 0 |
| Penempatan | P | 125126 | 125126 | 0 |
| Penempatan | Jumlah | 198649 | 198649 | 0 |

**Penyebab selisih pencari kerja belum diketahui.** Tidak ada bukti yang membolehkan menyebutnya akibat cut-off, revisi register, atau pembulatan. Tidak menyesuaikan nilai agar cocok. Minta klarifikasi BPS/Disnakertrans sebelum menyebut agregat tunggal sebagai total provinsi terverifikasi.

Penempatan juga dapat melebihi lowongan atau pencari kerja pada beberapa wilayah. Contoh Kabupaten Karawang: lowongan tercetak 154, penempatan 17954. Ini bukan alasan menghapus baris atau mengoreksi angka; ini alasan **melarang interpretasi funnel, peluang diterima, atau persentase serapan** tanpa definisi/cohort yang sepadan.

## 4. Definisi dan kelayakan

Halaman tabel yang diperiksa tidak memberi definisi rinci register, deduplikasi, stock/flow, cut-off, maupun satuan postingan versus posisi. Satuan CSV diberi label sementara `hitungan administratif; definisi satuan rinci belum dikonfirmasi`, bukan seluruh indikator dipaksa menjadi Orang/Jiwa. Tabel ini tidak cukup untuk memastikan semua pencari kerja adalah pendaftar AK-1 atau untuk menghitung TPT.

| Pemakaian | Keputusan |
|---|---|
| Prototipe impor, audit, visualisasi, edukasi hitung dengan angka sumber | Boleh, selalu tampilkan batasan dan status bersyarat |
| Deskripsi tiap indikator 27 wilayah tahun 2025 | Boleh bersyarat sebagai hitungan menurut label tabel; bukan nilai resmi yang sudah diklarifikasi |
| Total pencari kerja provinsi tanpa catatan | Blokir; tampilkan kedua total beserta selisih |
| Proporsi wilayah memakai total provinsi pencari kerja sebagai denominator | Blokir sampai selisih diselesaikan; jika memakai jumlah baris, label denominator secara eksplisit |
| Rasio penempatan/lowongan, shortage, peluang diterima | Blokir; definisi pasangan dan cakupan belum memadai |
| Korelasi dan inferensi | Belum diaktifkan; perlu persetujuan metode, definisi, dan analisis ukuran wilayah |
| Tren/musim, pengangguran perguruan tinggi/TPT | Tidak didukung satu tabel tahunan ini |
| Redistribusi publik data/installer | Periksa ketentuan sumber dan lisensi lebih dahulu |

## 5. Reproduksi

Dari root repositori:

```sh
python3 scripts/extract_source.py
Rscript R/milestone0.R
Rscript tests/milestone0.R
```

Poppler digunakan saat persiapan data pengembang, tidak wajib dibundel ke aplikasi pengguna. Perhitungan/transformasi data dan pengujian audit menggunakan R tanpa paket tambahan. Test berhasil dijalankan: jumlah baris, nilai jangkar visual, 84 persamaan horizontal, sembilan selisih vertikal, dan penolakan sel duplikat. Lulus test aritmatika tidak sama dengan lulus seluruh kelayakan ilmiah.

## 6. Keputusan berikutnya

Milestone 0 selesai untuk **pengadaan dan audit awal**, menyisakan gerbang definisi dan selisih sumber. Prototipe R deskriptif bisa dimulai dengan label bersyarat; topik Jawa Barat tidak perlu diganti. Klarifikasi tertulis: arti satuan lowongan, populasi registrasi, periode stock/flow, serta selisih 1946. Belum ada permintaan resmi yang dikirim atas nama pengguna.

Rujukan artefak: `data/metadata/manifest.csv`, `data/metadata/checksums.csv`, `data/metadata/data_dictionary.csv`, `data/metadata/quality_report.csv`, `data/metadata/horizontal_checks.csv`, `data/metadata/vertical_checks.csv`, `data/metadata/cross_indicator_flags.csv`.
