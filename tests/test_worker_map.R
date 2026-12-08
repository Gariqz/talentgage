# Validate published artifact without sourcing generator. Run from repo root.
path <- "frontend/public/data/worker-map.json"
map <- jsonlite::fromJSON(path)
regions <- map$regions
ids <- as.character(c(3201:3218, 3271:3279))
# Independently checked against Lampiran 3, column (4), not against input CSV.
expected <- c(7.60, 7.11, 6.00, 6.53, 6.35, 3.67, 3.95, 7.56, 6.28, 3.57,
              6.05, 6.38, 6.77, 7.47, 7.88, 8.71, 6.45, 1.76, 7.90, 8.02,
              7.16, 6.20, 7.12, 6.48, 8.65, 6.29, 5.13)
stopifnot(
  identical(names(map), c("title", "period", "unit", "sourceLabel", "sourceUrl",
                          "geographyLabel", "geographyUrl", "note", "legend", "regions", "viewBox")),
  identical(map$period, "Agustus 2026"), identical(map$unit, "persen"),
  grepl("^https://jabar\\.bps\\.go\\.id/id/pressrelease/2026/11/05/169973/", map$sourceUrl),
  grepl("CC BY 3.0 IGO", map$geographyLabel, fixed = TRUE),
  identical(regions$id, ids), identical(regions$value, expected), !anyDuplicated(regions$name),
  identical(regions$name[regions$id %in% c("3201", "3216", "3218", "3271", "3275", "3279")],
            c("Kabupaten Bogor", "Kabupaten Bekasi", "Kabupaten Pangandaran", "Kota Bogor", "Kota Bekasi", "Kota Banjar")),
  all(grepl("^[0-9]+,[0-9]{2}%$", regions$display)),
  identical(as.numeric(sub(",", ".", sub("%$", "", regions$display), fixed = TRUE)), expected),
  identical(map$legend$label, c("< 4%", "4% \u2013 < 6%", "6% \u2013 < 7%", "7% \u2013 < 8%", "\u2265 8%")),
  identical(match(regions$color, map$legend$color),
            as.integer(cut(expected, c(0, 4, 6, 7, 8, Inf), right = FALSE))),
  all(grepl("^#[0-9A-F]{6}$", map$legend$color)), !anyDuplicated(map$legend$color),
  !anyDuplicated(regions$path), file.info(path)$size < 80000
)
view_box <- scan(text = map$viewBox, quiet = TRUE)
stopifnot(identical(view_box[1:3], c(0, 0, 800)), length(view_box) == 4L,
          view_box[4] > 600, view_box[4] < 650)
point <- "[0-9]+(?:\\.[0-9])?,[0-9]+(?:\\.[0-9])?"
stopifnot(all(grepl(paste0("^(M", point, "( ", point, "){2,}Z)+$"), regions$path, perl = TRUE)))
svg_rings <- lapply(strsplit(regions$path, "Z", fixed = TRUE), function(rings) {
  lapply(rings, function(ring) {
    xy <- matrix(scan(text = gsub("[M,]", " ", ring), quiet = TRUE), ncol = 2, byrow = TRUE)
    stopifnot(nrow(unique(xy)) >= 3L, all(xy >= 0), all(xy[, 1] < view_box[3]), all(xy[, 2] < view_box[4]))
    xy
  })
})
stopifnot(grepl("ZM", regions$path[regions$id == "3209"], fixed = TRUE)) # MultiPolygon islands

