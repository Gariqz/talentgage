# TalentGage Workspace Rules

Aturan kerja bersama ini berlaku untuk semua agen yang merancang, menulis kode, menguji, atau mengaudit repositori TalentGage.

## Prinsip Produk (Terima Jadi & Compact UX)

- Aplikasi harus langsung siap pakai dengan langkah seminimal mungkin: satu perintah jalankan, tanpa error 503 atau 403 mendadak saat alur standar dicoba user.
- Jaga antarmuka tetap ringkas, fokus, dan tidak membebani user dengan teks panjang, panel samping dev-ops, atau metadata teknis yang tidak diminta.
- Jangan membuat section kosong hanya untuk menjelaskan fitur atau data yang belum ada.
- Fitur opsional yang belum aktif (misalnya akun lokal atau impor CV) harus dicek kapabilitasnya terlebih dahulu sebelum menampilkan form yang berujung error.

## Aturan Copy & Anti AI-Slop

- Dilarang memakai tanda em-dash (U+2014) pada judul halaman, label UI, `README.md`, dokumen operasional, maupun pesan ke user; gunakan `:`, `|`, titik, atau koma.
- Dilarang menulis judul kaku berakhiran titik ala landing page AI (contoh salah: `Cari kerja di Jawa Barat.`, `Susun pencarian.`).
- Dilarang mengulang disclaimer "contoh fiktif" atau "belum ada lowongan" di setiap kartu, tombol, dan header; cukup satu catatan ringkas di konteks yang tepat.
- Dilarang menampilkan jargon teknis ke user akhir (`4 KiB`, `72 byte UTF-8`, `karakter kontrol`, `HTTP origin`, stack CSS/JS di footer, atau frasa klise seperti `kendali di tangan Anda`).
- Gunakan Bahasa Indonesia yang natural dan konsisten; hindari slogan Inggris terselip di UI berbahasa Indonesia.
- Ikuti `DESIGN.md`: tidak ada animasi count-up angka dan hindari scroll-jacking berat bila layout ringkas sudah cepat dan jelas.

## Invarian Teknis & Pengujian

- R (`R/`, `scripts/`) menangani statistik, validasi data, dan server lokal; jangan memindahkan hitungan statistik ke JavaScript.
- Jangan menggabungkan data BPS beda periode sebagai satu periode (misalnya TPT Agustus 2026 tetap terpisah dari Penduduk Bekerja Agustus 2025).
- Setelah mengubah kode, jalankan verifikasi yang relevan:
  - `npm run build:react`
  - `npm test`
  - `npm run test:api`
  - `npm run test:ux`
  - `node --experimental-strip-types tests/test_frontend_api.ts`
  - `python3 tests/test_account_http.py`
  - `Rscript tests/test_account_cv.R`
  - `Rscript tests/test_portal_snapshot.R`
  - `Rscript tests/test_worker_map.R`
- Jangan pernah commit file besar mentah (`bin/tailwindcss`, `data/raw/`, `data/candidates/*.xlsx`, `data/candidates/*.pdf`, `.impeccable/`), secret, atau path absolut lokal `/Users/...`.

## Self-Learning Loop & Obsidian Vault Sync

- Vault proyek berada di `/Users/ghassanariq/Documents/Obsidian Vault/Projects/TalentGage/` (`Overview`, `Current Work`, `Decisions`, `Lessons Learned`).
- Di awal sesi, baca `TalentGage — Current Work.md` dan `TalentGage — Lessons Learned.md` sebelum bertindak (bila file tersedia).
- Saat ada koreksi dari user, temuan audit berulang, bug non-trivial, atau keputusan produk baru, aktifkan skill `talentgage-self-learn` (`.agents/skills/talentgage-self-learn/SKILL.md`) untuk:
  1. Menambahkan aturan ringkas yang permanen ke `AGENTS.md` sambil menjaga `AGENTS.md` tetap `<= 120` baris.
  2. Mencatat pelajaran dan akar masalah di `TalentGage — Lessons Learned.md` serta status terbaru di `TalentGage — Current Work.md` (tanpa secret, token, cookie, atau data pribadi).
