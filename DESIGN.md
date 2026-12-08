---
name: TalentGage
description: Portal pencarian lowongan, perusahaan, dan data tenaga kerja Jawa Barat.
colors:
  ink: "#182c35"
  teal: "#176b68"
  muted: "#4f6268"
  white: "#fff"
  line: "#d7e2de"
  soft: "#edf5f2"
  focus: "#9b4b1e"
  control-border: "#9db4ad"
  primary-hover: "#105653"
  inset: "#f5f8f6"
  notice-bg: "#fff6ed"
  notice-ink: "#713b20"
  notice-border: "#b17b5f"
  chart-paper: "#fffefa"
typography:
  display:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "3.0625rem"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-.035em"
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "2.1875rem"
    fontWeight: 720
    lineHeight: 1.2
    letterSpacing: "-.035em"
  title:
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-.02em"
  section:
    fontSize: "1.0625rem"
    fontWeight: 650
    lineHeight: 1.4
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  control:
    fontSize: ".9375rem"
    fontWeight: 600
  label:
    fontSize: ".8125rem"
    fontWeight: 400
rounded:
  segment: "5px"
  control: "7px"
  inset: "8px"
  result: "12px"
spacing:
  xs: ".25rem"
  sm: ".5rem"
  md: ".75rem"
  base: "1rem"
  lg: "1.5rem"
  xl: "2rem"
  section: "3rem"
components:
  button-primary:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.white}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: ".75rem 1.25rem"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.white}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: ".55rem .9rem"
  button-text:
    backgroundColor: "{colors.white}"
    textColor: "{colors.teal}"
    rounded: "{rounded.control}"
    padding: ".55rem .25rem"
  select:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: ".5rem 2rem .5rem .75rem"
  result:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.result}"
    padding: "1.5rem 1.875rem"
  source-excerpt:
    backgroundColor: "{colors.inset}"
    rounded: "{rounded.inset}"
    padding: "1.125rem 1.5rem"
  statistic-selected:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.white}"
    rounded: "{rounded.segment}"
    padding: ".5rem 1.125rem"
---

# Design System: TalentGage

## Portal publik

- Beranda memakai latar kertas `#f8f5ed` dan judul Georgia. Peta nyata berdampingan dengan pencarian di desktop; di HP peta menyusul tepat di bawah pencarian. Atribusi ada di dekat data, bukan accordion terpisah.
- Dua adegan scroll: Gagi membuka peta, lalu simulasi lokasi dan lowongan. Gerakan berbalik saat scroll balik, tidak mengunci scroll atau menahan isi. Lenis hanya pada landing desktop dengan pointer presisi; reduced motion menampilkan keadaan statis.
- Gagi sendiri menjadi target klik, sentuh, dan keyboard; tidak ada tombol visual terpisah atau audio otomatis.
- Peta menyinkronkan pilihan dengan grafik dan tabel. Nama wilayah terlihat lewat label, pencarian, atau detail. Legenda membawa satuan; angka kosong tidak menjadi nol. Fokus navigasi pindah ke judul, bukan bingkai luar halaman.
- Akun dan onboarding mengutamakan formulir singkat dengan respons langsung terhadap pilihan. AI CV hanya menghasilkan draft untuk diperiksa, dan rekomendasi peran tidak diberi persentase diterima.
- Katalog utamakan label penempatan, gaji, dan syarat. Contoh tidak boleh punya tombol lamar. Navigasi detail mengembalikan fokus, filter, dan posisi baca ke katalog selama sesi.
- Data agregat wajib menampilkan sumber dan periode observasi. Rumus dan latihan tidak tampil di portal publik.

## Arsip desain Probstat

Bagian berikut dan token komponen latihan di atas mendokumentasikan UI pembelajaran lama, bukan kontrak portal publik.

## Overview

**Creative North Star: "Lembar belajar statistik yang terbuka dan dapat ditelusuri"**

Bidang putih, teks tinta, aksi teal, dan bidang hasil hijau pucat mendukung pembacaan yang tenang. Kekhasan ada pada hubungan hasil, pembahasan, dan nilai sumber; kontrol tetap native dan mudah dikenali. Identitas TalentGage / Open Measure dipertahankan, bukan dashboard kinerja atau kuis wajib.

