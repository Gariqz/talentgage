# Unslop — status nyata dan batas bukti

Tanggal pemeriksaan ulang: 5 November 2026.

## Lingkungan dan bukti

Repository yang sudah ada: `../unslop` (klon lokal), sumber `https://github.com/mshumer/unslop`. `git status --short` saat diperiksa kosong. Virtual environment `.venv/` sudah tersedia. Tidak mengubah repository tersebut, menginstal CLI, menjalankan download, atau memakai akun/API berbayar.

`shutil.which("claude")` menghasilkan `None`. Sumber `unslop.py` baris 994–1002 memeriksa keberadaan CLI sebelum membuat direktori output dan menjalankan generator. Pemeriksaan ulang memanggil interpreter venv yang sudah ada dari root `talentgage/`:

```sh
../unslop/.venv/bin/python ../unslop/unslop.py --domain "Indonesian evidence-based PRD for an offline R Shiny labour statistics desktop app with worked calculations, accessible animations, and macOS Windows installers" --count 3 --concurrency 1
```

Hasil aktual:

```text
Error: `claude` CLI not found.
Install Claude Code: npm install -g @anthropic-ai/claude-code
exit_code: 1
```

Baris instalasi di atas adalah output alat, bukan rekomendasi atau tindakan yang dilakukan. Pemeriksaan memastikan CLI tetap tidak tersedia sebelum memanggil generator; proses berhenti sebelum pekerjaan yang menggunakan akun. Tidak ada profil otomatis, corpus sampel, hitungan pola berulang, screenshot perbandingan, atau before/after yang berhasil dibuat oleh pemeriksaan ini.

## Berkas lama dan batas interpretasi

`../unslop/unslop-output/analysis.md` dan `skill.md` sudah ada. Keduanya dibaca; isinya menyatakan percobaan sebelumnya terhenti karena CLI yang sama dan checklist ditulis manual. Nama `skill.md` bukan bukti generator berhasil. Berkas itu bukan profil empiris dan tidak disalin sebagai hasil otomatis TalentGage.

Tidak ada jumlah corpus atau frekuensi pola yang dapat dilaporkan. Parameter `--count 3` adalah permintaan run, bukan tiga sampel yang berhasil dihasilkan. Tidak ada klaim hasil TalentGage sudah dibandingkan terhadap baseline visual Unslop.

## Review editorial manual yang diterapkan

Daftar berikut keputusan dari pembacaan dua versi PRD lama, bukan hasil statistik Unslop:

- Ganti klaim baseline terverifikasi dengan status audit tertunda; pisahkan akses/parse dari kelayakan analitis.
- Jangan menyamakan catatan pencari kerja dengan AK-1/TPT, lowongan dengan postingan, atau 27 wilayah dengan sampel individu.
- Hapus otoritas bibliografis dan ambang yang belum diperiksa; keluarkan PAN/kalkulator sampel dari kewajiban MVP.
- Contoh angka diberi label sintetis; jejak perhitungan wajib memakai input dan state yang sama dengan hasil.
- Ukuran bundle, aksesibilitas, usability, installer dan audit memerlukan bukti, bukan kata “terverifikasi” atau angka perkiraan seolah hasil ukur.
- Jangan memberi instruksi bypass proteksi OS atau lisensi blanket untuk data publik.
- Identitas Open Measure menggunakan G terbuka dan tiga tanda ukur horizontal, bukan panah atau batang pertumbuhan. Ini keputusan desain manual, bukan pola yang terhitung dari corpus.

## Kelanjutan

Workflow otomatis tetap **terblokir**. Bila pemilik kelak menyetujui penyediaan CLI dan penggunaan akun, jalankan di lingkungan terpisah, simpan output/status aktual, lalu periksa `analysis.md`, `skill.md`, serta before/after bila berhasil. Jangan mengubah checklist manual menjadi “hasil empiris” tanpa run dan review nyata. Tidak ada kebutuhan memasang alat tersebut untuk memakai SVG atau membaca PRD sekarang.
