# PRODUCT REQUIREMENTS DOCUMENT (PRD)
# TalentGage — Offline R-Based Labour Records & Worked Calculations

- **Status**: Spesifikasi produk sementara; audit data Milestone 0 menunggu laporan utama. Bukan baseline data terverifikasi atau bukti aplikasi telah dibangun.
- **Nama produk**: **TalentGage**, dipilih pengguna; judul tetap provisional sampai pemeriksaan nama/merek selesai.
- **Tagline**: *Trace the data. Understand the measure.*
- **Komputasi**: R >= 4.3.0; Shiny, CSS, dan JavaScript untuk antarmuka lokal.
- **Target aksesibilitas**: WCAG 2.2 AA; kepatuhan harus diuji, belum diklaim.
- **Target distribusi wajib**: installer Windows x64 dan macOS arm64/x64 dengan runtime R, tanpa instalasi R/RStudio terpisah oleh pengguna.
- **Baseline OS rencana**: Windows 10/11 x64 dan macOS 13+; matriks dukungan final bergantung kompatibilitas runtime, kebijakan dukungan OS, dan uji mesin bersih. Jangan menjanjikan dukungan aman pada OS yang tidak lagi menerima pembaruan keamanan.
- **Root proyek**: `talentgage/` (root repositori); seluruh direktori proyek memakai `talentgage` huruf kecil.
- **Dokumen kanonis**: `PRD.md` di root; `docs/PRD.md` hanya penunjuk.
- **Tanggal**: 5 November 2026.

## 1. Identitas, pengguna, dan keputusan produk

TalentGage berarti *talent* dalam konteks catatan tenaga kerja dan *gage* sebagai alat ukur. Produk bukan pengukur bakat individu, portal lowongan, atau alat seleksi pelamar. Identitas **Open Measure** memakai G terbuka dengan tiga tanda ukur horizontal; bukan grafik pertumbuhan. Aset dan aturan warna berada di `assets/branding/` dan `docs/BRAND.md`. Nama, domain, dan merek belum dinyatakan tersedia atau bebas konflik.

Pengguna utama: mahasiswa, dosen, dan analis pemula yang perlu membaca catatan administratif ketenagakerjaan Jawa Barat serta memahami perhitungan, bukan hanya menerima hasil. Kebutuhan yang hendak diuji melalui tugas pengguna:

- Impor sumber yang diizinkan dan pahami alasan penerimaan/penolakannya.
- Bedakan definisi, periode, wilayah, dan satuan sebelum membandingkan angka.
- Baca rumus, substitusi nilai, langkah antara, hasil, serta batas interpretasi dengan kecepatan sendiri.
- Jalankan dan ekspor hasil secara offline tanpa lingkungan pengembangan.

Masalah dan manfaat ini merupakan hipotesis produk, bukan hasil riset pengguna yang sudah dilakukan. Keberhasilan dibuktikan melalui tes impor, penelusuran kalkulasi, ekspor, aksesibilitas, dan instalasi; bukan slogan atau angka penggunaan rekaan.

## 2. Batas pengetahuan dan ruang lingkup

### 2.1 Aturan interpretasi

- **Pencari kerja terdaftar bukan total penganggur atau TPT.** Definisi operasional wajib mengikuti catatan tabel sumber. Jangan menganggap semua pencari kerja terdaftar adalah pemegang kartu AK-1; hubungan tersebut harus dibuktikan metadata.
- **Lowongan bukan otomatis postingan, orang, atau kuota posisi.** Simpan satuan sebagaimana sumber. Jangan mengubah label menjadi postingan tanpa bukti.
- **Penempatan bukan otomatis pemenuhan lowongan pada kohor yang sama.** Rasio hanya tersedia bila cakupan, periode, satuan, dan hubungan pembilang/penyebut sepadan; nol penyebut menghasilkan hasil tidak terdefinisi, bukan nol persen.
- **Cakupan 27 kabupaten/kota bukan sampel probabilitas individu.** Target referensi wilayah adalah 18 kabupaten dan 9 kota, diverifikasi terhadap daftar/kode resmi saat audit. Kelengkapan wilayah tidak membuktikan kelengkapan seluruh pekerja atau kualitas pencatatan.
- Korelasi antarwilayah bukan hubungan individu, kausalitas, atau ukuran kinerja daerah. Jangan membuat p-value, interval inferensial, atau regresi sebagai default pada tabel agregat tanpa desain dan model galat yang sah.
- Angka hitungan mentah dipengaruhi ukuran wilayah serta sistem pencatatan. Label tinggi/rendah bukan vonis keberhasilan pembangunan.