**Key Characteristics:**
- Konteks selalu menyertai hasil.
- Lima tahap dikendalikan pengguna, tanpa autoplay.
- Angka dan grafik berasal dari R; presisi tersedia tanpa membebani tampilan awal.
- Struktur datar, ruang baca jelas, warna bukan satu-satunya penanda status.

**Status 2026-11-23:** diperbarui dari draft dengan persetujuan “Perbarui draft”. Sistem aktual mengikuti `frontend/src/App.tsx`, `frontend/src/styles.css`, `frontend/src/api.ts`, dan `R/presentation.R`. Konsep **Latihan terarah**, code-led, dipilih pengguna; sketsa disetujui di `.impeccable/mocks/decision/exercise-v2.html`, kontrak permukaan di `.impeccable/surfaces/frontend-src-app-tsx.md`. Tidak ada generated comp. Rencana historis tetap di `docs/REACT_MIGRATION_PLAN.md`; `PRODUCT.md` dan `PRD.md` tetap mengatur kebutuhan.

**Finish review: ship untuk UI web lokal yang diperiksa.** Reviewer independen tidak menemukan blocker material pada bukti desktop/mobile dan kode sumber; tidak menjalankan ulang tes atau melihat bagian bawah halaman/PDF cetak. Label select cakupan mobile dapat terpotong, tetapi konteks lengkap tetap tertulis; bukan blocker teramati. Bukti dan reproduksi: `docs/REACT_VERIFICATION.md`, `README.md`. Tes lulus mencakup browser 320/390/768/1024/1440 px, reset/semua tahap/retry/stale-print gates, core, 162 kombinasi API, dan HTTP. Keyboard tambahan memeriksa skip link menuju main dan ArrowRight radio menuju median, bukan seluruh urutan keyboard. `.impeccable/review/print-preview.png` hanya memverifikasi tampilan atas stylesheet cetak; PDF dihasilkan tetapi pagination belum diperiksa. Belum ada screen reader nyata, uji peserta, audit WCAG penuh, atau sertifikasi.

## Colors

Teal menjadi aksen tindakan, bukan skor baik/buruk. Token frontmatter adalah nilai normatif yang diekstrak dari implementasi, bukan seluruh literal CSS. Tonal ramp OKLCH di sidecar disintesis hanya untuk pratinjau panel; bukan token tambahan yang dipakai aplikasi.

- **Primary — teal:** tautan, tombol utama, pilihan statistik, tahap aktif, dan batang grafik. `primary-hover` menggelapkan tombol utama.
- **Neutral — ink, muted, white:** teks utama, penjelasan pendukung, dan dasar halaman. `line` memisahkan bagian/tabel; `soft` menandai hasil dan tahap aktif; `inset` membedakan cuplikan sumber; `control-border` membatasi kontrol.
- **Status/interaksi — focus, notice-bg, notice-ink, notice-border:** fokus keyboard serta peringatan kegagalan/hasil lama. Audit bersyarat tetap berupa teks terbuka dengan garis pembatas, bukan badge kelulusan.
- **Grafik — chart-paper:** dasar raster R yang sedikit hangat; jangan mengganti dasar halaman putih dengan warna grafik atau token `paper` lama yang tidak dipakai UI ini.

**The Context Rule.** Warna tidak menggantikan label konteks, tahap aktif, kegagalan, atau audit bersyarat.

## Typography

Font sistem lokal pada frontmatter disetujui eksplisit untuk permukaan Operate; tidak ada unduhan font. Angka hasil dan tabel memakai `tabular-nums`.

- Display untuk hasil; headline untuk pertanyaan; title untuk bagian; section untuk subbagian; body untuk bacaan; label untuk metadata. Bobot sistem dapat berbeda antar-OS.
- Pertanyaan maksimal 620 px; paragraf maksimal 75ch. Penjelasan tahap memakai line-height 1.65. Tidak ada heading marketing raksasa.
- Pada lebar ≤1100 px headline menjadi 2rem; ≤760 px headline 1.875rem, title 1.375rem, display 2.75rem, teks tahap .9375rem.
- R memformat ribuan dengan titik, desimal dengan koma, maksimal dua desimal tanpa nol pecahan tambahan. Presisi penuh tersedia melalui disclosure; hitungan internal tidak dibulatkan. Teks substitusi memakai **≈** ketika tampilan berupa pendekatan, bukan menyamarkannya sebagai persamaan eksak. Jangan menyalin empat desimal ilustratif sketsa.

