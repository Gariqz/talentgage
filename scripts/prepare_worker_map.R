# Run from repo root: Rscript scripts/prepare_worker_map.R [tpt.json [employed.json]]
prepare_worker_map <- function(output, employed_output = NULL) {
  data_dir <- "data/portal"
  crosswalk <- read.csv(file.path(data_dir, "worker-map-crosswalk.csv"), colClasses = "character")
  tpt <- read.csv(file.path(data_dir, "jabar-tpt-2026-08.csv"), colClasses = "character")
  geo <- jsonlite::read_json(file.path(data_dir, "jabar-adm2-simplified.geojson"))
  keys <- c(as.character(3201:3218), as.character(3271:3279))
  features <- geo$features
  prop <- function(key) vapply(features, function(f) f$properties[[key]], character(1))
  shape_ids <- prop("shapeID")
  stopifnot(identical(crosswalk$id, keys), !anyNA(crosswalk), !anyDuplicated(crosswalk$name),
            !anyDuplicated(crosswalk$shapeID), !anyDuplicated(tpt$name), !anyNA(tpt),
            setequal(crosswalk$name, tpt$name), all(grepl("^[0-9]{1,3}\\.[0-9]{2}$", tpt$tpt)),
            identical(geo$type, "FeatureCollection"), !anyDuplicated(shape_ids),
            setequal(shape_ids, crosswalk$shapeID), all(prop("shapeGroup") == "IDN"),
            all(prop("shapeType") == "ADM2"))
  index <- match(crosswalk$shapeID, shape_ids)
  stopifnot(identical(prop("shapeName")[index], crosswalk$shapeName))
  value <- as.numeric(tpt$tpt[match(crosswalk$name, tpt$name)])
  stopifnot(all(value >= 0 & value <= 100))

  rings <- lapply(features[index], function(feature) {
    g <- feature$geometry
    polygons <- switch(g$type, Polygon = list(g$coordinates), MultiPolygon = g$coordinates,
                       stop("Expected Polygon or MultiPolygon."))
    stopifnot(length(polygons) > 0L, all(lengths(polygons) > 0L))
    lapply(do.call(c, polygons), function(ring) {
      stopifnot(length(ring) >= 4L, all(lengths(ring) == 2L), identical(ring[[1L]], tail(ring, 1L)[[1L]]))
      xy <- matrix(unlist(ring), ncol = 2, byrow = TRUE)
      stopifnot(is.numeric(xy), all(is.finite(xy)), all(xy[, 1] > 106 & xy[, 1] < 109),
                all(xy[, 2] > -8 & xy[, 2] < -5))
      xy
    })
  })
  extent <- apply(do.call(rbind, unlist(rings, recursive = FALSE)), 2, range)
  # Local equirectangular display: correct longitude scale at center latitude; north up.
  lon_scale <- cos(mean(extent[, 2]) * pi / 180)
  scale <- 760 / (diff(extent[, 1]) * lon_scale)
  to_path <- function(ring) {
    x <- round(20 + (ring[, 1] - extent[1, 1]) * lon_scale * scale, 1)
    y <- round(20 + (extent[2, 2] - ring[, 2]) * scale, 1)
    stopifnot(sum(head(x, -1L) * tail(y, -1L) - tail(x, -1L) * head(y, -1L)) != 0)
    xy <- paste(format(x, trim = TRUE, scientific = FALSE, decimal.mark = "."),
                format(y, trim = TRUE, scientific = FALSE, decimal.mark = "."), sep = ",")
    xy <- head(xy, -1L)
    paste0("M", paste(xy[c(TRUE, tail(xy, -1L) != head(xy, -1L))], collapse = " "), "Z")
  }
  paths <- vapply(rings, function(region) paste(vapply(region, to_path, character(1)), collapse = ""), character(1))

  labels <- c("< 4%", "4% \u2013 < 6%", "6% \u2013 < 7%", "7% \u2013 < 8%", "\u2265 8%")
  colors <- c("#D9E9DF", "#B4D6C6", "#7DB6A5", "#438D81", "#176B68")
  snapshot <- list(
    title = "Tingkat Pengangguran Terbuka menurut Kabupaten/Kota di Jawa Barat",
    period = "Agustus 2026",
    unit = "persen",
    sourceLabel = "BPS Provinsi Jawa Barat \u00b7 Keadaan Ketenagakerjaan Provinsi Jawa Barat Agustus 2026, Lampiran 3 (rilis 5 November 2026)",
    sourceUrl = "https://jabar.bps.go.id/id/pressrelease/2026/11/05/169973/tingkat-pengangguran-terbuka--tpt--sebesar-6-67-persen.html",
    geographyLabel = "geoBoundaries IDN ADM2 (2020) \u00b7 BPS, WFP, OCHA ROAP \u00b7 CC BY 3.0 IGO \u00b7 disederhanakan",
    geographyUrl = "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/IDN/ADM2/geoBoundaries-IDN-ADM2-metaData.txt",
    note = "TPT adalah persentase penganggur terhadap angkatan kerja (Sakernas). Bukan jumlah pekerja atau lowongan. Batas wilayah untuk visualisasi, bukan rujukan hukum.",
    legend = data.frame(label = labels, color = colors),
    regions = data.frame(id = crosswalk$id, name = crosswalk$name, path = paths,
                         value = value, display = paste0(formatC(value, format = "f", digits = 2, decimal.mark = ","), "%"),
                         color = colors[findInterval(value, c(0, 4, 6, 7, 8))]),
    viewBox = paste("0 0 800", ceiling(40 + diff(extent[, 2]) * scale))
  )
  write_snapshot <- function(data, path) {
    dir.create(dirname(path), showWarnings = FALSE, recursive = TRUE)
    tmp <- tempfile(tmpdir = dirname(path))
    on.exit(unlink(tmp))
    jsonlite::write_json(data, tmp, auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null")
    stopifnot(file.rename(tmp, path))
  }
  if (is.null(employed_output)) return(write_snapshot(snapshot, output))
  stopifnot(normalizePath(output, mustWork = FALSE) != normalizePath(employed_output, mustWork = FALSE))

  employed <- read.csv(file.path(data_dir, "jabar-employed-2025-08.csv"), colClasses = "character")
  stopifnot(!anyNA(employed), !anyDuplicated(employed$id), setequal(employed$id, keys),
            all(grepl("^[1-9][0-9]{0,7}$", employed$employed)))
  count <- as.integer(employed$employed[match(keys, employed$id)])
  # Fail on a transcription discrepancy; never change any published district value.
  stopifnot(sum(count) == 24506852)
  count_snapshot <- snapshot
  count_snapshot$title <- "Jumlah Penduduk Bekerja menurut Kabupaten/Kota di Jawa Barat"
  count_snapshot$period <- "Agustus 2025"
  count_snapshot$unit <- "orang"
  count_snapshot$sourceLabel <- "BPS Provinsi Jawa Barat \u00b7 Pekerja Formal dan Informal Provinsi Jawa Barat 2025, Lampiran 9 (rilis 23 Juni 2026, revisi 6 Oktober 2026)"
  count_snapshot$sourceUrl <- "https://jabar.bps.go.id/id/publication/2026/06/23/a11d5c71c53d6ef49775b769/pekerja-formal-dan-informal-provinsi-jawa-barat-2025.html"
  count_snapshot$note <- "Estimasi Sakernas Agustus 2025: jumlah penduduk bekerja, formal dan informal. Bukan jumlah lowongan. Batas wilayah untuk visualisasi, bukan rujukan hukum."
  count_labels <- c("< 250.000", "250.000 \u2013 < 500.000", "500.000 \u2013 < 1.000.000",
                    "1.000.000 \u2013 < 1.500.000", "\u2265 1.500.000")
  count_snapshot$legend <- data.frame(label = count_labels, color = colors)
  count_snapshot$regions$value <- count
  count_snapshot$regions$display <- paste(formatC(count, format = "d", big.mark = ".", decimal.mark = ","), "orang")
  count_snapshot$regions$color <- colors[findInterval(count, c(0, 250000, 500000, 1000000, 1500000))]
  write_snapshot(snapshot, output)
  write_snapshot(count_snapshot, employed_output)
}

if (sys.nframe() == 0L) {
  args <- commandArgs(trailingOnly = TRUE)
  stopifnot(length(args) <= 2L)
  if (!length(args)) args <- file.path("frontend/public/data", c("worker-map.json", "worker-map-employed.json"))
  prepare_worker_map(args[[1L]], if (length(args) == 2L) args[[2L]])
}
