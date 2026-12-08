# TalentGage — Rencana Migrasi React + R dan Redesign UX

Tanggal: 2026-11-23
Status: migrasi inti React + R dibangun dan diuji 2026-11-23; review UI ship pada lingkup desktop/mobile. Bukti aktual: docs/REACT_VERIFICATION.md dan README.md. Uji pengguna, konformansi penuh aksesibilitas, dan distribusi desktop tetap terbuka. Snapshot rencana di bawah bersifat historis. Backend memakai httpuv/jsonlite/openssl yang sudah terpasang, bukan menambah plumber.
Workspace: `.` (root repositori `talentgage`)
Spesifikasi UI pendamping: `DESIGN.md` (draft awal diarsipkan, spesifikasi aktual di root repositori)

## 1. Keputusan dan batas persetujuan

Disetujui pengguna:
- Fokus pengalaman: belajar hitungan, bukan dashboard pemantauan.
- Redesign menyeluruh, bukan sekadar perubahan warna.
- UI React + TypeScript + Tailwind; R tetap mesin komputasi.
- Memory disimpan di vault aktif, folder `Projects/TalentGage/`.

Belum diputuskan:
- Komposisi visual final setelah review konsep.
- Shell desktop, signing, dan strategi bundling runtime per OS.
- Anggaran performa berdasarkan benchmark nyata.
- Hak redistribusi dataset dan lisensi rilis.

Mode Build diizinkan pengguna setelah plan disetujui. Dokumen ini adalah snapshot rencana; catatan implementasi dan bukti aktual dicatat terpisah agar rencana tidak disalahartikan sebagai pekerjaan selesai.

## 2. Tujuan dan non-goals

Tujuan: mahasiswa, dosen, dan analis pemula dapat memilih konteks data, memahami hasil, menelusuri lima tahap perhitungan, dan menjelaskan batas interpretasi tanpa menerjemahkan istilah implementasi.

Target migrasi pertama: seluruh kemampuan prototipe bundled saat ini berjalan pada React + API R, dengan masalah UX yang ditemukan diperbaiki.

Bukan bagian migrasi pertama:
- Upload CSV/XLSX, akun, cloud, telemetry, kolaborasi, atau AI chat.
- Statistik inferensial, rasio penempatan/lowongan, ranking mutu daerah.
- Framework SSR, microservices, database baru, state manager global, atau design-system package terpisah.
- Installer dianggap selesai hanya karena browser lokal berhasil.

Impor, ekspor lengkap, dan installer tetap kewajiban roadmap PRD, bukan dihapus. Pengirimannya memiliki gate tersendiri setelah fondasi migrasi stabil.

## 3. Baseline dan bukti audit

Implementasi sekarang:
- `app.R`: UI/server Shiny.
- `R/01_descriptive.R`: fungsi statistik murni.
- `R/02_worked_steps.R`: lima tahap dan hasil dari komputasi yang sama.
- `assets/styles.css`, `www/css/talentgage.css`, `www/js/nav.js`: styling/interaksi lokal.
- `tailwind.config.cjs`: scan R/JS, preflight dimatikan.
- `package.json`: build Tailwind CLI lokal dan tes R.

Bukti sesi audit:
- `tests/test_calculations.R` lulus.
- `tests/test_app.R` lulus melalui testServer; bukan tes browser.
- 162 kombinasi indikator/dimensi/cakupan/statistik/penyebut cocok antara ringkasan dan trace.
- R 4.6.1 dan Shiny 1.14.0 terdeteksi; bukan keputusan pin runtime distribusi.
- Review Impeccable dua agent: kesehatan heuristik 20/40; skor penilaian sumber, bukan statistik peserta.
- Detector: dua kemunculan satu pola side-tab pada CSS sumber dan build; bukan dua cacat UX.
- Belum ada inspeksi render TalentGage atau uji pengguna pada audit ini.

Masalah prioritas:
1. Label jumlah ambigu, header internal Inggris, format angka berbeda.
2. Status +1.946 dipakai pada semua trace meski konteks indikator berbeda.
3. Perubahan penyebut SD mereset mean/median; mode semua langkah menyimpan posisi tersembunyi.
4. Loading/error/recovery belum menjadi alur produk yang jelas.
5. Ringkasan dan grafik mendahului pengalaman belajar; bobot kartu seragam.

## 4. Arsitektur target

