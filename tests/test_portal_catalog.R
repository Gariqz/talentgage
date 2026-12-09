# Validate published portal catalog without sourcing generator. Run from repo root.
path <- "frontend/public/data/portal-catalog.json"
raw_bytes <- readBin(path, "raw", file.info(path)$size)
raw_text <- enc2utf8(rawToChar(raw_bytes))
stopifnot(validUTF8(raw_text), !grepl("\u2014", raw_text, fixed = TRUE))

csv_bytes <- readBin("data/portal/portal-catalog-sample.csv", "raw",
                     file.info("data/portal/portal-catalog-sample.csv")$size)
csv_text <- enc2utf8(rawToChar(csv_bytes))
stopifnot(validUTF8(csv_text), !grepl("\u2014", csv_text, fixed = TRUE))

catalog <- jsonlite::fromJSON(path, simplifyVector = FALSE)
crosswalk <- read.csv("data/portal/worker-map-crosswalk.csv",
                      colClasses = "character", encoding = "UTF-8")
region_lookup <- setNames(crosswalk$name, crosswalk$id)

stopifnot(
  identical(names(catalog), c("status", "sourceNote", "companies", "jobs")),
  identical(catalog$status, "simulasi"),
  identical(catalog$sourceNote, "Katalog simulasi lokal mencakup 27 kabupaten dan kota di Jawa Barat."),
  length(catalog$companies) == 10L,
  length(catalog$jobs) >= 29L
)

company_ids <- vapply(catalog$companies, `[[`, character(1), "id")
company_cities <- vapply(catalog$companies, `[[`, character(1), "city")
company_regions <- vapply(catalog$companies, `[[`, character(1), "regionId")
stopifnot(
  !anyDuplicated(company_ids),
  all(c("arunika", "petak", "selaras", "temu") %in% company_ids),
  all(vapply(catalog$companies, function(c) {
    identical(names(c), c("id", "name", "city", "regionId", "sector", "description")) &&
      all(vapply(c, function(v) is.character(v) && length(v) == 1L && nzchar(v), logical(1)))
  }, logical(1))),
  all(company_regions %in% names(region_lookup)),
  identical(unname(region_lookup[company_regions]), company_cities)
)

valid_education <- c("SMA/SMK", "D3", "D4/S1")
valid_experience <- c(
  "Tanpa pengalaman", "Kurang dari 1 tahun", "1\u20133 tahun",
  "3\u20135 tahun", "Lebih dari 5 tahun"
)

job_ids <- vapply(catalog$jobs, `[[`, character(1), "id")
job_companies <- vapply(catalog$jobs, `[[`, character(1), "company")
job_cities <- vapply(catalog$jobs, `[[`, character(1), "city")
job_regions <- vapply(catalog$jobs, `[[`, character(1), "regionId")
job_educations <- vapply(catalog$jobs, `[[`, character(1), "education")
job_experiences <- vapply(catalog$jobs, `[[`, character(1), "experience")

stopifnot(
  !anyDuplicated(job_ids),
  all(vapply(catalog$jobs, function(j) {
    identical(names(j), c("id", "title", "company", "city", "regionId",
                          "education", "experience", "salary", "description", "task"))
  }, logical(1))),
  all(job_companies %in% company_ids),
  all(job_regions %in% names(region_lookup)),
  identical(unname(region_lookup[job_regions]), job_cities),
  setequal(job_regions, crosswalk$id),
  all(job_educations %in% valid_education),
  all(job_experiences %in% valid_experience)
)

for (j in catalog$jobs) {
  sal <- j$salary
  if (!is.null(sal)) {
    stopifnot(
      is.list(sal), length(sal) == 2L,
      all(vapply(sal, function(v) is.numeric(v) && length(v) == 1L && v %% 1 == 0 && v >= 0, logical(1))),
      sal[[1L]] <= sal[[2L]]
    )
  }
}

jobs_by_id <- setNames(catalog$jobs, job_ids)
expected_salaries <- list(
  "contoh-admin-gudang" = c(5000000L, 6500000L),
  "contoh-desainer-grafis" = c(4500000L, 6000000L),
  "contoh-layanan-pelanggan" = NULL,
  "contoh-operator-produksi" = c(4800000L, 5800000L),
  "contoh-analis-persediaan" = c(6000000L, 8000000L),
  "contoh-staf-katalog" = NULL
)
stopifnot(all(names(expected_salaries) %in% job_ids))
for (id in names(expected_salaries)) {
  actual <- jobs_by_id[[id]]$salary
  expected <- expected_salaries[[id]]
  if (is.null(expected)) {
    stopifnot(is.null(actual))
  } else {
    stopifnot(identical(as.integer(unlist(actual, use.names = FALSE)), expected))
  }
}

# Also verify default jsonlite vector simplification keeps salary as 2-element integer vector or NULL.
catalog_df <- jsonlite::fromJSON(path)
for (id in names(expected_salaries)) {
  idx <- match(id, catalog_df$jobs$id)
  stopifnot(identical(catalog_df$jobs$salary[[idx]], expected_salaries[[id]]))
}

rebuilt <- tempfile(fileext = ".json")
on.exit(unlink(rebuilt), add = TRUE)
stopifnot(system2("Rscript", c("scripts/prepare_portal_catalog.R", shQuote(rebuilt))) == 0L)
rebuilt_bytes <- readBin(rebuilt, "raw", file.info(rebuilt)$size)
stopifnot(identical(raw_bytes, rebuilt_bytes))

cat(sprintf(
  "Portal catalog: %d companies, %d jobs, %d/%d regions covered, deterministic rebuild OK\n",
  length(catalog$companies), length(catalog$jobs),
  length(unique(job_regions)), nrow(crosswalk)
))
