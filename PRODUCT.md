# TalentGage

<!-- impeccable:product-schema 1 -->

## Platform

Web, bahasa Indonesia. Pratinjau lokal; belum siap dibuka ke internet.

## Users

Pencari kerja yang ingin menemukan posisi di Jawa Barat, serta pengunjung yang ingin memahami data tenaga kerja agregat. Profil kerja privat pada preview akun demo; tidak ada akses profil orang lain atau alur rekruter.

## Product Purpose

Cari posisi atau perusahaan, saring lowongan, periksa syarat dan tenggat, lalu lanjut ke sumber resmi. Data penduduk bekerja, pencari kerja, dan lamaran dibaca terpisah. Latihan dan rumus Probstat bukan bagian portal publik.

## Stack

React + TypeScript + Tailwind. Lenis hanya untuk landing pada perangkat pointer presisi ketika reduced motion tidak aktif. R tetap menangani statistik dan persiapan data. Basis Shiny dan API R lokal tetap diarsipkan dalam proyek.

## Operating Context

Aset lokal tanpa CDN atau telemetri. Tautan portal resmi memerlukan internet. Server loopback hanya untuk pengembangan dan pratinjau.

## Capabilities and Constraints

Katalog contoh bukan lowongan aktif. Feed nyata memerlukan izin tayang, status buka/tutup, periode data, dan validasi. Statistik BPS Agustus 2026 bukan catatan November walaupun dirilis November. Filter hanya tersedia untuk kolom yang didukung. Tidak ada profil pelamar publik, filter penyisihan berdasarkan umur atau jenis kelamin, atau klaim peluang diterima.

## Brand Commitments

TalentGage dengan Gagi, karakter G yang membawa peta. Pencarian dan peta yang bisa dipakai langsung mendahului dua adegan scroll; klik atau sentuh Gagi untuk dialog. Sumber ditaruh dekat angka. Pencarian tidak menunggu animasi.

## Accessibility & Inclusion

Target WCAG 2.2 AA, tanpa klaim konformansi. Gunakan kontrol berlabel, fokus terlihat, reflow 320 CSS px, reduced motion, dan status yang tetap jelas tanpa animasi.