### Frontend
- React + TypeScript strict; Vite untuk development dan build aset statis.
- Tailwind dan CSS lokal. Periksa versi binary Tailwind yang ada sebelum memilih integrasi; jangan menaikkan major tanpa alasan.
- Gunakan satu jalur build CSS yang jelas untuk frontend baru. Shiny lama tetap memakai CSS lamanya selama transisi.
- Native HTML terlebih dahulu. React hooks cukup untuk state; tanpa Redux/Zustand/React Query pada kebutuhan awal ini.
- Tidak memakai router sampai benar-benar ada beberapa route. Navigasi bagian dan tahap tidak membutuhkan router.
- Node diperlukan untuk development/build, bukan otomatis runtime pengguna.

### Backend
- R dengan plumber sebagai lapisan HTTP lokal minimal; dependency dan kompatibilitas diaudit sebelum ditambahkan.
- Fungsi statistik murni tetap terpisah dari HTTP dan UI.
- R membentuk hasil numerik, display string Indonesia, konteks, status audit, dan trace terstruktur.
- Grafik dibuat R menggunakan graphics/grDevices, bukan agregasi ulang di frontend.
- R mengelola ekspor pada tahap keluaran; data ekspor berasal dari snapshot hasil yang sama.

### Pembagian state
- React: pilihan kontrol, tahap aktif, detail terbuka, mode satu/semua tahap, request pending/error.
- R: validasi request, pemilihan data, statistik, metode, provenance, audit, interpretasi.
- Tidak ada dua salinan state tahap di React dan Shiny untuk UI baru.
- Shiny dipertahankan sementara sebagai baseline pembanding, bukan mesin state tambahan bagi React.

## 5. Kontrak API minimal

Gunakan satu origin lokal untuk aplikasi produksi. Vite dev proxy meneruskan `/api` ke R saat development; jangan mengatasi integrasi dengan wildcard CORS.

Endpoint rencana:
- `GET /api/health`: kesiapan layanan dan identitas instance yang dapat diverifikasi launcher; bukan payload data pengguna.
- `GET /api/meta`: opsi valid, identitas dataset, kemampuan yang tersedia, status global sumber.
- `POST /api/analysis`: konteks pilihan menjadi satu hasil lengkap.

Request analysis:
- `request_id`: ID korelasi dengan panjang terbatas; bukan token keamanan.
- `dataset_id`: hanya ID dataset bundled yang diizinkan; tidak pernah path filesystem.
- `indicator`: `pencari_kerja | lowongan | penempatan`.
- `sex`: `L | P | Total`.
- `scope`: `Semua | Kabupaten | Kota`.
- `statistic`: `mean | median | sd`.
- `denominator`: `n-1 | n`.

Validasi di R wajib, meski frontend memakai TypeScript:
- JSON valid, content type sesuai, ukuran body dibatasi, objek dan field scalar sesuai kontrak.
- Tolak field tidak dikenal, field duplikat bila parser dapat menerima ambigu, enum invalid, vektor sebagai scalar, dan nilai kosong.
- Tidak menerima ekspresi R, nama fungsi arbitrer, shell command, atau path dari client.

Respons sukses memuat:
- `schema_version`, `request_id`, `dataset_id`/fingerprint, konteks lengkap.
- `summary`: key stabil, nilai numerik/null, display string, label Indonesia.
- `steps`: lima tahap ber-ID stabil, judul, blok narasi/rumus, baris tabel terstruktur, hasil.
- `audit`: status dataset global dan rekonsiliasi indikator/dimensi dengan cakupan eksplisit.
- `provenance`: sumber, periode, halaman, checksum, konvensi, versi R.
- `chart`: grafik R dan alternatif tabel dari konteks sama bila diminta permukaan UI.

Aturan angka:
- NA yang tidak terdefinisi dikirim sebagai null dengan alasan, bukan string NaN/Inf atau nol palsu.
- Nilai non-finite/overflow ditolak atau diberi status tidak terdefinisi sesuai kontrak fungsi, tidak disembunyikan.
- Display string dari R konsisten; React tidak menghitung atau membulatkan ulang angka statistik.
- Presisi penuh tersedia terpisah. Dataset hitungan saat ini berada dalam batas integer aman JSON/JavaScript; perlu gate baru sebelum mendukung nilai di luar batas itu.
- Format label presentasi tidak mengubah nama internal atau perhitungan.

