# Kandidat survei untuk TalentGage

Pemeriksaan awal: 2026-11-23; batas geografi diperbarui 2026-11-24. Status: pengadaan dan audit kandidat, BUKAN penggantian dataset aktif atau persetujuan akademik.

## Penelusuran 25 November 2026: belum ada berkas yang lolos

Target: mikrodata Indonesia tentang aktivitas mencari kerja yang benar-benar dilakukan, lapangan terbaru, akses Rp0 yang bisa ditempuh mahasiswa sendiri, dan ribuan orang yang memenuhi syarat dengan jawaban valid per ukuran. Januari 2025 dan minimum 2.000 orang masih usulan, bukan ketentuan yang disetujui.

| Sumber | Bukti dan batas |
|---|---|
| [SILASTIK Sakernas Agustus 2025](https://silastik.bps.go.id/v3/index.php/mikrodata/detail/ZmpnL2FkNDBLZkJqVTZmUERWbXFZdz09) | Dua DBF, 378,61 MB, Rp7.940.025. Dua contoh unduhan masing-masing hanya lima baris; pada contoh yang memuat `SRH_KERJA`, kelima baris berkode 2. Ini bukan hitungan sampel penuh. Publikasi nasional menyebut target 302.260 rumah tangga, bukan jumlah pencari kerja dalam file. [Akses Rp0](https://tasikmalayakota.bps.go.id/id/news/2026/02/25/715/layanan-tarif-nol-rupiah-bps.html) bergantung pada persetujuan dan kuota institusi; bukan unduhan langsung atau izin distribusi ulang. Publikasi 2026 tersedia; belum ada berkas mikrodata 2026 yang terverifikasi dapat langsung diakses tanpa biaya. |
| [Modul Kemnaker, Sakernas Februari 2025](https://satudata.kemnaker.go.id/satudata-public/2025/04/files/publikasi/1762761212652_Mode%2520Latsar%2520(Modul%2520Elektronik%2520Pengolahan%2520Data%2520Sakernas).pdf) | PDF menyebut dua DBF sumber, tetapi pemeriksaan `pdfinfo -url` dan `pdfdetach -list` menemukan dua tautan SharePoint untuk sintaks label (halaman PDF 15 dan 18) dan nol lampiran tertanam. Tidak ditemukan tautan DBF dalam modul. Kedua tautan sintaks gagal dibuka dari sesi ini; status akses bagi mahasiswa tidak ditetapkan dari kegagalan jaringan. |
| [Global Findex Indonesia](https://microdata.worldbank.org/catalog/7917/variable/F1/V174?name=con30h) | Lapangan 2024, bukan 2025. `con30h` menanyakan apakah responden mencari **atau** melamar kerja secara online dalam tiga bulan terakhir. Katalog: 1.068 kasus, 808 jawaban valid (109 ya, 699 tidak), 260 `Sysmiss`. Angka katalog, bukan audit R atas file; `Sysmiss` tidak dihitung sebagai tidak. Tidak mengukur durasi. [Rilis diolah dan dianonimkan](https://microdata.worldbank.org/catalog/7917); [akses langsung dengan persetujuan ketentuan](https://microdata.worldbank.org/catalog/7917/get-microdata), distribusi ulang perlu persetujuan tertulis. |
| [Survei kebutuhan pengasuhan, World Bank](https://microdata.worldbank.org/catalog/8272/variable/F6/V127?name=d17) | Lapangan Desember 2022–Januari 2023. `d17` memang menanyakan pencarian kerja tujuh hari terakhir: 2.791 jawaban valid, hanya 128 ya menurut katalog. Sampel rumah tangga dengan anak usia 0–6 tahun, bukan seluruh pencari kerja. |
| [Listening to Indonesia, replikasi World Bank](https://reproducibility.worldbank.org/catalog/357) | ZIP `RR_WLD_2025_426.zip` berhasil dibaca, 203 entri. Folder `Data/Raw data/Country_surveys/IDN/` kosong. Grafik `Fig1_IDN.png`–`Fig3_IDN.png` ada, tetapi file respons Indonesia tidak ditemukan. Daftar di README bukan bukti bahwa file disertakan. |
| [Studi durasi pencarian pekerja migran](https://doi.org/10.57125/FEL.2024.09.25.14) | Artikel 2024 menganalisis 1.267 individu dari Sakernas Agustus 2022. Mengukur waktu sampai memperoleh pekerjaan; bukan lama pencarian yang sedang berjalan saat wawancara. Laman artikel tidak menyediakan berkas respons. |
| [Plan Indonesia Labour Market Assessment 2025](https://planindonesia.org/en/labour-market-assessment-year-2025/) | Ringkasan melaporkan 165 pemuda dan 398 alumni lembaga pelatihan pada dua kuesioner berbeda; 474 pemberi kerja bukan pencari kerja. Tidak ditemukan unduhan mikrodata responden pada laman publikasi. |

Kuesioner Sakernas Agustus 2025: *Keadaan Angkatan Kerja Kabupaten Mukomuko 2025*, hlm. 74–75. `SRH_KERJA` mencakup menunggu panggilan/hasil; jangan menganggap seluruh jawaban ya sebagai pencarian aktif. Q20.3 (`SRH_LAMA_Y`/`SRH_LAMA_M`) mencampur pencarian dan persiapan usaha; bulan eksak hanya dapat dipakai jika cohort dan kode memungkinkan pemisahan. `SRH_JOB` mengukur pencarian aktif sebulan terakhir pada kelompok yang dirutekan. Q20.9 (`SRH_DUR`) berisi enam rentang waktu tidak bekerja saat mencari kerja atau mempersiapkan usaha; jangan merata-ratakan kode kategori atau mengartikan durasi sebagai waktu sampai diterima.

Keputusan: Sakernas Agustus 2025 tetap sumber usulan, bukan dataset yang diperoleh. Jumlah orang unik dan jawaban valid per ukuran belum bisa diaudit. Tidak ada perubahan dataset aktif, PRD, atau UI; demo agregat tetap terpisah.

## Keputusan sebelumnya: Indonesia wajib

Pengguna memilih **Harus Indonesia** setelah membaca batas SCE. SCE tidak memenuhi syarat geografi dan tidak dilanjutkan sebagai kandidat utama. Berkas serta audit SCE dipertahankan sebagai jejak riset, bukan dataset aktif. Bagian SCE di bawah merupakan hasil audit historis.

Kandidat Indonesia:

- **Survei pekerja Gen Z kedai kopi/micro-hospitality Malang**, DOI `10.17632/54yd9tggr3.1`, https://data.mendeley.com/datasets/54yd9tggr3/1. Penerbit menyediakan Raw_dataset.xlsx (203 respons menurut dokumentasi), Cleaned_dataset.xlsx (185 respons), codebook dan kuesioner Indonesia; CC BY 4.0. Inspeksi agent pada workbook raw menemukan 203 baris respons dan 84 kolom, termasuk 69 butir. Klaim validitas/psikometrik pada landing page adalah klaim penulis, belum direplikasi. Ada nama/inisial opsional, nama tempat kerja dan timestamp: jangan bundel atau tampilkan raw tanpa perlindungan privasi. Topik pengalaman kerja/niat keluar, bukan perilaku pencarian kerja; perubahan topik membutuhkan keputusan pengguna. Status untouched raw didasarkan deskripsi penulis, bukan verifikasi riwayat ekspor independen.
- **IFLS RAND**, https://www.rand.org/health/surveys/FLS/IFLS/access.html. Mikrodata individu dengan modul pekerjaan; perlu registrasi. Ketentuan melarang membagikan file public-use kepada pihak lain; setiap pengguna perlu akses sesuai ketentuan. Bukan kandidat bundel publik langsung; bukan raw tanpa pengolahan. Tidak mendaftarkan akun pengguna.
- **Sakernas BPS**, https://silastik.bps.go.id/. Cocok topik ketenagakerjaan, tetapi akses/biaya/SPPD serta hak distribusi perlu dipenuhi. Tidak melakukan pembelian atau menyatakan file sampel sebagai dataset lengkap.
- **Persepsi pengguna portal kerja Indonesia**, DOI `10.17632/c56cty32mf.1`, https://data.mendeley.com/datasets/c56cty32mf/1. Metadata resmi CC BY 4.0, penulis Dellania Sanjaya dan Budi Harsanto (Universitas Padjadjaran). Pemeriksaan lanjutan agent menemukan 322 respons × 47 kolom terisi, termasuk 32 butir dengan nilai teramati 1–7. **Ditahan dari integrasi karena kolom tersembunyi berisi nama dan nomor telepon**; rincian di bawah.

Belum ada kandidat Indonesia yang disetujui menjadi dataset utama. Jangan mengubah topik menjadi retensi pekerja hanya karena file mudah diunduh.

### Pemeriksaan kesiapan kerja siswa Aceh — kandidat bersyarat

Sumber: https://data.mendeley.com/datasets/hmn3b4c6c4/4, DOI `10.17632/hmn3b4c6c4.4`, versi 4 terbit 2026-06-15. Review agent atas file publik, belum audit R lokal: `Raw Dataset.xlsx` memiliki 266 respons × 58 kolom, terdiri dari empat demografi berkode, 50 butir (SIE 14, C 10, PsyCap 14, EVS 12) dan empat mean turunan. Ada sheet Codebook serta kuesioner bilingual. Seluruh 13.300 respons butir terisi integer 1–5; 1.064 formula mean sesuai butir sumber menurut pemeriksaan agent. Ini data tingkat responden yang telah dikodekan dan ditambah skor, bukan ekspor koleksi tanpa pengolahan.

Tidak ditemukan identitas langsung, sheet/baris/kolom tersembunyi, komentar, external links, objek tertanam atau makro pada workbook yang diperiksa. Namun 206 responden berusia 16–17; kombinasi empat demografi mencakup kelompok singleton. Jangan tampilkan contoh baris atau tabulasi kelompok kecil. Metadata file masih memiliki creator/editor; bagian binary printer settings belum diperiksa penuh.

**Batas substantif dan dokumentasi:**
- Mengukur pengalaman magang, kompetensi, modal psikologis dan persepsi kesiapan kerja siswa vokasi Aceh, bukan peluang diterima kerja atau kinerja karyawan. Perubahan topik/populasi memerlukan persetujuan pengguna.
- Versi 4 memberi jangkar tengah netral; versi 2 menulis “Kurang Setuju / Disagree less”. Belum diketahui versi instrumen yang benar-benar diberikan saat pengumpulan 2022. Jangan menyatakan jangkar v4 pasti instrumen lapangan.
- Artikel dan repository berbeda mengenai metode/tanggal sampling. Workbook tidak memiliki sekolah/distrik atau bobot untuk mereplikasi desain berstrata.
- Jumlah akreditasi workbook 131 A / 135 B berbeda dari artikel 154 A / 112 B; beberapa narasi jumlah sampel dan demografi juga tidak konsisten. Tidak memperbaiki data agar cocok artikel.
- Artikel mengklaim persetujuan etik tahun 2025 untuk koleksi 2022; penjelasan waktu dan rincian persetujuan wali belum ditemukan. Ini ketidakjelasan, bukan bukti pelanggaran etik.
- Repository CC BY 4.0, tetapi artikel menyebut penggunaan akademis/riset saja. Penggunaan komersial atau bundel publik belum dianggap selesai izinnya.

Keputusan: kandidat pembelajaran **bersyarat**, bukan pengganti otomatis. Jika dipilih, pin versi, audit ulang melalui R, hitung ulang mean dari butir, jelaskan perubahan versi serta batas skala, minimalkan demografi, dan jangan mengklaim representasi Indonesia atau sebab-akibat. Tidak ada file kandidat disalin ke proyek oleh parent.

Bukti:
- Manifest: https://data.mendeley.com/public-api/datasets/hmn3b4c6c4/files?folder_id=root&version=4&%24limit=1000
- Artikel: https://pmc.ncbi.nlm.nih.gov/articles/PMC13333311/
- Workbook: https://data.mendeley.com/public-files/datasets/hmn3b4c6c4/files/d7383f7e-8b2b-467a-9d3e-8047e47bff86/file_downloaded
- SHA-256 workbook hasil agent: `f5e6fcdbb4e5687871a0b1727ca1f2ba3e1e7e6f785895ad763324617bcc064f` (84.057 byte).
- Kuesioner: https://data.mendeley.com/public-files/datasets/hmn3b4c6c4/files/c71578ec-cac7-4fe9-bf1e-4ccb6a562284/file_downloaded
- SHA-256 kuesioner hasil agent: `c8b23356b2de6adde7f6ef4fdf0211da19abd5bfe9c848019000feb9f23cf981`.

### Pemeriksaan pelamar kerja Jawa — kandidat, dokumentasi belum cukup

Deposit konsep https://zenodo.org/records/23724794 mengarah ke versi yang diperiksa: https://zenodo.org/records/23724795, DOI `10.5281/zenodo.23724795`, terbit 2026-10-28. Metadata: https://zenodo.org/api/records/23724795. Lisensi CC BY 4.0. Pemeriksaan skema agent dikonfirmasi melalui R lokal terhadap unduhan sementara: checksum cocok, 351 × 69, 33 header memiliki spasi di akhir, seluruh respons berkode 1–5. CSV sumber tidak disalin ke proyek.

File tunggal CSV delimiter titik koma, 49.414 byte: **351 baris respons × 69 kolom butir**. Seluruh 24.219 sel merupakan kode numerik 1–5; tidak ditemukan missing, kode di luar rentang, vektor respons duplikat atau baris konstan pada semua butir. Tidak ada kolom identitas, demografi atau teks bebas dalam matriks. CSV tidak memiliki mekanisme sheet/kolom tersembunyi. Ini memperbaiki risiko identitas langsung dibanding kandidat sebelumnya, bukan bukti anonimitas/izin rilis secara menyeluruh.

Header memiliki 33 nama dengan whitespace akhir; trimming tidak menghasilkan nama duplikat. Prefix berisi IQ (19 butir), UX (30), PDV (11), ITA (9). Deskripsi menyebut interface quality, user experience, perceived digital visibility dan intention to apply; jangan mengarang arti subskala atau menjadikannya kunci scoring tervalidasi.

**Gate belum lolos:** tidak ada teks pertanyaan, jangkar skala, codebook, reverse coding, aturan komposit, riwayat pembersihan atau dasar persetujuan rilis respons dalam deposit yang diperiksa. Nilai 1–5 tidak membuktikan skala sangat tidak setuju–sangat setuju. Tidak adanya missing tidak membuktikan untouched raw. Deskripsi menyatakan purposive sampling pelamar kerja di Jawa; lokasi/demografi dan proses seleksi tidak dapat diverifikasi dari matriks tanpa kolom tersebut. Sampel tidak mendukung klaim seluruh Indonesia.

Checksum hasil agent: SHA-256 `abc9f1acbd1c8b45f3364d02d4c6eafdf8f34461d07d93d9aed3193a4d95d54d`; MD5 `7574df081a3d4b222a56819096b65d6e`, cocok metadata Zenodo. Inventaris file: https://zenodo.org/api/records/23724795/files.

Keputusan: kandidat menjanjikan untuk audit numerik, **belum dataset aktif atau dasar interpretasi konstruk**. Penelusuran judul/penulis tidak menemukan instrumen publik yang cocok; skala studi lain tidak dipakai sebagai pengganti. Draf permintaan kuesioner, scoring, riwayat pengolahan dan dasar rilis ada di [DRAF_PERMINTAAN_INSTRUMEN_JAWA.md](DRAF_PERMINTAAN_INSTRUMEN_JAWA.md), belum dikirim.

Reproduksi: unduh CSV dari versi Zenodo di atas, lalu `Rscript scripts/audit_java_job_seekers.R /path/to/source.csv`. Skrip tidak mengubah file atau menampilkan baris responden. Contoh hasil agregat: untuk `ITA-ISI1.`, kode 1–5 masing-masing muncul 3, 13, 41, 150, dan 144 kali. Tidak ditafsirkan sebagai jawaban terhadap pertanyaan tertentu sampai instrumen tersedia.

### Pemeriksaan lanjutan portal kerja Unpad — ditahan dari integrasi

Review agent pada `Dataset.xlsx` (87.492 byte), satu sheet `Form Responses 1`, menemukan 322 baris respons dan 47 kolom terisi. Dua baris respons tersembunyi tetap dihitung. Rentang Excel A1:BH381 mencakup sel kosong/berformat; bukan jumlah responden. Ada 32 butir, seluruhnya terisi dengan nilai teramati 1–7. Jumlah ini hasil inspeksi agent, belum direplikasi melalui skrip R lokal.

**Blocker privasi:** kolom tersembunyi A–D berisi timestamp, nama, nomor telepon dan persetujuan partisipasi. Nama dan nomor telepon terisi pada seluruh 322 respons. Kolom Initial serta rincian domisili/pekerjaan menambah risiko identifikasi ulang. Kolom tersembunyi bukan anonimisasi. Persetujuan berpartisipasi tidak membuktikan izin publikasi identitas atau distribusi ulang respons individual. Jangan salin workbook mentah ke aplikasi/repo publik.

Butir mencakup information relevance (4), information accuracy (4), timeliness (3), perceived usefulness (6), perceived ease of use (6), e-trust (6), website attitude (3). Teks pertanyaan Inggris tersedia dalam header, tetapi deposit tidak menyediakan codebook/kuesioner terpisah, definisi jangkar skala, aturan scoring atau protokol sampling. Beberapa butir berkalimat negatif; tidak boleh mengasumsikan reverse coding. Campuran kolom persetujuan Indonesia/Inggris menunjukkan kemungkinan penyuntingan/terjemahan; bukan bukti untouched export.

Keputusan: lebih dekat ke topik pencarian kerja, tetapi **belum boleh diintegrasikan**. Prioritaskan rilis terdeidentifikasi dari penulis dengan instrumen/scoring jelas; penghapusan nama saja bukan bukti risiko privasi selesai. Tidak menghubungi penulis atau mengunduh raw ke proyek.

Sumber:
- Deposit: https://data.mendeley.com/datasets/c56cty32mf/1
- Metadata file: https://data.mendeley.com/public-api/datasets/c56cty32mf/files?folder_id=root&version=1&%24start=0&%24limit=1000
- File diperiksa agent: https://data.mendeley.com/public-files/datasets/c56cty32mf/files/ec4aae2f-561a-4a26-8399-1706493eb5c9/file_downloaded

### Pemeriksaan lanjutan Malang — ditahan dari integrasi

Review agent atas codebook dan kuesioner menemukan blocker berikut; bukan verifikasi ulang nilai respons atau metrik psikometrik:

- Kuesioner menjanjikan jawaban anonim/rahasia, penggunaan akademis/skripsi, serta pengolahan agregat agar identitas tidak terlihat. Raw memiliki kolom identitas. CC BY 4.0 tidak menyelesaikan ketidakjelasan izin pengungkapan tingkat responden; menghapus nama saja belum cukup untuk menyatakan aman dibundel.
- Pemetaan Job Satisfaction pada codebook tidak selaras dengan butir kuesioner; label berulang dan pergeseran makna ditemukan. Jangan memetakan hanya berdasarkan posisi kolom.
- Sembilan butir Turnover Intention menyatakan keinginan keluar, tetapi codebook menandai semuanya reverse-coded sambil mengklaim skor tinggi berarti niat keluar lebih tinggi. Transformasi 8 − respons justru membalik arah tersebut. Transformasi aktual pada cleaned file belum diverifikasi.
- Butir Job Insecurity nomor 58 ditandai reverse pada kuesioner, tetapi JobIns7 tidak ditandai reverse pada codebook. Jumlah flag berbeda: 16 pada instrumen versus 15 pada codebook.
- Gaji dan masa kerja berupa kategori rentang, bukan rupiah/bulan tepat. Batas kategori gaji berbeda antara instrumen dan codebook; mean kode kategori tidak boleh dipresentasikan sebagai mean gaji.
- Kerangka sampel, probabilitas pemilihan, response rate dan bobot belum ditemukan pada dokumen yang direview. Sampel pekerja kedai kopi Malang tidak mewakili seluruh pekerja Indonesia.

Keputusan: **jangan integrasikan atau bundel kandidat Malang sebelum klarifikasi privasi dan pemetaan instrumen**. Jangan memperbaiki label/scoring secara diam-diam untuk membuat hasil cocok. Tidak ada raw Malang disalin ke proyek oleh parent.

Sumber dokumen review:
- Metadata: https://data.mendeley.com/public-api/datasets/54yd9tggr3/snapshot/1
- Codebook: https://data.mendeley.com/public-files/datasets/54yd9tggr3/files/e4f0d9a5-0f7e-428c-bb5b-e13ac38859b3/file_downloaded
- Kuesioner Indonesia: https://data.mendeley.com/public-files/datasets/54yd9tggr3/files/569dc639-3545-48eb-91a6-13409327e3e8/file_downloaded

## Kebutuhan yang dikoreksi

Pengguna membutuhkan jawaban tingkat responden untuk diolah, bukan rekap wilayah. Pengguna memilih pencarian survei publik. Data sekunder tingkat responden tidak sama dengan data primer kelompok; mikrodata public-use tidak otomatis ekspor survei yang belum pernah dibersihkan. Belum ada bukti dosen menerima perubahan geografi atau rilis public-use yang telah diedit.

Dataset BPS tetap disimpan tanpa perubahan, tetapi tidak memenuhi kebutuhan utama ini. Implementasi React yang ada belum memakai kandidat survei.

## Kandidat utama yang berhasil diperoleh

**SCE Job Search Supplement / SCE Job Search Survey**, Federal Reserve Bank of New York, Amerika Serikat.

- Katalog resmi: https://www.newyorkfed.org/microeconomics/databank
- XLSX: https://www.newyorkfed.org/medialibrary/interactives/sce/sce/downloads/data/sce-job-search-complete-microdata.xlsx
- Codebook/kuesioner: https://www.newyorkfed.org/medialibrary/interactives/sce/sce/downloads/data/sce-labor-market-survey-data-codebook.pdf
- Ketentuan: https://www.newyorkfed.org/privacy/termsofuse
- Jangan tertukar dengan SCE Labor Market Survey empat bulanan: kandidat ini Job Search Supplement tahunan bulan Oktober. Nama file PDF membingungkan, tetapi judul internal terverifikasi SCE JOB SEARCH SUPPLEMENT, April 2025.
- File tersimpan tanpa mengubah respons di `data/candidates/sce_job_search/`.
- XLSX 29.441.051 byte, SHA-256 `42534d3f2bdae58dd519a7b63a9bc20632d9427161bcedefdee2629d76b80763`.
- PDF 635.459 byte, SHA-256 `e5227cc6f94109922389eb9c6656ba7deeb45beeb0adee7bcb9d5e738209e726`.

### Hasil audit berkas aktual

R/readxl membaca sheet Disclaimer, Notes, Data. Sheet Data berisi 13.439 baris dan 625 kolom, tahun 2013–2024. Ini jumlah respons lintas gelombang, bukan ukuran sampel tunggal untuk semua analisis.

Kandidat gelombang awal: **2024, 1.021 respons**. Tidak membuang baris dari file sumber. Codebook menjelaskan sampel kepala rumah tangga usia 18+ di AS dan repeated cross-sections, bukan panel longitudinal untuk mengikuti individu.

`responseid` berulang antar-tahun; kunci `year + responseid` tidak duplikat. `userid` tidak berulang dalam snapshot yang diperiksa. Semua bobot 2024 terisi dan positif. Bobot bukan jumlah orang yang dapat langsung dijumlahkan menjadi populasi nasional.

| Variabel sumber | Arti | Terisi 2024 | Kosong | Rentang teramati |
|---|---|---:|---:|---|
| js7_search_hours_spent | Jam aktivitas pencarian selama 7 hari terakhir, hanya yang mencari dalam 4 minggu terakhir | 201 | 820 | 0–72 |
| js14_applied_last4wks | Jumlah calon pemberi kerja yang dilamar dalam 4 minggu terakhir, bukan otomatis jumlah klik/berkas lamaran | 940 | 81 | 0–489 |
| l7_days_spent_searching | Lama mencari kerja, dikonversi penyedia ke hari | 201 | 820 | 0–2640 |
| js18b_numinterviews_last4wks | Jumlah wawancara dalam 4 minggu terakhir, pertanyaan lanjutan JS18a | 73 | 948 | 0–20 |

Angka di atas merupakan profil audit R, bukan hasil penelitian. Nilai ekstrem tidak dihapus. Kosong tidak dianggap nol. JS7 terisi tepat pada 201 respons dengan L5=1 atau L6 dalam {1,2}; tidak ditemukan mismatch routing untuk pemeriksaan ini. Seluruh JS18b terisi memiliki JS18a=1; audit belum menyelesaikan seluruh cabang/sentinel/instrumen.

### Temuan yang menghalangi klaim valid penuh

1. **Bukan untouched raw.** Penyedia menyatakan respons Other dikodekan ulang, variabel `_rc` memiliki flag imputasi/recoding, durasi L7 dikonversi menjadi hari, dan beberapa earnings 2013 dikonversi. Tidak boleh menyebut rilis ini ekspor asli tanpa pengolahan.
2. **Geografi AS, bukan Indonesia/Jawa Barat.** Judul dan interpretasi lama tidak berlaku jika kandidat dipilih.
3. **Tidak semua responden pencari kerja.** Sampel juga berisi orang bekerja, pensiunan dan kategori lain; cohort harus mengikuti pertanyaan.
4. **Missing bersifat routing juga.** JS7 kosong bukan bukti 820 orang gagal menjawab; JS18b kosong tidak otomatis berarti nol wawancara.
5. **Selisih versi dokumentasi:** 2013 workbook 1.379 vs codebook 1.333; 2014 workbook 1.219 vs codebook 1.225. Tahun 2015–2024 cocok. Penyebab belum diketahui; jangan koreksi agar cocok atau gabungkan seluruh tahun tanpa kajian.
6. **Codebook memiliki inkonsistensi teks routing:** L5b menyebut L5=2 untuk No sementara pilihan L5 mencantumkan No=0; beberapa tindak lanjut L6 juga menyebut L6=2 sebagai No sementara opsi utama No=3. Profil JS7 konsisten dengan opsi utama, tetapi tidak membenarkan semua cabang secara otomatis.
7. **Pembobotan:** pelajaran mean/median/SD tanpa bobot hanya mendeskripsikan responden terpilih. Estimasi populasi dan ketidakpastian memerlukan rancangan survei yang sesuai, bukan cukup menambahkan bobot ke semua rumus.

### Atribusi dan penggunaan

Ketentuan situs mengizinkan penggunaan, salinan dan turunan dengan syarat; bukan klaim CC0/CC-BY. Simpan lembar Disclaimer/Notes, judul sumber, URL, dan pisahkan transformasi TalentGage dari rilis penyedia. Penyedia tidak mendukung atau bertanggung jawab atas analisis TalentGage. Jangan menerapkan lisensi aplikasi yang lebih membatasi pada konten data sumber.

Atribusi/disclaimer dalam workbook yang diunduh:

> Source: Survey of Consumer Expectations, © 2013-2026 Federal Reserve Bank of New York (FRBNY). The SCE data are available without charge at http://www.newyorkfed.org/microeconomics/sce and may be used subject to license terms posted there. FRBNY disclaims any responsibility or legal liability for this analysis and interpretation of Survey of Consumer Expectations data.

Terms situs juga memuat redaksi atribusi ©2013-2020; pertahankan notice spesifik workbook di atas dan tautan ketentuan. Verifikasi ketentuan kembali sebelum distribusi aplikasi publik. Tidak memakai logo FRBNY atau menyiratkan endorsement.

## Kandidat pembanding

| Kandidat | Bukti yang diperiksa | Keputusan sementara |
|---|---|---|
| Resume Genius US Job Seekers Survey 2026 | Repository penerbit menyatakan CSV per responden, CC BY 4.0, de-identifikasi; metadata sample_n=1000, vendor Pollfish, tanggal fieldwork kosong | Alternatif, belum audit CSV; banyak kategori/matriks, belum dipilih untuk pelajaran numerik |
| ILO School-to-Work Transition Survey | Situs resmi menyediakan metadata/kuesioner, akses file lewat permintaan nama/organisasi ke ILO | Bukan unduhan instan; tidak mengirim permintaan atas nama pengguna |
| BPS Sakernas | Panduan SILASTIK menjelaskan permintaan mikrodata, abstrak, persetujuan penggunaan dan proses pembayaran | Relevan Indonesia, bukan diasumsikan gratis/langsung dapat dibundel; tidak membuat transaksi |

Referensi pembanding:
- https://github.com/Resume-Genius-Official/research-data
- https://raw.githubusercontent.com/Resume-Genius-Official/research-data/main/us_job_seeker_survey_2026/survey_meta.json
- https://www.ilo.org/resource/school-work-transition-survey-swts-micro-data-files
- https://silastik.bps.go.id/

## Gate aktif sebelum integrasi UI

1. Wajib respons individu dari Indonesia. SCE tidak lolos dan tidak diaktifkan. Catat riwayat pengolahan penyedia; jangan menyebut semua mikrodata sebagai untouched raw.
2. Verifikasi privasi, izin penggunaan/distribusi, instrumen dan pemetaan variabel sebelum menyalin data ke proyek. Periksa juga sheet, baris dan kolom tersembunyi. Lisensi terbuka bukan bukti persetujuan pengungkapan identitas.
3. Konfirmasikan perubahan topik jika kandidat mengukur retensi, kesiapan kerja atau sikap terhadap portal, bukan aktivitas mencari kerja. Jangan mengubah makna konstruk agar cocok dengan judul lama.
4. Audit melalui R untuk satu sampel/gelombang dan sedikit variabel: unit observasi, missing/routing, skala, reverse coding, bobot, serta pengecualian. Jangan memperlakukan kode kategori sebagai pengukuran kontinu atau skor Likert sebagai ukuran aktivitas pencarian.
5. Pisahkan sumber yang boleh disimpan, turunan terlabel, dan keluaran analisis R. Data beridentitas tidak boleh menjadi fixture, contoh tabel atau aset frontend publik.
6. Bangun impor, audit, persetujuan aturan, lalu pembahasan. Interaksi median dan jejak nilai mengikuti observasi nyata; bukan animasi proses palsu.
7. Batasi klaim pada populasi dan desain yang didukung. Blokir inferensi populasi tanpa dasar, klasifikasi PAN/PAK tanpa dasar, dan penghapusan outlier otomatis.

## Reproduksi audit

`Rscript scripts/audit_survey_candidate.R`

Memakai paket R yang sudah terpasang: readxl, openssl, jsonlite. Memverifikasi SHA-256 sumber, struktur, kunci observasi, bobot dan profil/routing terbatas; menghasilkan `data/candidates/sce_job_search/audit.json`. Assertions lulus pada snapshot di atas. Tidak mengunduh ulang, mengaktifkan dataset, melakukan imputasi, atau menghasilkan estimasi populasi.