# Compare ring counts and shared-edge counts per district pair before and after SVG rounding.
# ponytail: exact shared segments only; use a GIS topology audit for gaps and overlaps when replacing geometry.
crosswalk <- read.csv("data/portal/worker-map-crosswalk.csv", colClasses = "character")
features <- jsonlite::read_json("data/portal/jabar-adm2-simplified.geojson")$features
shape_ids <- vapply(features, function(f) f$properties$shapeID, character(1))
geo_rings <- lapply(features[match(crosswalk$shapeID[match(ids, crosswalk$id)], shape_ids)], function(f) {
  g <- f$geometry
  polygons <- if (g$type == "Polygon") list(g$coordinates) else g$coordinates
  lapply(do.call(c, polygons), function(ring) matrix(unlist(head(ring, -1L)), ncol = 2, byrow = TRUE))
})
shared_borders <- function(shapes) {
  edges <- lapply(shapes, function(rings) unlist(lapply(rings, function(xy) {
    from <- paste(xy[, 1], xy[, 2], sep = ",")
    to <- c(tail(from, -1L), from[1L])
    paste(pmin(from, to), pmax(from, to), sep = ":")
  }), use.names = FALSE))
  owners <- split(rep(ids, lengths(edges)), unlist(edges, use.names = FALSE))
  shared <- owners[lengths(owners) > 1L]
  stopifnot(all(lengths(shared) == 2L), all(vapply(shared, function(pair) !anyDuplicated(pair), logical(1))))
  table(vapply(shared, paste, character(1), collapse = "/"))
}
source_borders <- shared_borders(geo_rings)
stopifnot(identical(lengths(svg_rings), lengths(geo_rings)), length(source_borders) == 53L,
          identical(shared_borders(svg_rings), source_borders))

employed_path <- "frontend/public/data/worker-map-employed.json"
employed <- jsonlite::fromJSON(employed_path)
# Independently checked against Appendix 9, column (4), not against input CSV.
counts <- c(2620918L, 1419042L, 1277106L, 1801575L, 1305762L, 1003111L, 639021L, 608780L,
            1196672L, 749551L, 578679L, 919271L, 848572L, 493598L, 1193026L, 1485854L,
            961864L, 269579L, 507501L, 170905L, 1275730L, 174003L, 1251362L, 993732L,
            291297L, 360981L, 109360L)
shared <- c("geographyLabel", "geographyUrl", "viewBox")
region_keys <- c("id", "name", "path")
stopifnot(
  identical(names(employed), names(map)), identical(names(employed$regions), names(regions)),
  identical(employed[shared], map[shared]), identical(employed$regions[region_keys], regions[region_keys]),
  identical(employed$period, "Agustus 2025"), identical(employed$unit, "orang"),
  grepl("^https://jabar\\.bps\\.go\\.id/id/publication/2026/06/23/a11d5c71c53d6ef49775b769/", employed$sourceUrl),
  grepl("Lampiran 9", employed$sourceLabel, fixed = TRUE),
  identical(employed$regions$value, counts), sum(employed$regions$value) == 24506852L,
  all(grepl("^[1-9][0-9]{0,2}(\\.[0-9]{3})+ orang$", employed$regions$display)),
  identical(as.integer(gsub(".", "", sub(" orang$", "", employed$regions$display), fixed = TRUE)), counts),
  identical(employed$legend$label, c("< 250.000", "250.000 \u2013 < 500.000", "500.000 \u2013 < 1.000.000",
                                    "1.000.000 \u2013 < 1.500.000", "\u2265 1.500.000")),
  identical(match(employed$regions$color, employed$legend$color),
            as.integer(cut(counts, c(0, 250000, 500000, 1000000, 1500000, Inf), right = FALSE))),
  all(grepl("^#[0-9A-F]{6}$", employed$legend$color)), !anyDuplicated(employed$legend$color),
  file.info(employed_path)$size < 80000
)

rebuilt <- tempfile(fileext = c("-tpt.json", "-employed.json"))
stopifnot(system2("Rscript", c("scripts/prepare_worker_map.R", shQuote(rebuilt))) == 0L)
stopifnot(identical(readLines(path), readLines(rebuilt[[1L]])),
          identical(readLines(employed_path), readLines(rebuilt[[2L]])))
unlink(rebuilt)
cat("Worker maps: 27 August 2026 TPT values, 27 August 2025 counts, 53 shared-border pairs, legends, and deterministic rebuilds OK\n")
