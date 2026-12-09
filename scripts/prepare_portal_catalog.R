# Run from repo root: Rscript scripts/prepare_portal_catalog.R [output.json]
resolve_repo_root <- function() {
  if (file.exists("data/portal/worker-map-crosswalk.csv")) return(".")
  args <- commandArgs(trailingOnly = FALSE)
  file_arg <- args[grepl("^--file=", args)]
  if (length(file_arg)) {
    script_dir <- dirname(normalizePath(sub("^--file=", "", file_arg[[1L]]), mustWork = FALSE))
    candidate <- dirname(script_dir)
    if (file.exists(file.path(candidate, "data/portal/worker-map-crosswalk.csv"))) return(candidate)
  }
  stop("Run from repository root or via scripts/prepare_portal_catalog.R.")
}

prepare_portal_catalog <- function(output = NULL) {
  root <- resolve_repo_root()
  if (is.null(output)) output <- file.path(root, "frontend/public/data/portal-catalog.json")
  data_dir <- file.path(root, "data/portal")

  crosswalk <- read.csv(file.path(data_dir, "worker-map-crosswalk.csv"),
                        colClasses = "character", encoding = "UTF-8", na.strings = character(0))
  catalog <- read.csv(file.path(data_dir, "portal-catalog-sample.csv"),
                      colClasses = "character", encoding = "UTF-8", check.names = FALSE,
                      na.strings = character(0))

  expected_cols <- c(
    "id", "title", "company_id", "company_name", "company_city", "company_region_id",
    "company_sector", "company_description", "city", "region_id", "education",
    "experience", "salary_min", "salary_max", "description", "task"
  )
  stopifnot(
    identical(names(catalog), expected_cols),
    nrow(catalog) > 0L,
    !anyNA(catalog),
    !anyNA(crosswalk),
    !anyDuplicated(crosswalk$id),
    !anyDuplicated(crosswalk$name)
  )

  for (col in expected_cols) {
    vals <- enc2utf8(catalog[[col]])
    stopifnot(all(validUTF8(vals)), !any(grepl("\u2014", vals, fixed = TRUE)))
    catalog[[col]] <- vals
  }

  required_cols <- setdiff(expected_cols, c("salary_min", "salary_max"))
  for (col in required_cols) {
    stopifnot(all(nzchar(trimws(catalog[[col]]))), identical(catalog[[col]], trimws(catalog[[col]])))
  }

  stopifnot(
    !anyDuplicated(catalog$id),
    all(grepl("^[a-z0-9-]+$", catalog$id)),
    all(grepl("^[a-z0-9-]+$", catalog$company_id))
  )

  valid_education <- c("SMA/SMK", "D3", "D4/S1")
  valid_experience <- c(
    "Tanpa pengalaman", "Kurang dari 1 tahun", "1\u20133 tahun",
    "3\u20135 tahun", "Lebih dari 5 tahun"
  )
  stopifnot(
    all(catalog$education %in% valid_education),
    all(catalog$experience %in% valid_experience)
  )

  region_lookup <- setNames(crosswalk$name, crosswalk$id)
  stopifnot(
    all(catalog$region_id %in% names(region_lookup)),
    identical(unname(region_lookup[catalog$region_id]), catalog$city),
    all(catalog$company_region_id %in% names(region_lookup)),
    identical(unname(region_lookup[catalog$company_region_id]), catalog$company_city),
    setequal(catalog$region_id, crosswalk$id)
  )

  has_min <- nzchar(catalog$salary_min)
  has_max <- nzchar(catalog$salary_max)
  stopifnot(identical(has_min, has_max))
  sal_pattern <- "^(0|[1-9][0-9]*)$"
  if (any(has_min)) {
    stopifnot(
      all(grepl(sal_pattern, catalog$salary_min[has_min])),
      all(grepl(sal_pattern, catalog$salary_max[has_max]))
    )
    min_num <- as.numeric(catalog$salary_min[has_min])
    max_num <- as.numeric(catalog$salary_max[has_max])
    stopifnot(
      all(is.finite(min_num)), all(is.finite(max_num)),
      all(min_num <= .Machine$integer.max), all(max_num <= .Machine$integer.max),
      all(as.integer(min_num) <= as.integer(max_num))
    )
  }

  company_cols <- c("company_id", "company_name", "company_city",
                    "company_region_id", "company_sector", "company_description")
  company_rows <- unique(catalog[, company_cols, drop = FALSE])
  stopifnot(!anyDuplicated(company_rows$company_id))
  company_rows <- company_rows[order(company_rows$company_id), , drop = FALSE]

  companies <- lapply(seq_len(nrow(company_rows)), function(i) {
    list(
      id = company_rows$company_id[[i]],
      name = company_rows$company_name[[i]],
      city = company_rows$company_city[[i]],
      regionId = company_rows$company_region_id[[i]],
      sector = company_rows$company_sector[[i]],
      description = company_rows$company_description[[i]]
    )
  })

  jobs <- lapply(seq_len(nrow(catalog)), function(i) {
    salary <- if (nzchar(catalog$salary_min[[i]])) {
      c(as.integer(catalog$salary_min[[i]]), as.integer(catalog$salary_max[[i]]))
    } else {
      NULL
    }
    list(
      id = catalog$id[[i]],
      title = catalog$title[[i]],
      company = catalog$company_id[[i]],
      city = catalog$city[[i]],
      regionId = catalog$region_id[[i]],
      education = catalog$education[[i]],
      experience = catalog$experience[[i]],
      salary = salary,
      description = catalog$description[[i]],
      task = catalog$task[[i]]
    )
  })

  payload <- list(
    status = "simulasi",
    sourceNote = "Katalog simulasi lokal mencakup 27 kabupaten dan kota di Jawa Barat.",
    companies = companies,
    jobs = jobs
  )

  json_text <- enc2utf8(as.character(jsonlite::toJSON(
    payload, auto_unbox = TRUE, pretty = TRUE, null = "null"
  )))
  stopifnot(!grepl("\u2014", json_text, fixed = TRUE))

  dir.create(dirname(output), showWarnings = FALSE, recursive = TRUE)
  tmp <- tempfile(tmpdir = dirname(output))
  on.exit(unlink(tmp), add = TRUE)
  writeBin(charToRaw(paste0(json_text, "\n")), tmp)
  stopifnot(file.rename(tmp, output))
  invisible(output)
}

if (sys.nframe() == 0L) {
  args <- commandArgs(trailingOnly = TRUE)
  stopifnot(length(args) <= 1L)
  prepare_portal_catalog(if (length(args)) args[[1L]])
}