### 2.2 MVP wajib dan non-goals

**Wajib**: ingestion CSV/XLSX, audit dua tingkat, ringkasan deskriptif, tabel/grafik lokal, worked calculations lima tahap, provenance dan ekspor, aksesibilitas, keamanan lokal, serta installer kedua platform setelah gate packaging.

**Bersyarat**: asosiasi bivariat hanya untuk pasangan observasi yang sepadan. **Di luar MVP**: PAN/kategori norma, z/T-score, kalkulator ukuran sampel, power, dan angket R&D sebagai modul produk. Tambahkan hanya jika kebutuhan belajar disetujui, metode serta sumber diperiksa, dan tes tersedia. Evaluasi kegunaan aplikasi tetap wajib sebagai kegiatan pengembangan, tidak membutuhkan kalkulator bawaan.

Tidak ada rekrutmen, prediksi machine learning, klaim kausal, scraping yang melanggar ketentuan sumber, atau kewajiban SEM/CFA/GLS/ANOVA untuk tabel administratif sederhana.

## 3. Sumber data, provenance, dan quality gates

### 3.1 Status sumber: audit tertunda

Kandidat awal adalah publikasi BPS *Provinsi Jawa Barat Dalam Angka 2026* dan edisi 2025, dengan catatan administratif Disnakertrans bila tersedia. Judul publikasi tidak menjamin tabel, tahun observasi, maupun kelengkapan yang dibutuhkan. Nomor katalog, tanggal rilis/revisi, nomor tabel, halaman, definisi, dan hak penggunaan harus dikonfirmasi dalam laporan Milestone 0. PRD ini tidak menyatakan kandidat tertentu sudah lolos.

Respons HTTP 200 atau keberhasilan unduh hanya bukti akses, bukan bukti isi valid. Tautan unduh sementara bukan provenance tunggal. Jangan mengasumsikan edisi 2026 berisi data tahun 2026, menggabungkan periode 2024/2025, atau menetapkan nama master CSV sebelum isi diperiksa.

Berkas Karirhub/Paskerid nasional yang tidak memiliki pemetaan kabupaten/kota tidak boleh dijadikan dataset wilayah Jawa Barat. Keberadaan berkas dan hasil auditnya harus dibuktikan laporan, bukan diasumsikan dari dokumen lama. Data yang gagal fitness disimpan terpisah sebagai karantina/audit saja; jangan dipromosikan menjadi data analisis.

### 3.2 Kontrak ingestion

Kolom analitis minimum: `kode_wilayah` atau `nama_wilayah`, `periode`, `indikator`, `nilai`, `satuan`. Jika sumber memiliki jenis kelamin atau dimensi lain, pertahankan dimensi tersebut; total tidak boleh ikut dijumlahkan bersama komponennya. Ini kontrak kebutuhan, bukan klaim nama kolom sumber atau implementasi final; mapping final ditetapkan audit utama.

Metadata wajib: penerbit, judul publikasi, URL halaman sumber dan unduh jika ada, waktu akses, checksum berkas asli, tahun observasi, tabel/halaman, definisi, satuan, catatan simbol/revisi, status lisensi/redistribusi, metode ekstraksi dan pemeriksa. Simpan berkas mentah tanpa menimpa; data turunan harus dapat dilacak ke baris/tabel asal dan aturan transformasi.

### 3.3 Tier 1 — DQ-TECH: dapat dibaca secara aman