**The R Authority Rule.** Browser menampilkan hasil dan format R; tidak menghitung ulang statistik, audit, atau pembulatan analitis.

## Layout

Container utama/footer maksimal 1296 px, gutter desktop 24 px per sisi; topbar minimal 72 px. Filter membungkus secara natural. Pertanyaan dan hasil memakai rasio 1.12:1 dengan gap 4.5rem; penjelasan dan cuplikan sumber 1.45:1, ringkasan dan grafik 1:1.2, gap 3rem.

- **≤1100 px:** gap mengecil; navigator tahap membungkus; audit menjadi dua kolom dengan judul penuh.
- **≤760 px:** gutter 16 px; navigasi turun ke baris kedua; pertanyaan/hasil, audit, penjelasan, dan data menjadi satu kolom. Indikator penuh, jenis kelamin/cakupan berdampingan bila cukup.
- **≤360 px:** filter dan pilihan statistik tersusun vertikal. Lebar minimum halaman 320 px. Gulir horizontal hanya lokal untuk tabel/grafik, bukan halaman.
- Grafik layar memiliki lebar minimum 520 px dalam region gulir berlabel dan dapat difokuskan; tabel alternatif selalu tersedia.
- Cetak memakai margin 16 mm, body 11pt, alur satu kolom, header tabel berulang, seluruh lima tahap dan rincian terbuka. Kontrol disembunyikan. Hasil tidak siap/tidak cocok dengan pilihan aktif disembunyikan dan diganti peringatan, termasuk cetak lewat browser.

## Elevation & Depth

Tanpa shadow, gradient, glow, atau glassmorphism. Kedalaman berasal dari bidang hasil/cuplikannya dan garis 1 px. Fokus memakai outline 3 px `focus`, offset 4 px; tujuan penjelasan yang difokuskan memakai offset 5 px, radio memakai offset 3 px.

Tidak ada animasi angka atau transisi dekoratif. Aksi “Pelajari asal angka” memfokuskan judul pembahasan lalu smooth-scroll; `prefers-reduced-motion: reduce` memakai perpindahan instan dan mematikan animasi/transisi CSS.

## Shapes

Sudut lunak dibatasi pada kontrol, pilihan statistik, cuplikan, dan hasil sesuai token rounded. Bagian utama tetap terbuka, bukan deretan kartu seragam. Tombol/select dan summary memiliki tinggi minimum 44 px; navigator tahap minimal 78 px, turun menjadi 64 px pada ≤1100 px. Target produk 44 × 44 CSS px untuk aksi utama tetap sasaran kenyamanan, bukan klaim bahwa seluruh tautan memenuhi ukuran itu atau bahwa ukuran itu sama dengan minimum WCAG AA.

## Components