Respons gagal memuat kode stabil, pesan Indonesia, field terkait jika ada, dan tindakan pemulihan yang benar-benar tersedia. Pesan internal/path/stack trace tidak dikirim ke pengguna.

## 6. Sinkronisasi hasil dan interaksi

- Satu request menghasilkan ringkasan, trace, dan konteks yang konsisten.
- React menggunakan AbortController dan pengecekan request ID agar respons lama tidak menimpa pilihan terbaru.
- Membatalkan fetch tidak dianggap otomatis menghentikan komputasi R; backend tetap punya batas waktu/pekerjaan yang wajar.
- Saat update, hasil terakhir boleh tetap terlihat dengan label konteks lama dan status memperbarui; tidak boleh dianggap hasil pilihan baru.
- Pergantian tahap atau membuka detail tidak memanggil komputasi ulang.
- Reset trace ketika dataset, indikator, dimensi, cakupan, atau statistik berubah.
- Perubahan penyebut saat mean/median tidak mereset tahap; ringkasan SD tetap diperbarui jika memang memakai pengaturan tersebut.
- Mode semua tahap memiliki aksi eksplisit kembali ke tahap terpilih; prev/next tidak diam-diam memakai posisi tersembunyi.
- Tidak ada cache lintas sesi, retry loop, atau optimistik angka statistik pada tahap awal.

## 7. Audit data dan bahasa keluaran

Gunakan metadata `data/metadata/vertical_checks.csv`, bukan konstanta +1.946 untuk semua hasil.
- Pencari kerja: L +1.083; P +863; Total +1.946.
- Lowongan/penempatan: rekonsiliasi angka 0, bukan otomatis lolos seluruh fitness.
- Subset kota/kabupaten tidak dibandingkan dengan total provinsi penuh sebagai rekonsiliasi setara.
- Status global dataset tetap menyebut batas satuan, kohor, definisi, dan selisih yang belum selesai.
- Label jumlah nilai dibedakan dari n wilayah.
- Tabel, hasil, grafik, dan cetak menyebut konteks yang sama.

## 8. Sistem visual dan komponen

Ikuti `DESIGN.md` pendamping sebagai draft kebutuhan dan aturan; pilih konsep visual sebelum implementasi penuh.

Komponen awal hanya yang diperlukan:
- App shell, context controls, audit notice.
- Calculation workspace, step navigation, step content.
- Summary strip, data table, distribution view.
- Inline status/error dan disclosure.

Pembagian file mengikuti tanggung jawab nyata. Jangan membuat satu file per elemen HTML atau library komponen untuk satu aplikasi.

Tanpa component kit tambahan pada baseline. Tambah primitive aksesibilitas terpelihara hanya bila kebutuhan seperti dialog kompleks muncul dan native HTML tidak cukup; bukan karena ingin mengikuti tren.

## 9. Struktur file yang diusulkan

Struktur akhir menyesuaikan implementasi minimum:

```
app.R                         # baseline Shiny selama transisi
R/01_descriptive.R            # core dipertahankan
R/02_worked_steps.R           # trace distrukturkan tanpa mengubah aritmetika
R/api.R                       # route dan startup API lokal
R/presentation.R              # format/context adapter jika cukup substansial
frontend/
  index.html
  src/main.tsx
  src/App.tsx
  src/api.ts
  src/styles.css
  src/components/             # hanya komponen yang benar-benar digunakan
  vite.config.ts
  tsconfig.json
  package.json
  package-lock.json
  dist/                       # output build; tidak diedit manual
tests/                        # gunakan direktori tests yang sudah ada
```

Gunakan satu package manifest frontend, bukan workspace monorepo baru. Script root existing tetap dipertahankan/diarahkan seperlunya. Jangan menimpa file user atau menghapus baseline sebelum gate parity.

## 10. Tahapan dan gate penerimaan

### Tahap A — Persiapan dan keputusan visual
- Periksa perubahan repo terbaru, runtime, dependency, serta versi Tailwind.
- Rekam baseline tes dan render Shiny pada ukuran target.
- Buat PRODUCT.md ringkas dari keputusan disetujui dengan rujukan PRD kanonis, bukan PRD saingan.
- Jalankan pemilihan konsep Impeccable mode Operate dengan bagian Read; ajukan komposisi berbeda, bukan recolor.
- Konfirmasi konsep pengguna; rekam direction contract development-only sebelum membangun.
Gate: task flow, konsep, batas scope, dan sumber kebenaran disepakati.

