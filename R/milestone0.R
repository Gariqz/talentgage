# Milestone 0 only. All transformations and audit calculations use base R.
# Run from project root: Rscript R/milestone0.R
build_milestone0 <- function(root = ".") {
  source_path <- file.path(root, "data/extracted/source_cells.csv")
  d <- read.csv(source_path, stringsAsFactors = FALSE, check.names = FALSE,
                colClasses = c(nilai_asli = "character"))
  required <- c("source_page", "printed_page", "source_row", "tipe_wilayah",
                "nama_wilayah", "indikator", "jenis_kelamin", "nilai_asli", "nilai")
  stopifnot(identical(names(d), required), nrow(d) == 252L,
            !anyNA(d), all(is.finite(d$nilai)), all(d$nilai >= 0),
            all(d$nilai == trunc(d$nilai)),
            all(as.numeric(gsub(".", "", d$nilai_asli, fixed = TRUE)) == d$nilai),
            !anyDuplicated(d[c("source_row", "indikator", "jenis_kelamin")]))
  dir.create(file.path(root, "data/processed"), recursive = TRUE, showWarnings = FALSE)
  dir.create(file.path(root, "data/metadata"), recursive = TRUE, showWarnings = FALSE)
  save_csv <- function(x, path) write.csv(x, file.path(root, path), row.names = FALSE, na = "")
  indicators <- c("pencari_kerja", "lowongan", "penempatan")
  horizontal <- do.call(rbind, lapply(indicators, function(ind) {
    do.call(rbind, lapply(1:28, function(i) {
      a <- d[d$indikator == ind & d$source_row == i, ]
      stopifnot(setequal(a$jenis_kelamin, c("L", "P", "Total")))
      get <- function(sex) a$nilai[a$jenis_kelamin == sex]
      data.frame(indikator = ind, source_row = i, tipe_wilayah = a$tipe_wilayah[1],
                 nama_wilayah = a$nama_wilayah[1], laki_laki = get("L"), perempuan = get("P"),
                 total_cetak = get("Total"), delta = get("L") + get("P") - get("Total"))
    }))
  }))
  stopifnot(nrow(horizontal) == 84L, all(horizontal$delta == 0))
  vertical <- do.call(rbind, lapply(indicators, function(ind) {
    do.call(rbind, lapply(c("L", "P", "Total"), function(sex) {
      a <- d[d$indikator == ind & d$jenis_kelamin == sex, ]
      total <- sum(a$nilai[a$tipe_wilayah != "Provinsi"])
      printed <- a$nilai[a$tipe_wilayah == "Provinsi"]
      stopifnot(length(printed) == 1L)
      data.frame(indikator = ind, jenis_kelamin = sex, jumlah_wilayah = total,
                 total_provinsi_cetak = printed, delta = total - printed,
                 status = if (total == printed) "MATCH" else "UNRESOLVED_SOURCE_MISMATCH")
    }))
  }))
  save_csv(horizontal, "data/metadata/horizontal_checks.csv")
  save_csv(vertical, "data/metadata/vertical_checks.csv")
  save_csv(d[d$tipe_wilayah == "Provinsi", ], "data/metadata/printed_province_totals.csv")
  # ponytail: no official region-code source verified; use full names as keys,
  # add official codes only after an attributed/versioned mapping is audited.
  tidy <- d[d$tipe_wilayah != "Provinsi", ]
  tidy$tahun <- 2025L
  tidy$wilayah_id <- paste(tidy$tipe_wilayah, tidy$nama_wilayah)
  tidy$dataset_id <- "bps_jabar_dalam_angka_2026_tabel_3_2_17"
  tidy$satuan <- "hitungan administratif; definisi satuan rinci belum dikonfirmasi"
  tidy$status_audit <- ifelse(tidy$indikator == "pencari_kerja",
                             "DESKRIPTIF_BERSYARAT_SELISIH_PROVINSI", "DESKRIPTIF_BERSYARAT_DEFINISI")
  stopifnot(nrow(tidy) == 243L, length(unique(tidy$wilayah_id)) == 27L,
            length(unique(tidy$wilayah_id[tidy$tipe_wilayah == "Kabupaten"])) == 18L,
            length(unique(tidy$wilayah_id[tidy$tipe_wilayah == "Kota"])) == 9L)
  save_csv(tidy, "data/processed/jabar_labour_2025_tidy.csv")
  ids <- unique(tidy$wilayah_id)
  wide <- unique(tidy[c("tahun", "wilayah_id", "tipe_wilayah", "nama_wilayah")])
  wide <- wide[match(ids, wide$wilayah_id), ]
  for (ind in indicators) for (sex in c("L", "P", "Total")) {
    a <- tidy[tidy$indikator == ind & tidy$jenis_kelamin == sex, ]
    wide[[paste(ind, sex, sep = "_")]] <- a$nilai[match(wide$wilayah_id, a$wilayah_id)]
  }
  save_csv(wide, "data/processed/jabar_labour_2025_wide.csv")
  relations <- wide[c("wilayah_id", "pencari_kerja_Total", "lowongan_Total", "penempatan_Total")]
  relations$penempatan_melebihi_lowongan <- relations$penempatan_Total > relations$lowongan_Total
  relations$penempatan_melebihi_pencari <- relations$penempatan_Total > relations$pencari_kerja_Total
  save_csv(relations, "data/metadata/cross_indicator_flags.csv")
  # These are warnings, not corrections: no matched-person/cohort denominator proven.
  message("Milestone 0: 243 cells / 27 regions. Arithmetic checks complete; analytical approval CONDITIONAL.")
  invisible(list(tidy = tidy, wide = wide, horizontal = horizontal, vertical = vertical))
}
if (sys.nframe() == 0L) build_milestone0()