- **Navigasi:** brand berupa teks, tiga anchor “Pelajari”, “Jelajahi data”, “Tentang sumber”, dan skip link. Tidak ada sidebar, menu tersembunyi, atau route tambahan.
- **Pilihan konteks:** native select berlabel untuk indikator, jenis kelamin, cakupan; statistik menggunakan fieldset/legend dan radio native bergaya segmented. Penyebut SD di area atas hanya muncul saat SD dipelajari; penyebut ringkasan selalu tersedia setelah data tampil. `n − 1` bukan bukti sampel acak.
- **Tombol:** primary teal dengan teks dan ikon panah SVG; secondary berbingkai untuk maju/kembali/retry/cetak; text button bergaris bawah untuk semua tahap/reset. Hover secondary memakai soft, pressed memakai bidang hijau lebih kuat; disabled native memakai latar/border/teks redup. Fokus tetap terlihat.
- **Bidang hasil:** konteks statistik/dimensi, angka, satuan yang belum dikonfirmasi, rumus, n valid, dan disclosure presisi. Cuplikan di samping pembahasan hanya tiga baris pertama urutan sumber, bukan tiga observasi yang menggantikan seluruh cakupan.
- **Navigator tahap:** 1 Konteks data; 2 Nilai yang dipakai; 3 Rumus & aturan; 4 Masukkan nilai; 5 Hasil & makna. Tombol langsung memakai `aria-current="step"`. Maju/kembali, semua tahap/kembali ke tahap terpilih, dan reset tersedia; batas memakai disabled native. Berpindah tahap tidak meminta hitungan baru.
- **Perubahan pilihan:** data/statistik mengulang tahap pertama dan menutup mode semua tahap. Perubahan penyebut mengulang tahap hanya saat SD aktif; tahap mean/median tetap tersimpan. Respons lama dibatalkan/diabaikan; validasi kontrak mencocokkan request dan seluruh konteks sebelum mengganti hasil.
- **Loading/error/stale:** status singkat melalui live region polite/atomic, `aria-busy` pada hasil. Tanpa data, pesan kosong/loading tanpa angka contoh. Hasil sah sebelumnya tetap terlihat dengan konteks lamanya yang eksplisit saat memperbarui/gagal. Retry mempertahankan pilihan. Cetak hanya aktif untuk snapshot terkini yang valid.
- **Disclosure/tabel:** native details/summary untuk substitusi panjang, observasi, presisi, sumber, bantuan. Tabel memiliki caption, header kolom/baris, angka rata kanan, dan region gulir berlabel yang menerima keyboard. Print memakai isi lengkap, bukan state disclosure layar.
- **Grafik/aset:** grafik dibuat `tg_chart` dengan R graphics melalui PNG temporer lalu base64 di respons tervalidasi, dengan alt dan tautan tabel alternatif. Provenance berasal dari sumber dataset, konteks, versi R, dan kode pembuat; bukan gambar AI atau gambar eksternal runtime. SVG merek existing dari `www/brand` disalin ke `frontend/public/brand`; favicon memakai simbol existing. Aset UI lokal, tanpa CDN/telemetry.

Implementasi memakai React/TypeScript dan pipeline CSS Tailwind **3.4.17** (`@tailwind base/components/utilities`); gaya komponen aktual berada di CSS biasa. Sidecar memperluasnya menjadi snippet mandiri, bukan membutuhkan runtime React/Tailwind.

## Do's and Don'ts

### Do:
- **Do** pertahankan konteks hasil, audit global/aktif, sumber, satuan, dan batas interpretasi dekat angka.
- **Do** gunakan format R maksimal dua desimal, presisi penuh terbuka, dan ≈ untuk pendekatan.
- **Do** pertahankan keyboard, skip link, fokus terlihat, status singkat, native controls, reduced motion, dan tabel alternatif.
- **Do** verifikasi target WCAG 2.2 AA: kontras teks normal 4.5:1, teks besar 3:1, komponen/fokus relevan 3:1; zoom 200%, text spacing, serta reflow 320 CSS px. Target bukan bukti kelulusan menyeluruh.
- **Do** pisahkan ship UI lokal dari keputusan terbuka: uji screen reader/peserta, distribusi desktop dan signing/runtime, anggaran performa berbasis benchmark, hak redistribusi dataset/lisensi, serta ekspor file di luar cetak browser.

### Don't:
- **Don't** hitung statistik di JavaScript, mencampur snapshot, mencetak hasil stale, atau mengisi hasil kosong dengan nol.
- **Don't** menyebut rekonsiliasi nol sebagai verifikasi penuh; selisih pencari kerja dan definisi/satuan/stock-flow/deduplikasi/kohor tetap belum terselesaikan.
- **Don't** mengubah data menjadi ranking mutu daerah, rasio penempatan/lowongan, inferensi individu, atau klaim sebab-akibat.
- **Don't** menambahkan autoplay, count-up, animasi dekoratif, dashboard KPI, kuis wajib, atau bantuan kritis hanya dalam tooltip.
- **Don't** mengklaim impor, installer, dark mode, font baru, component kit, atau sertifikasi aksesibilitas sudah tersedia/disetujui.
