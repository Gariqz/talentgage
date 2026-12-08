# Run from project root: Rscript tests/milestone0.R
source("R/milestone0.R")
a <- build_milestone0()
stopifnot(nrow(a$tidy) == 243, nrow(a$wide) == 27,
          all(a$horizontal$delta == 0),
          identical(as.numeric(a$vertical$delta), c(1083, 863, 1946, 0, 0, 0, 0, 0, 0)))
# Independent visually checked source anchors (PDF pp.219-221).
w <- a$wide
stopifnot(w$pencari_kerja_Total[w$wilayah_id == "Kabupaten Kuningan"] == 10715,
          w$lowongan_Total[w$wilayah_id == "Kabupaten Karawang"] == 154,
          w$penempatan_Total[w$wilayah_id == "Kabupaten Karawang"] == 17954,
          w$penempatan_Total[w$wilayah_id == "Kota Banjar"] == 1040,
          sum(w$pencari_kerja_Total) == 335871,
          sum(w$lowongan_Total) == 186926,
          sum(w$penempatan_Total) == 198649)
# Trust boundary: malformed duplicate cell must stop, never generate active data.
tmp <- tempfile("talentgage-test-")
dir.create(file.path(tmp, "data/extracted"), recursive = TRUE)
raw <- read.csv("data/extracted/source_cells.csv", colClasses = c(nilai_asli = "character"))
write.csv(rbind(raw, raw[1, ]), file.path(tmp, "data/extracted/source_cells.csv"), row.names = FALSE)
stopifnot(inherits(try(build_milestone0(tmp), silent = TRUE), "try-error"))
unlink(tmp, recursive = TRUE)
cat("PASS: arithmetic, counts, source anchors, duplicate rejection. Not a claim of unrestricted analytical fitness.\n")
