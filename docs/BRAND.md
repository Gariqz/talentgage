# TalentGage — Open Measure

Tanggal: 5 November 2026. Nama dipilih pengguna; judul produk masih provisional. Pemeriksaan merek dagang, nama perusahaan, domain, dan konflik identitas belum dilakukan. Aset merupakan desain vektor yang ditulis untuk proyek ini, bukan hasil generator gambar atau adaptasi logo sumber yang diklaim telah diperiksa.

## Gagasan

G terbuka menjadi alat baca ukuran, bukan simbol perekrutan atau penilaian bakat. Tiga tanda ukur horizontal berjarak sama memotong bukaan kanan. Tanda tengah lebih panjang sebagai indeks; ujung copper menandai titik baca, bukan kenaikan. Tidak ada batang vertikal, panah naik, kurva pertumbuhan, atau janji perbaikan ekonomi. Lingkar tidak ditutup: definisi dan batas data harus tetap terlihat.

Nama selalu **TalentGage** dalam teks produk; direktori selalu `talentgage`. Tagline opsional: **Trace the data. Understand the measure.** Jangan menambahkan klaim “data terverifikasi”, “akurasi terjamin”, atau “resmi BPS” sebagai bagian identitas.

## Palet

| Peran | Nama | Hex | Pemakaian |
|---|---|---|---|
| Utama | Dark ink | `#182C35` | bentuk G, teks utama, latar gelap |
| Sekunder | Teal | `#176B68` | tanda ukur dan aksen pada latar terang |
| Latar | Warm paper | `#F5F2EB` | bidang terang; teks/simbol reverse pada ink |
| Aksen | Copper | `#B66A43` | indeks pendek, bukan teks kecil atau status tunggal |

Rasio kontras dihitung dari luminansi relatif sRGB, dibulatkan dua desimal: ink/paper **12.95:1**, teal/paper **5.62:1**, copper/paper **3.66:1**, teal/ink **2.30:1**. Copper/paper tidak memenuhi 4.5:1 untuk teks normal; teal/ink tidak memenuhi 3:1 untuk informasi grafis penting. Varian gelap memakai paper untuk semua tanda utama. Logo bukan bukti kepatuhan WCAG seluruh UI; ukur komponen/fokus/teks aktual secara terpisah. Status audit selalu memiliki label teks, tidak hanya warna.

## Aset sumber

Semua path relatif terhadap root proyek:

| Berkas | Kegunaan |
|---|---|
| `assets/branding/talentgage-symbol.svg` | simbol ink/teal/copper, latar transparan |
| `assets/branding/talentgage-wordmark.svg` | simbol dan nama, latar transparan |
| `assets/branding/talentgage-symbol-mono.svg` | simbol satu warna ink untuk cetak/stempel |
| `assets/branding/talentgage-wordmark-mono.svg` | lockup satu warna ink |
| `assets/branding/talentgage-symbol-dark.svg` | simbol paper/copper di bidang ink |
| `assets/branding/talentgage-wordmark-dark.svg` | lockup paper/copper di bidang ink |

Simbol memakai `viewBox="0 0 256 256"`; wordmark `0 0 860 256`. Geometri sama di semua varian: G berbobot 20 unit, tanda ukur berbobot 12 unit pada y=96/128/160. Tiga tanda adalah skala horizontal, bukan tiga batang naik.

**Wordmark masih teks SVG, belum di-outline.** Stack font: `Avenir Next, Avenir, Segoe UI, Arial, sans-serif`, bobot 600. Font tidak dibundel; fallback dan rasterisasi dapat mengubah bentuk/lebar nama. Pilih font berlisensi yang disetujui dan outline salinan distribusi bila reproduksi presisi dibutuhkan; simpan sumber editable. PNG wordmark saat ini merekam hasil font lokal alat konversi, bukan jaminan hasil identik pada mesin lain.

## Aturan pemakaian

- Gunakan varian utama pada putih/paper/terang; dark pada latar ink. Jangan taruh teal langsung pada ink atau menaruh logo di grafik yang sibuk.
- Pertahankan rasio, ketebalan, bukaan G, urutan dan orientasi tiga tanda. Jangan memutar, memberi bevel, gradient, glow, count-up, atau animasi bertumbuh.
- Ruang bebas minimum 20 unit viewBox dari batas geometri terlihat. Margin bawaan bukan izin menaruh objek lain ke dalam bukaan.
- Rekomendasi minimum simbol 32 CSS px dan lockup 240 CSS px; ukuran 16 px hanya kandidat ikon yang masih perlu review keterbacaan di OS. Ukuran kecil dapat memakai mono, bukan menghapus tanda tanpa desain alternatif yang diuji.
- SVG memiliki `title`, `desc`, `role="img"`, dan `aria-labelledby`. Untuk gambar dekoratif di samping judul teks yang sama, integrasi aplikasi harus memakai `alt=""`/`aria-hidden="true"` sesuai konteks agar tidak dibaca ganda. ID title/desc perlu dibuat unik bila SVG di-inline berkali-kali.
- Logo tidak boleh menggantikan watermark simulasi atau indikator kelayakan dataset.

## Turunan raster dan desktop

Dibuat dengan alat yang sudah tersedia (`rsvg-convert`, ImageMagick `magick`, macOS `iconutil`); tidak ada instalasi paket, generator gambar, atau akun berbayar.

- `talentgage-symbol-256.png`: 256 × 256, transparan.
- `talentgage-symbol-512.png`: 512 × 512, transparan.
- `talentgage-wordmark.png`: 860 × 256, transparan.
- `talentgage.ico`: enam frame, 16/32/48/64/128/256 px.
- `talentgage.icns`: container macOS dari iconset 16–1024 px, termasuk skala 2×.

PNG wordmark dibuka untuk review visual; ini bukan inspeksi semua varian atau preview installer. Struktur XML, dimensi PNG, header/frame ICO, dan panjang container ICNS diperiksa secara programatis. Ikon belum diuji di Explorer, Dock, installer, atau perangkat berlayar kecil; jangan menyebut aset installer siap produksi berdasarkan konversi saja. Ulangi turunan setelah perubahan SVG.

Contoh konversi dari root `talentgage/`:

```sh
rsvg-convert -w 512 -h 512 assets/branding/talentgage-symbol.svg -o assets/branding/talentgage-symbol-512.png
rsvg-convert -w 860 -h 256 assets/branding/talentgage-wordmark.svg -o assets/branding/talentgage-wordmark.png
magick assets/branding/talentgage-symbol-512.png -define icon:auto-resize=256,128,64,48,32,16 assets/branding/talentgage.ico
```

ICNS dibuat melalui `iconutil -c icns` dari iconset standar dengan nama `icon_16x16.png` sampai `icon_512x512@2x.png`; bukan mengganti ekstensi PNG. Pemeriksaan mandiri tanpa dependensi tambahan:

```sh
python3 assets/branding/check_assets.py
```

Pemeriksaan tersebut memeriksa struktur/ukuran, bukan legal clearance, ketepatan bentuk hasil font fallback, aksesibilitas UI, atau validasi aplikasi terpasang.
