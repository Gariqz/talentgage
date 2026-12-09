---
name: talentgage-self-learn
description: >-
  Use this skill when the user corrects the agent, establishes a UX/copy/workflow
  preference, approves an architectural decision, or after completing an audit or
  verified implementation milestone in TalentGage so lessons persist across sessions.
---

# TalentGage Self-Learning Workflow

## Kapan Digunakan

Aktifkan workflow ini segera setelah salah satu kondisi berikut terjadi:

- User mengoreksi gaya copy, UI/UX, alur produk, atau cara kerja agen.
- Muncul temuan audit berulang atau bug non-trivial yang sempat terlewat.
- Ada keputusan arsitektur atau perubahan arah produk yang disetujui.
- Sebuah audit atau milestone implementasi selesai dan sudah terverifikasi.

## Langkah Eksekusi

1. **Klasifikasikan Temuan**:
   - **Aturan permanen proyek** (gaya copy, batas UX, pola arsitektur, jebakan tes): tambahkan 1 poin ringkas ke `AGENTS.md`. Gabungkan atau rapikan poin lama bila perlu agar `AGENTS.md` tetap `<= 120` baris.
   - **Pelajaran & akar masalah (root cause)**: catat ke `/Users/ghassanariq/Documents/Obsidian Vault/Projects/TalentGage/TalentGage — Lessons Learned.md` dengan format:
     `[YYYY-MM-DD] Masalah | Akar Masalah | Aturan Pencegahan`
   - **Status kerja & bukti cek**: perbarui `TalentGage — Current Work.md` (dan `TalentGage — Decisions.md` bila ada keputusan arsitektur atau produk baru).

2. **Pengecekan Kebersihan**:
   - Pastikan 0 secret, token, API key, cookie, signed URL, atau data pribadi masuk ke repositori maupun Vault.
   - Pastikan tidak memakai tanda em-dash (U+2014) pada teks, UI, `README.md`, atau dokumen operasional baru (kecuali nama file Vault yang memang memakainya).
   - Jangan menyalin ulang blok kode besar; cukup simpan path file dan nama simbol penting.

3. **Verifikasi**:
   - Baca ulang file yang diubah (`AGENTS.md` dan catatan Vault terkait) untuk memastikan ringkas, bebas duplikasi, jumlah baris `AGENTS.md` masih `<= 120`, dan wikilink Obsidian valid.
