# Verifikasi React + R

## Pratinjau portal publik — 2026-11-26

- Build lulus; JS dan CSS awal sekitar 108 kB gzip. Chunk Lenis (~5,5 kB gzip) hanya diminta pada landing desktop yang cukup tinggi, dengan pointer presisi dan tanpa reduced motion.
- `tests/browser_portal.js`: empat halaman diuji di Chromium pada 320/390/768/1024/1440 px. Pencarian, filter dari peta beranda, fokus detail/skip link, dialog Gagi dengan keyboard, dua adegan scroll dua arah, reduced motion, sinkronisasi peta/tabel, dan penggantian indikator. Capture di `.impeccable/review/portal-*.png`.
- Chromium dengan akun sintetis dan backend R nyata: daftar, verifikasi kotak surat lokal, isi profil di 390 px, simpan, cek rekomendasi dan deep link wilayah, hapus akun. `python3 tests/test_account_http.py` memeriksa rotasi sesi/CSRF, verifikasi, isolasi profil, reset, dan penghapusan.
- `Rscript tests/test_account_cv.R`: provider tiruan, validasi ukuran/schema dan kondisi tidak dikonfigurasi lulus. Tidak ada request AI live. Tes data R, API/HTTP, dan rebuild deterministik peta lulus. Belum ada feed lowongan aktif, tes perangkat seluler fisik, Safari/Firefox, atau screen reader.

## Arsip migrasi Probstat

Tanggal: 2026-11-23. Lingkup: aplikasi web lokal dataset bundled, bukan installer.

## Keputusan

Pengguna memilih **Latihan terarah** pada putaran kedua; code-led dari `.impeccable/mocks/decision/exercise-v2.html`. Pengguna menyetujui refresh draft DESIGN.md. Baseline Shiny tidak dihapus. Backend memakai httpuv/jsonlite/openssl yang sudah terpasang, bukan menambah plumber.

## Hasil teramati

| Pemeriksaan | Hasil |
|---|---|
| npm run build:react | TypeScript + Vite berhasil; CSS 17,36 kB dan JS 241,73 kB sebelum gzip pada build diperiksa |
| npm test | Milestone data, kalkulasi, baseline Shiny lulus |
| npm run test:api | 162 kombinasi dan tes HTTP nyata lulus |
| npm run test:ux | Lulus; input sintetis, bukan observasi peserta |
| node --experimental-strip-types tests/test_frontend_api.ts | Lulus 112 fixture malformed + valid/root/fetch checks; Node memberi warning module-type fallback, bukan kegagalan |
| tests/browser_check.js melalui Playwright MCP | Lulus dengan API R nyata di port 8767 |
| Detector App.tsx dan styles.css | [] |
| Review independen | ship pada lingkup capture desktop/mobile dan inspeksi sumber; tidak menemukan blocker material |

Tes browser memeriksa hasil awal R 12.439,67; CTA memindah fokus ke pembahasan; prev/next di batas; mode semua tahap; penyebut tidak mereset mean tetapi mereset SD; status lowongan selisih 0; subset tidak dibandingkan dengan provinsi; kegagalan request memberi label konteks lama; retry; pencegahan cetak stale; rapid filters mempertahankan pilihan terakhir; lima tahap pada print; tanpa overflow halaman di 320/390/768/1024/1440 px.

Pemeriksaan keyboard tambahan: Tab pertama ke skip link, Enter memfokuskan main#pelajari; panah kanan radio mengganti mean ke median dan menerima hasil R. Ini bukan audit seluruh urutan keyboard.

Bukti visual lokal:
- `.impeccable/review/desktop.png` 1440×1000.
- `.impeccable/review/mobile.png` 390×900.
- `.impeccable/review/print-preview.png`: stylesheet cetak dari atas dokumen, bukan bukti pagination PDF.
- `.impeccable/review/print-sd.pdf`: PDF dihasilkan browser; pembaca PDF pada harness tidak mendukung inspeksi visual dokumen tersebut.

## Perbaikan selama QA

- Dropdown mobile tidak lagi menyebabkan overflow halaman.
- Penyebut SD di area belajar hanya muncul untuk SD; pengaturan ringkasan tetap tersedia di area data.
- Accessible name kontrol distabilkan.
- Copy internal tentang sketsa dihapus dari UI produk.
- Favicon lokal memakai aset merek existing.
- Tampilan R memperjelas aproksimasi dengan ≈, tanpa mengubah nilai numerik internal.

## Batas klaim

Belum ada uji peserta nyata, screen reader nyata, audit WCAG 2.2 AA penuh, atau review keamanan independen. Reviewer tidak mensertifikasi lower-page setiap state dan pagination PDF. Scope select mobile dapat memotong label dalam kontrol; konteks lengkap tetap terlihat dekat hasil. Ini catatan opsional reviewer, bukan blocker yang teramati.

Tidak ada klaim data layak untuk semua penggunaan. Selisih sumber dan definisi tetap bersyarat. Cookie lokal HTTP tidak Secure; jangan expose server ke LAN/internet. Installer, signing, impor, dan ekspor file khusus belum dibangun.

## Reproduksi

Ikuti README.md. Port default 8765; preview sesi ini 8767 karena 8765 sudah digunakan. Server sesi bukan layanan permanen. Pemeriksaan browser menggunakan Playwright MCP dengan filename `tests/browser_check.js`; tidak memerlukan dependency test frontend tambahan.