- Validasi format nyata, header wajib, encoding/pemisah CSV, sheet/rentang XLSX, tipe numerik, nilai finite, dan batas ukuran berkas/baris yang didokumentasikan. Tolak berkas rusak, formula/makro yang harus dieksekusi, dan format tak didukung; jangan menjalankan konten impor.
- Untuk hitungan: nilai nonnegatif dan bilangan bulat, kecuali sumber secara eksplisit memakai estimasi/satuan lain. Jangan diam-diam mengubah tipe atau memotong pecahan.
- Pertahankan token asli. `-`, `...`, kosong, atau penanda revisi bukan otomatis nol. Konversi berdasarkan legenda resmi; bila ambigu, tandai belum diketahui dan tahan penggunaan analitis. Simpan alasan missing/revisi terpisah dari nilai.
- Deteksi duplikat menurut kunci wilayah–periode–indikator–dimensi. Jangan menjumlahkan duplikat atau memperbaiki nama wilayah tanpa log mapping.
- Gagal: tampilkan lokasi baris/kolom dan perbaikan yang dibutuhkan; dataset aktif sebelumnya tetap utuh. Berhasil parsing belum berarti data layak dianalisis.

### 3.4 Tier 2 — DQ-FIT: layak untuk klaim tertentu

- Wilayah cocok daftar resmi; pisahkan agregat provinsi dari observasi kabupaten/kota. Rekonsiliasi total jika tersedia tanpa mengubah nilai agar cocok; jelaskan selisih pembulatan/coverage.
- Pastikan periode, definisi, unit, dimensi dan cakupan pencatatan konsisten. Jangan menjumlahkan orang dengan postingan atau membandingkan stok dengan arus tanpa dasar.
- Dataset provinsi penuh memerlukan semua 27 wilayah yang cocok; subset tidak boleh diberi label seolah mencakup seluruh Jawa Barat. Missing value dan pengecualian harus terlihat.
- Pasangan korelasi dibentuk menurut kunci identik, bukan urutan baris; jumlah pasangan valid dan yang dikeluarkan wajib tercatat.
- Gagal: mode audit read-only; nonaktifkan analisis/ekspor hasil yang tidak didukung, bukan hanya menu inferensial. Audit tetap dapat diekspor. Analisis subset hanya setelah pengguna memilih cakupan eksplisit yang lolos gate tersendiri, dengan label subset pada setiap keluaran.
- Hasil gate harus memuat pemeriksaan, bukti, severity, status, serta alasan. Tidak ada tombol override yang memberi label terverifikasi tanpa perbaikan dan audit ulang.

Alur: impor, DQ-TECH, DQ-FIT, pemilihan cakupan yang lolos, lalu analisis. Status simulasi/karantina/sumber terverifikasi terpisah dari sekadar sukses parsing.

## 4. Worked calculations lima tahap

Setiap statistik yang tersedia menggunakan hasil dan jejak komputasi R yang sama. JavaScript tidak menghitung ulang statistik. Ubah dataset/filter/metode berarti invalidasi hasil lama dan reset tahapan; jangan memperlihatkan hasil dari state berbeda.

1. **Variabel dan definisi**: indikator, dimensi, periode, satuan, cakupan, provenance, dan status data.
2. **Observasi yang dipakai**: nilai mentah, urutan bila perlu, jumlah total dan valid, daftar pengecualian dengan alasan. Pencilan diberi tanda, bukan otomatis dibuang.
3. **Rumus dan konvensi**: definisi simbol, penyebut, aturan missing, metode kuantil/kelas, asumsi, serta sumber yang dapat diperiksa. Jangan mengganti keterangan metode dengan nama pakar tanpa halaman/edisi relevan.
4. **Substitusi dan langkah antara**: nilai aktual dari dataset aktif, operasi aritmatika, jumlah/urutan/peringkat yang mendasari hasil. Sediakan perluasan seluruh suku; elipsis bukan satu-satunya bukti penjumlahan.
5. **Hasil dan interpretasi**: hasil dengan satuan, n valid, pembulatan tampilan, batas penafsiran, dan hal yang tidak dapat disimpulkan. Presisi internal dipertahankan; ekspor menjelaskan presisinya.

**Contoh didaktik sintetis, bukan data BPS atau hasil Jawa Barat:** tiga observasi berunit orang, 10, 20, 30. Mean = `(10 + 20 + 30) / 3 = 60 / 3 = 20 orang`. Ketiganya wajib berlabel simulasi. Tidak ada angka contoh yang boleh ditampilkan sebagai temuan sumber resmi.