### Tahap B — Adapter R dan API
- Tambah kontrak data, validasi, format konsisten, status audit kontekstual.
- Pertahankan API fungsi inti sejauh mungkin; migrasikan trace ke field terstruktur dengan tes parity.
- Tambah satu tes R mandiri untuk kontrak dan kegagalan utama.
Gate: semua tes core lulus, 162 kombinasi cocok, request invalid ditolak, tidak ada konteks campuran.

### Tahap C — Vertical slice React
- Bangun satu alur lengkap: pilih konteks, minta analysis, baca lima tahap.
- Tangani pending/error, respons balapan, keyboard, dan reduced motion dari awal.
- Jangan membuat seluruh halaman statis sebelum satu alur backend nyata bekerja.
Gate: hasil nyata dari R tampil end-to-end tanpa komputasi statistik JavaScript.

### Tahap D — Redesign penuh
- Terapkan konsep terpilih pada ringkasan, grafik/tabel, sumber, mobile, dan semua state.
- Ganti istilah internal, perbaiki logo/sidebar, perataan angka, dan kontrol kontekstual.
- Tambah motion bermakna setelah alur stabil.
Gate: semua kemampuan prototipe ada, belajar-first nyata pada viewport awal, tidak ada tombol mati tanpa penjelasan.

### Tahap E — Keluaran dan ketahanan
- Implementasi tampilan cetak dari snapshot R yang sama: konteks, lima tahap, sumber/status lengkap.
- Pisahkan cetak terverifikasi dari fitur ekspor file yang belum dibangun.
- CSV/HTML/grafik ekspor mengikuti PRD bila disertakan pada milestone berikutnya: escaping, formula injection, penulisan atomik, dan konflik overwrite ditangani.
Gate: cetak tidak bergantung accordion terbuka atau tahap aktif; tidak ada hasil salah konteks.

### Tahap F — QA dan evaluasi
- Ulangi review dua-agent Impeccable: desain dan bukti teknis secara terpisah.
- Periksa render desktop 1440/1024, tablet 768, mobile 390, serta reflow 320 CSS px; tambah ukuran pengguna bila tersedia.
- Uji zoom 200%, reflow ekuivalen 400%, keyboard, screen reader, reduced motion, font panjang, gagal API, dan rapid filter changes.
- Uji offline dan permintaan jaringan untuk memastikan tidak ada ketergantungan CDN/telemetry.
- Catat cold start dan waktu respons aktual sebelum membuat anggaran performa.
- Lakukan uji formatif peserta nyata; analisis menggunakan R.
Gate: blocker tugas dan cacat keamanan/aksesibilitas material yang diketahui ditutup; batas verifikasi dilaporkan, bukan ditutupi skor.

### Tahap G — Dokumentasi dan handover
- Finalisasi DESIGN.md dari implementasi terverifikasi; draft bukan otoritas atas hasil yang belum dibangun.
- Rekam dependency, cara run/build/test, batas produk, dan keputusan packaging yang masih terbuka.
- Sinkronkan tiga catatan Obsidian dengan bukti dan status.
- Putuskan penghentian UI Shiny setelah parity dan persetujuan; jangan hapus sebelum ada pengganti teruji.
Gate: penerus dapat menjalankan tes dan membedakan rencana, implementasi, dan hasil validasi.

## 11. Keamanan dan distribusi

- Bind API ke loopback secara eksplisit; jangan expose ke LAN sebagai default.
- Origin/Host divalidasi. CORS bukan autentikasi dan loopback bukan batas kepercayaan yang cukup.
- Gunakan token sesi acak untuk akses API aplikasi; token tidak ditempatkan di URL/log atau localStorage persisten.
- Pilih bootstrap token aman saat desain launcher; jangan membuat token statis yang dibundel ke JavaScript.
- Frontend production dan API dilayani origin lokal yang sama; resource eksternal tidak diperlukan.
- Metadata endpoint tidak membocorkan path file atau informasi sensitif.
- Error tidak menghapus dataset/hasil sah; logging lokal minimal tanpa kredensial.
- Grafik R tidak disisipkan sebagai SVG mentah dari input tidak tepercaya. Preferensi awal grafik raster R dengan alt dan tabel; payload/ukuran dibatasi.
- Launcher kelak memverifikasi readiness/identitas sesi, mengelola port, timeout, shutdown, crash, dan multi-instance.
- Installer membutuhkan runtime R dan paket kompatibel per arsitektur. Windows x64 dan macOS arm64/x64 tetap diuji terpisah.
- Electron belum dipilih. Tidak menyatakan aman/siap rilis sebelum lifecycle, signing, lisensi, dan mesin bersih diuji.

