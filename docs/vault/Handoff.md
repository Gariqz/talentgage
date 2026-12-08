# Handoff

- Preview utama: `http://127.0.0.1:8768/`. Build dengan `npm run build:react`; jalankan sesuai `README.md`. Port dev lama 4337 dan 5189 sudah dihentikan.
- Beranda memakai peta interaktif dan dua adegan scroll. Explorer berada setelah judul halaman data. Dasbor membuka peta memakai wilayah pilihan. Bukti tes tersimpan di `docs/REACT_VERIFICATION.md`.
- Akun preview hanya untuk alamat `.test` di loopback. Sandi di-hash, kode masuk ke kotak surat lokal privat; jangan daftarkan akun sungguhan pada server R ini.
- Sebelum deploy: pilih layanan auth/email yang dikelola, DB/profil akses per pengguna, retensi/penghapusan, dan review keamanan. AI CV menerima kutipan teks yang sudah disamarkan, bukan unggahan PDF. Baru aktif jika `OPENAI_API_KEY` dan `TALENTGAGE_CV_MODEL` disetel; verifikasi provider live belum dilakukan. Lihat `docs/CV_IMPORT.md`.
- Gate data: batas BIG setelah izin dan pemeriksaan; feed aktif setelah izin dan contoh data; peluang diterima setelah outcome seleksi berizin dan model R tervalidasi. Saat ini [[Sumber Data]] membedakan yang tersedia dan yang belum.

Checklist bukti: `docs/REACT_VERIFICATION.md`. Buka [[Home]] untuk catatan lain.