Rujukan belum diperiksa tidak boleh menjadi otoritas UI. Atribusi ambang lima tingkat ke Azwar/Mardapi, tahun “Slovin 1960”, serta ambang kepraktisan Nieveen/Akbar dari versi lama belum diverifikasi dan tidak dipakai sebagai dasar MVP. Bila materi tersebut kelak dibutuhkan, catat edisi, halaman, konteks, rumus tepat dan keterbatasannya sebelum disetujui. Dokumentasi resmi R untuk `sd`, `quantile`, `nclass.Sturges`, `boxplot.stats`, dan `cor` menjadi rujukan implementasi yang dicocokkan dengan runtime terkunci; jangan mengaku halaman tersebut telah diperiksa di audit ini.

## 5. Interaksi, animasi, dan aksesibilitas

- Shiny mengelola state tahap, misalnya `reactiveVal(current_step)`. CSS menangani opacity/highlight singkat; JavaScript hanya navigasi/fokus dan interaksi antarmuka.
- Kontrol wajib: **Langkah Sebelumnya**, **Langkah Selanjutnya**, **Tampilkan Semua Langkah**, dan **Ulangi Langkah**. Replay mengulang penyorotan saja, tidak mengubah data.
- Kecepatan pengguna menjadi default; tidak ada auto-advance wajib atau animasi yang harus selesai sebelum konten dapat dibaca. Auto-advance bukan kebutuhan MVP. Jika nanti ditambahkan, harus opt-in dengan Pause/Stop dan tidak mengambil alih Space global.
- Tombol HTML semantik, urutan Tab logis, fokus terlihat, nama aksesibel, serta indikator “Langkah x dari 5”. Enter/Space mempertahankan perilaku tombol. Panah kiri/kanan hanya aktif saat fokus berada di navigator, bukan di input, tabel, atau widget lain; tidak boleh menjebak keyboard.
- Perubahan tahap diumumkan singkat melalui status aksesibel; jangan membaca ulang semua angka atau mencuri fokus saat update biasa. Tampilkan rumus sebagai teks yang dapat diseleksi, dengan alternatif linear yang dapat dibaca screen reader.
- Grafik selalu punya judul, satuan, caption dan alternatif tabel; warna bukan satu-satunya pembeda. Pesan error/status memakai teks dan tidak hanya merah/hijau. Zoom 200%, reflow sampai 320 CSS px, dan target sentuh minimal sesuai WCAG 2.2 AA harus diuji.
- Kontras teks minimal 4.5:1 untuk teks normal, 3:1 untuk teks besar dan komponen/fokus sesuai kriteria terkait. Palet merek bukan bukti semua kombinasi lolos.
- `prefers-reduced-motion: reduce` mematikan animasi/transisi/transformasi dekoratif tanpa menyembunyikan informasi. Tidak ada looping loader, partikel, bouncing, kedipan, atau count-up angka yang menghambat pemahaman. Progres pekerjaan panjang memakai teks/progres terukur dan opsi batal bila aman.
- Tampilan semua langkah dan ekspor cetak selalu statis, lengkap, terbaca tanpa hover. Semua font, skrip, style, dan bantuan dibundel lokal; tidak bergantung CDN.

## 6. Modul analisis dan keluaran

### 6.1 Deskriptif teritorial — wajib

Untuk indikator yang benar-benar tersedia: pencari kerja terdaftar, lowongan terdaftar, penempatan; dimensi laki-laki/perempuan/total hanya bila sumber menyediakannya. Label dan satuan mengikuti audit, bukan dugaan.

- Tabel sumber/filter, n valid/missing, jumlah, mean, median, minimum, maksimum, range, kuartil, IQR, dan SD.
- `sd()` R memakai penyebut `n - 1`; beri label **SD dengan penyebut n−1**, bukan galat baku atau bukti sampel acak. Jika ringkasan populasi wilayah lengkap memerlukan penyebut n, sediakan sebagai pilihan metode eksplisit dengan rumus dan label berbeda, bukan perubahan tersembunyi.
- Kuartil memakai `quantile(..., type = 7)` yang disebutkan pada langkah/ekspor. Boxplot R menggunakan hinges `boxplot.stats()` yang dapat berbeda dari kuartil type 7; jelaskan whisker/hinges secara terpisah, jangan menyebut keduanya identik.
- Grafik batang, histogram dengan aturan kelas/break yang terlihat (opsi Sturges via base R), dan boxplot. Tandai kandidat pencilan berdasarkan konvensi yang dinyatakan; jangan otomatis menghapusnya.
- Perbandingan mean/median menjelaskan kemencengan tanpa menganggap penyebab industrialisasi atau mutu daerah. Skewness/kurtosis bukan kewajiban MVP; tambah hanya dengan definisi estimator dan kebutuhan jelas.
- Tangani vektor kosong/semua missing, satu observasi, nilai konstan, nilai sangat besar, serta pembulatan lokal. Nilai tidak terdefinisi ditampilkan sebagai demikian, bukan `NaN` tanpa penjelasan atau nol palsu.