## 12. Evaluasi UX dengan R

Kerangka:
- Nielsen/Impeccable untuk review ahli; skor kesehatan 0–4 dipisahkan dari severity P0–P3.
- Cognitive walkthrough untuk tujuan, keterlihatan aksi, pemahaman label, dan feedback tiap tugas.
- WCAG 2.2 AA untuk kriteria aksesibilitas; inspeksi otomatis bukan bukti konformansi penuh.

Tugas peserta:
1. Pilih indikator/cakupan dan jelaskan konteks angka.
2. Temukan median dan telusuri alasan nilai terpilih.
3. Bedakan jumlah nilai dengan banyak wilayah.
4. Jelaskan perbedaan konvensi SD tanpa menyebutnya bukti sampel acak.
5. Jelaskan selisih sumber dan kesimpulan yang tidak boleh dibuat.
6. Cetak hasil beserta konteksnya.

Catat ID peserta pseudonim, tugas, status selesai/berbantuan/gagal, waktu, kesalahan interpretasi, dan catatan hambatan. Minta persetujuan peserta; jangan simpan identitas pribadi atau rekaman mentah ke vault tanpa kebutuhan/izin.

Analisis base R: jumlah dan proporsi keberhasilan per tugas, median/IQR waktu tugas berhasil, kegagalan dilaporkan terpisah, frekuensi hambatan, perbandingan baseline bila desain studi mendukung. Tidak mengarang responden, skor SUS, target keberhasilan tercapai, atau signifikansi dari sampel kecil.

Tes reproduksibilitas: satu skrip R evaluasi dengan input tervalidasi dan self-check kecil; tidak membuat modul evaluasi di produk pengguna.

## 13. Memory Obsidian

Lokasi disetujui:
`<Obsidian Vault>/Projects/TalentGage/`

Tiga catatan:
- `TalentGage — Memory Index.md`: titik masuk, sumber otoritatif, status terakhir.
- `TalentGage — UX Audit 2026-11-23.md`: metode, bukti, skor, keterbatasan, referensi.
- `TalentGage — Decisions and Plan.md`: keputusan user, scope, gate, status pekerjaan, keputusan terbuka.

Gunakan wikilink dan tanggal. Repo/PRD tetap otoritatif untuk implementasi/kebutuhan. Hindari menyalin seluruh kode, raw log, token, atau catatan peserta. Tidak membuat integrasi Obsidian runtime pada aplikasi.

## 14. Risiko dan mitigasi

| Risiko | Mitigasi |
|---|---|
| Migrasi mempercantik UI tetapi merusak angka | Tes core dan parity 162 kombinasi menjadi gate sebelum UI lengkap |
| Dua sumber state saling bertentangan | React memiliki state UI; satu respons R memiliki hasil/konteks |
| Respons filter lama menimpa baru | Abort dan verifikasi request ID |
| Ekosistem frontend membesar tanpa kebutuhan | Native HTML, hooks, CSS; dependency baru harus punya alasan |
| Status audit disederhanakan jadi badge valid | Pisahkan rekonsiliasi aritmetika dari fitness data |
| Desain unik malah tidak dikenali pengguna | Semantik native dan uji tugas; kekhasan pada komposisi/penjelasan |
| Browser lokal dianggap setara desktop siap rilis | Gate packaging, keamanan, mesin bersih, lisensi terpisah |
| Catatan memory menjadi fakta palsu | Status rencana/terbangun/teruji eksplisit dengan bukti |

## 15. Referensi

- https://www.nngroup.com/articles/ten-usability-heuristics/
- https://www.nngroup.com/articles/cognitive-walkthroughs/
- https://www.w3.org/TR/WCAG22/
- https://www.apple.com/
- https://www.spacex.com/
- https://grok.com/
- Repo: `PRD.md`, `docs/BRAND.md`, `docs/VALIDATION_REPORT.md`.

Referensi situs adalah acuan hierarki/fokus, bukan bukti bahwa komposisi atau motion mereka cocok langsung untuk alat statistik.