### 6.2 Asosiasi — bersyarat

Scatter plot serta Pearson dan Spearman eksploratif hanya setelah DQ-FIT pasangan lolos. Tampilkan n pasangan, ties, daftar pengecualian, keterbatasan pencilan/linearitas dan cakupan. Spearman bukan jaminan bebas masalah metodologis. Jika pasangan kurang dari tiga atau varians salah satu vektor nol, tampilkan alasan tidak dihitung. Tidak ada p-value default atau klaim sebab-akibat/generalisasi individu.

### 6.3 Ekstensi — tidak menghalangi MVP

PAN lima tingkat/z/T-score, kalkulator Cochran/power/Slovin, serta angket kepraktisan tidak wajib dibangun atau dibundel. Bila kategori relatif disetujui kelak, definisikan batas interval tanpa tumpang tindih, perilaku SD nol, konteks pemakaian, dan larangan mengartikan label sebagai mutu daerah. Tidak ada ambang yang diklaim baku tanpa verifikasi bibliografi. Kalkulator sampel tidak diterapkan pada 27 wilayah seolah sampel individu.

### 6.4 Ekspor dan reproduksibilitas — wajib

Ekspor tabel CSV dan laporan HTML lokal/cetak memuat filter, sumber/checksum, metode/versi R, n valid/pengecualian, jejak lima tahap, status audit dan simulasi, waktu pembuatan, satuan dan pembulatan. Grafik disimpan PNG/SVG lokal dengan caption. Ekspor harus cocok hasil layar pada state yang sama. Teks impor di-escape; CSV menetralkan formula injection untuk sel teks berawalan operator spreadsheet tanpa merusak nilai numerik sah. Tidak ada HTML/JavaScript impor yang dieksekusi. Cegah path traversal dan penimpaan tanpa persetujuan; tulis atomik agar kegagalan tidak merusak hasil lama.

## 7. Arsitektur, dependensi, dan nonfunctional requirements

### 7.1 R sebagai satu-satunya mesin statistik

Gunakan base R/`stats`/`graphics` dahulu: `mean`, `median`, `sd`, `quantile`, `table`, `cut`, `cor`, perangkat PNG/SVG. Shiny menjalankan reaktivitas lokal; CSS/vanilla JavaScript menampilkan hasil. `bslib` dapat dipakai untuk tema/layout; `readxl` untuk XLSX tanpa Java. Versi minimum awal `shiny >= 1.8.0`, `bslib >= 0.6.0`, `readxl >= 1.4.0` bukan pin rilis: pilih versi terpelihara yang kompatibel, audit, lalu kunci dependensi transitif dan runtime per arsitektur, misalnya lewat `renv` pada tahap packaging.

Jangan menambah `ggplot2` bila grafik native memenuhi kebutuhan; jangan mengimpor `lavaan`, `car`, `lmtest`, `ez`, `nlme`, atau `officer` hanya karena pernah ada di prototipe. Tidak ada bukti bahwa paket-paket itu sudah dihapus dari aplikasi produksi; dokumen ini spesifikasi.

Pemisahan tanggung jawab rencana, bukan scaffolding yang sudah tersedia:

```text
talentgage/
  PRD.md                 # spesifikasi kanonis
  app.R                  # kelak: UI/server Shiny
  R/                     # kelak: schema, ingestion, audit, deskriptif,
                         # asosiasi bersyarat, worked steps, ekspor
  www/                   # kelak: CSS/JS lokal
  assets/branding/        # identitas, bukan kode aplikasi
  docs/                  # audit, merek, metode, distribusi
  tests/                 # pemeriksaan R mandiri dan integrasi kelak
  data/                  # sumber asli/hasil audit sesuai keputusan Milestone 0
```

Nama dan pembagian file R final mengikuti implementasi utama; jangan membuat modul kategorisasi/kalkulator kosong untuk penggunaan hipotetis.

### 7.2 Keandalan, performa, dan privasi

- Fungsi statistik murni dan dapat diuji terpisah UI. Error impor, ekspor, dan startup tidak menghilangkan dataset/hasil terakhir yang sah. Pekerjaan yang gagal memberi alasan dan cara pemulihan.
- Rilis terpasang tidak mengunduh paket, menjalankan installer dependensi, atau menghubungi layanan analitik. Tidak ada telemetry, login, cloud upload, atau update jaringan tanpa keputusan produk dan persetujuan eksplisit baru.
- Hanya data agregat dalam ruang lingkup. Deteksi/peringatkan kolom pribadi tak diharapkan; jangan memasukkannya ke log/laporan otomatis. Simpan data pengguna di lokasi writable per pengguna, bukan dalam bundle aplikasi. Direktori sementara dibersihkan secara aman saat exit/crash recovery.
- Ukuran installer, RAM, waktu startup, dan latensi kalkulasi **belum diukur**. Spike harus mencatat mesin/OS/arsitektur, versi paket, ukuran dataset, jumlah percobaan, ukuran terkompresi/terpasang, cold start, median/p95 latensi, dan RAM puncak. Tetapkan anggaran penerimaan berdasarkan bukti sebelum gate rilis; jangan menyebut 120–150 MB sebagai ukuran tercapai atau janji.
- UI tetap responsif terhadap status/error dan dapat digunakan offline. Perhitungan dataset sama dan metode sama harus menghasilkan nilai yang sama dalam toleransi floating-point yang dijelaskan.

## 8. Desktop, keamanan, dan distribusi

### 8.1 Pilihan shell: spike, bukan keputusan teknologi final

Electron adalah kandidat untuk mengemas Shiny dan runtime R, bukan kewajiban produk. Spike membuktikan ukuran, lifecycle, keamanan, redistribusi runtime dan paket native, serta build lintas arsitektur. Alternatif hanya diterima jika menghasilkan pengalaman instalasi offline dan keamanan setara. Installer Windows serta macOS tetap target wajib, tidak boleh diganti menjadi “jalankan R console” sebagai hasil akhir.

Jika Electron dipilih: main process menyalakan R dengan argumen terstruktur tanpa shell interpolation; renderer menampilkan Shiny dari origin lokal yang tepat. `contextIsolation: true`, `nodeIntegration: false`, sandbox aktif, API preload/IPC minimal dengan validasi pengirim dan input. Tidak ada akses Node langsung dari konten impor.

### 8.2 Server lokal dan lifecycle — wajib untuk shell apa pun

- Bind eksplisit ke `127.0.0.1`, bukan semua interface. Gunakan port dinamis dan handshake port siap dari child process atau mekanisme yang mencegah race perebutan port; jangan mengasumsikan Shiny menerima `port = 0` tanpa uji.
- Healthcheck bertenggat memverifikasi identitas sesi aplikasi, bukan sembarang HTTP 200. Buka window hanya saat siap; tampilkan error/log ringkas jika R hilang, port bentrok, startup timeout, atau runtime crash.
- Gunakan token sesi acak melalui bootstrap aman dan validasi Origin/Host serta koneksi WebSocket. Loopback bukan autentikasi; situs asing tidak boleh mengirim perintah atau membaca dataset lokal. Jangan mencatat token atau mengeksposnya ke URL/situs eksternal.
- Izinkan hanya origin aplikasi yang tepat termasuk port dan resource lokal yang diperlukan. Blokir navigasi/popup/download tak diharapkan, konten remote, serta API berbahaya. Tautan sumber eksternal hanya dibuka di browser OS setelah aksi pengguna, tidak di renderer berprivilege.
- Validasi input, escape keluaran dan tetapkan kebijakan konten yang kompatibel dengan Shiny setelah pengujian; jangan mematikan proteksi demi kemudahan. Renderer tak dipercaya tidak boleh mengakses filesystem lewat IPC generik.
- Tutup window berarti shutdown R dan child process dengan grace period lalu terminasi terbatas pada proses milik aplikasi; implementasikan perilaku khusus Windows, jangan mengandalkan SIGTERM Unix saja. Tangani crash, retry, multi-instance, dan log tanpa membunuh proses R pengguna lain.

### 8.3 Artefak dan gate distribusi

| Target | Output rencana | Pembuktian wajib |
|---|---|---|
| Windows x64 | installer `.exe`, kandidat NSIS | runtime R/paket native x64, instal/uninstal per pengguna, signature dan kebijakan SmartScreen |
| macOS arm64 | `.dmg` berisi `.app` arm64 | runtime/paket native arm64, signing Developer ID dan notarization/stapling |
| macOS Intel x64 | `.dmg` berisi `.app` x64 | runtime/paket native x64, signing dan notarization; tes asli atau lingkungan yang dinyatakan |

Build contoh boleh bernama `TalentGage-<version>-<arch>.<ext>`; belum ada klaim file tersebut tersedia. Setiap arsitektur memiliki manifest versi, checksum artefak, lisensi/notices, dan bukti uji. Jangan menjanjikan universal binary atau runtime portable yang relocatable sebelum dibuktikan.

Distribusi umum menggunakan mekanisme signing/notarization yang berlaku, verifikasi checksum, serta petunjuk instalasi normal. Jangan menginstruksikan pengguna menonaktifkan SmartScreen/Gatekeeper, menghapus atribut karantina, atau melewati peringatan keamanan sebagai prosedur standar. Build pengembangan yang belum ditandatangani harus dilabeli untuk lingkungan pengujian terkontrol, bukan dianggap siap rilis; biaya/kredensial signing memerlukan persetujuan terpisah.

## 9. Pengujian dan kriteria penerimaan

Semua poin berikut persyaratan masa depan, bukan laporan lulus. Gunakan pemeriksaan R mandiri berbasis `stopifnot()`/assert sebelum framework tambahan dibutuhkan.

### 9.1 Kalkulasi dan data

- Golden fixtures kecil dihitung manual: data simetris/miring, nol, duplikat/ties, konstan, kosong, n=1, NA sebagian/semua, angka sangat besar. Uji mean, median, kedua konvensi SD jika tersedia, kuartil type 7, hinges boxplot, IQR, range, histogram dan korelasi bersyarat.
- Cocokkan jejak langkah dan hasil akhir dengan fungsi yang sama; uji pembulatan, locale desimal/ribuan, filter, perubahan state, daftar pengecualian dan presisi ekspor. Contoh sintetis 10/20/30 harus memberi mean 20.
- Uji schema/encoding, berkas rusak/oversize, token ambigu, negatif/pecahan, duplikat, mapping kode, agregat ke-28, periode campur, total bersama komponen, nasional tanpa wilayah, mismatch satuan, dan pasangan yang tak lengkap. Tidak boleh ada analisis “berhasil” dari gate gagal.
- Dataset asli hanya dinyatakan siap jika provenance, pemeriksaan tabel, kelengkapan/ketidaklengkapan, definisi dan hak penggunaan tercatat. Ketidaktersediaan data adalah hasil audit sah, bukan alasan mengisi angka buatan.

### 9.2 UI, keamanan, dan ekspor

- Uji keyboard saja, screen reader, focus state, reduced motion, zoom/reflow, kontras, grafik bertabel, semua langkah statis dan cetak. Tes nyata diperlukan sebelum menyebut kepatuhan WCAG.
- Uji HTML/script injection, formula CSV, path traversal, konflik overwrite, impor yang dibatalkan/gagal, token/Origin/Host, konten eksternal, IPC jika ada, serta tidak adanya kebocoran jaringan dan data pribadi dalam log.
- Ekspor memuat provenance, metode, n, status dan watermark yang konsisten dengan layar; kegagalan menulis tidak merusak berkas lama.

### 9.3 Instalasi dan lifecycle

Pada mesin bersih tanpa R/RStudio/Node atau paket pengembangan, untuk masing-masing OS/arsitektur yang diklaim: instal sebagai pengguna standar, first launch offline, impor, audit, kalkulasi, navigasi langkah, ekspor, tutup, buka ulang, upgrade, uninstall dan kebijakan retensi data. Uji path berspasi/non-ASCII, lokasi read-only, port bentrok, startup timeout, runtime crash, multi-instance, dan tidak ada orphan process.

Catat mesin fisik/VM/emulasi; emulasi saja bukan bukti uji native. Verifikasi signature/notarization dan checksum artefak yang sama dengan yang didistribusikan. Windows dan kedua arsitektur macOS belum dinyatakan lulus sebelum bukti masing-masing tersedia.

### 9.4 Data simulasi

Jika dibutuhkan untuk UI, gunakan dataset sintetis terpisah dengan provenance generator/fixture, bukan dicampur dengan data asli. Setiap layar, grafik, worked steps dan ekspor memuat:

> PERINGATAN: DATA SIMULASI UNTUK UJI REKAYASA SISTEM — BUKAN UNTUK KESIMPULAN RISET AKADEMIK.

Label melekat pada identitas dataset, tidak hilang hanya karena parsing dan fitness teknis lolos. Untuk beralih ke sumber nyata, pilih dataset nyata yang telah diaudit; jangan menghapus watermark dari dataset sintetis.

## 10. Roadmap dan gerbang keputusan

| Tahap | Pekerjaan | Bukti keluar |
|---|---|---|
| Milestone 0 — audit sumber | periksa sumber yang diizinkan, dokumen asli, tabel/definisi, wilayah/periode, lisensi, ekstraksi dan validasi | laporan utama dengan status setiap kandidat, provenance, master hanya bila layak, temuan gate dan keterbatasan; saat PRD ditulis masih menunggu |
| Milestone 1 — R core | ingestion, audit, deskriptif, asosiasi yang memenuhi syarat, jejak perhitungan dan ekspor | tes mandiri serta fixtures manual lulus, tanpa modul opsional yang belum disetujui |
| Milestone 2 — Shiny | UI lokal, navigasi user-paced, audit terlihat, tabel/grafik, reduced motion | skenario tugas, aksesibilitas dan ekspor diuji; berjalan lewat R console hanya keluaran antara |
| Milestone 3 — spike dan packaging | uji shell, runtime relocation, dependensi native, keamanan dan performa; tetapkan shell dan anggaran terukur | keputusan berbukti, installer Windows/macOS target, hasil mesin bersih dan signing/notarization; bukan klaim otomatis selesai |
| Milestone 4 — evaluasi dan rilis | uji tugas mahasiswa/dosen, catat kegagalan dan revisi, dokumentasi metode/instalasi/legal | laporan hasil aktual beserta n/metode evaluasi, bukti semua gate, artefak berchecksum dan notices |

Milestone 0 tidak dianggap selesai oleh revisi merek/PRD ini. Bila sumber tidak layak, hentikan klaim analisis riil dan pilih alternatif melalui keputusan yang dicatat. Tidak ada janji “100% akurat” atau angka kepraktisan tanpa data evaluasi.

## 11. Legalitas, bibliografi, dan dokumentasi pendamping

- Ketersediaan publik bukan lisensi blanket untuk semua penggunaan/redistribusi. Periksa ketentuan BPS, Disnakertrans, Paskerid/Kemnaker atau penerbit setiap berkas. Catat izin, atribusi, dan batas redistribusi per sumber; jika belum jelas, jangan membundel dataset dalam installer. Tetap tampilkan sitasi sumber pada hasil.
- Lisensi kode aplikasi belum ditetapkan oleh PRD ini. MIT hanya usulan sampai pemegang hak menyetujui dan berkas lisensi ada. R dan setiap dependensi membawa lisensi masing-masing; jangan menyebut seluruh ekosistem R berlisensi tunggal. Audit kewajiban bundling, notices dan source-offer bila relevan sebelum distribusi.
- Dokumentasi metode harus menyebut rumus/konvensi yang benar-benar dipakai dan rujukan yang diperiksa, bukan bibliografi rekaan. Ambang psikometrik dan kategori kepraktisan tidak dianggap sah untuk data tenaga kerja hanya karena nama ahli dicantumkan.
- `docs/BRAND.md`: sumber dan pemakaian logo Open Measure; font wordmark belum di-outline; pemeriksaan merek belum dilakukan.
- `docs/UNSLOP.md`: status alat dan batas bukti editorial. Pemeriksaan manual bukan profil empiris atau hasil generator otomatis.
- Laporan audit data dan hasil instalasi/benchmark ditambahkan oleh pelaksana tahap terkait; tautan final diperbarui setelah berkas nyata tersedia. Jangan membuat placeholder berisi klaim lulus.
