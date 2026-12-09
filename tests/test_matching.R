# Run from repo root or anywhere: Rscript tests/test_matching.R
args <- commandArgs(FALSE)
script <- sub("^--file=", "", args[grepl("^--file=", args)])
root <- dirname(dirname(normalizePath(script, mustWork = TRUE)))

source(file.path(root, "R", "matching.R"))

# 1. Validate real_companies_jabar.json against worker-map-crosswalk.csv
json_path <- file.path(root, "data/portal/real_companies_jabar.json")
raw_bytes <- readBin(json_path, "raw", file.info(json_path)$size)
raw_text <- enc2utf8(rawToChar(raw_bytes))
stopifnot(
  validUTF8(raw_text),
  !grepl("\u2014", raw_text, fixed = TRUE),
  !grepl("simulasi|contoh fiktif", tolower(raw_text))
)

catalog <- jsonlite::fromJSON(json_path, simplifyVector = FALSE)
crosswalk <- utils::read.csv(
  file.path(root, "data/portal/worker-map-crosswalk.csv"),
  colClasses = "character", encoding = "UTF-8"
)
region_lookup <- stats::setNames(crosswalk$name, crosswalk$id)

stopifnot(
  identical(names(catalog), c("companies", "jobs")),
  length(catalog$companies) >= 30L,
  length(catalog$jobs) >= 54L
)

company_ids <- vapply(catalog$companies, `[[`, character(1), "id")
company_regions <- vapply(catalog$companies, `[[`, character(1), "regionId")
company_cities <- vapply(catalog$companies, `[[`, character(1), "city")
stopifnot(
  !anyDuplicated(company_ids),
  all(company_regions %in% names(region_lookup)),
  identical(unname(region_lookup[company_regions]), company_cities),
  all(vapply(catalog$companies, function(c) {
    all(c("id", "name", "city", "regionId", "sector", "description", "websiteUrl", "careerUrl", "logoUrl", "socials", "ats") %in% names(c)) &&
      all(c("provider", "target") %in% names(c$ats))
  }, logical(1)))
)

job_ids <- vapply(catalog$jobs, `[[`, character(1), "id")
job_companies <- vapply(catalog$jobs, `[[`, character(1), "companyId")
job_regions <- vapply(catalog$jobs, `[[`, character(1), "regionId")
job_cities <- vapply(catalog$jobs, `[[`, character(1), "city")
job_educations <- vapply(catalog$jobs, `[[`, character(1), "education")
job_work_modes <- vapply(catalog$jobs, `[[`, character(1), "workMode")
job_emp_types <- vapply(catalog$jobs, `[[`, character(1), "employmentType")
job_days <- vapply(catalog$jobs, `[[`, numeric(1), "daysAgo")
job_quotas <- vapply(catalog$jobs, `[[`, numeric(1), "quota")
job_applicants <- vapply(catalog$jobs, `[[`, numeric(1), "applicantCount")

region_counts <- table(job_regions)
stopifnot(
  !anyDuplicated(job_ids),
  all(job_companies %in% company_ids),
  all(job_regions %in% names(region_lookup)),
  identical(unname(region_lookup[job_regions]), job_cities),
  setequal(job_regions, crosswalk$id),
  length(region_counts) == 27L,
  all(region_counts >= 2L),
  all(c("SMA/SMK", "D3", "D4/S1", "S2") %in% job_educations),
  all(c("Onsite", "Hybrid", "Remote") %in% job_work_modes),
  all(c("Full-time", "Magang", "Kontrak", "Part-time") %in% job_emp_types),
  all(job_days >= 0 & job_days <= 45),
  all(job_quotas >= 1),
  all(job_applicants >= 1)
)

# 2. Validate separate BPS and Disnakertrans frames in tg_load_region_context
ctx <- tg_load_region_context(root)
stopifnot(
  identical(names(ctx), c("tpt_2026_08", "employed_2025_08", "disnaker_2025", "crosswalk")),
  nrow(ctx$tpt_2026_08) == 27L,
  nrow(ctx$employed_2025_08) == 27L,
  nrow(ctx$disnaker_2025) == 27L,
  all(ctx$tpt_2026_08$period == "Agustus 2026"),
  all(ctx$employed_2025_08$period == "Agustus 2025"),
  all(ctx$disnaker_2025$year == 2025L),
  setequal(ctx$tpt_2026_08$region_id, crosswalk$id),
  setequal(ctx$employed_2025_08$region_id, crosswalk$id),
  setequal(ctx$disnaker_2025$region_id, crosswalk$id),
  all(c("pencari_kerja_L", "pencari_kerja_P", "lowongan_L", "lowongan_P", "penempatan_L", "penempatan_P") %in% names(ctx$disnaker_2025)),
  all(ctx$disnaker_2025$pencari_kerja_L > 0),
  all(ctx$disnaker_2025$pencari_kerja_P > 0),
  all(ctx$disnaker_2025$lowongan_L > 0),
  all(ctx$disnaker_2025$lowongan_P > 0),
  all(ctx$disnaker_2025$penempatan_L > 0),
  all(ctx$disnaker_2025$penempatan_P > 0),
  tg_region_tpt(ctx, "3273") == 7.16
)

# 3. Validate tg_compute_trends output structure and finiteness
assert_trend_bucket <- function(points, expected_labels) {
  stopifnot(length(points) == length(expected_labels))
  actual_labels <- vapply(points, `[[`, character(1), "label")
  stopifnot(identical(actual_labels, expected_labels))
  for (pt in points) {
    stopifnot(
      is.numeric(pt$applicants), length(pt$applicants) == 1L, is.finite(pt$applicants), pt$applicants >= 0,
      is.numeric(pt$acceptedEstimate), length(pt$acceptedEstimate) == 1L, is.finite(pt$acceptedEstimate), pt$acceptedEstimate >= 0
    )
  }
}

tr_default <- tg_compute_trends(78, 4, region_tpt = 7.16)
assert_trend_bucket(tr_default$daily, c("H-6", "H-5", "H-4", "H-3", "H-2", "H-1", "Hari ini"))
assert_trend_bucket(tr_default$weekly, c("Minggu 1", "Minggu 2", "Minggu 3", "Minggu 4"))
assert_trend_bucket(tr_default$monthly, c("2 bulan lalu", "Bulan lalu", "Bulan ini"))

tr_events <- tg_compute_trends(50, 3, daily_events = c(3, 5, 4, 8, 6, 9, 10), region_tpt = 6.67)
assert_trend_bucket(tr_events$daily, c("H-6", "H-5", "H-4", "H-3", "H-2", "H-1", "Hari ini"))
stopifnot(identical(vapply(tr_events$daily, `[[`, numeric(1), "applicants"), c(3, 5, 4, 8, 6, 9, 10)))

tr_zero <- tg_compute_trends(0, 2)
assert_trend_bucket(tr_zero$daily, c("H-6", "H-5", "H-4", "H-3", "H-2", "H-1", "Hari ini"))
stopifnot(all(vapply(tr_zero$daily, `[[`, numeric(1), "applicants") == 0))

# 4. Validate tg_estimate_chance monotonicity, thresholds, candidate calibration, and bounds
c_high_fit <- tg_estimate_chance("3273", 4, 60, 90, major_match = FALSE, ctx = ctx)
c_low_fit  <- tg_estimate_chance("3273", 4, 60, 40, major_match = FALSE, ctx = ctx)
stopifnot(c_high_fit$acceptanceChance > c_low_fit$acceptanceChance)

c_low_comp  <- tg_estimate_chance("3273", 3, 15, 70, major_match = TRUE, ctx = ctx)
c_high_comp <- tg_estimate_chance("3273", 3, 250, 70, major_match = TRUE, ctx = ctx)
stopifnot(
  c_low_comp$acceptanceChance >= c_high_comp$acceptanceChance,
  c_low_comp$estimatedAcceptanceRate > c_high_comp$estimatedAcceptanceRate,
  identical(c_low_comp$competitionLevel, "Rendah"),
  identical(tg_estimate_chance("3273", 4, 32, 70, ctx = ctx)$competitionLevel, "Rendah"),
  identical(tg_estimate_chance("3273", 4, 60, 70, ctx = ctx)$competitionLevel, "Sedang"),
  identical(tg_estimate_chance("3273", 4, 96, 70, ctx = ctx)$competitionLevel, "Sedang"),
  identical(tg_estimate_chance("3273", 4, 97, 70, ctx = ctx)$competitionLevel, "Tinggi"),
  identical(c_high_comp$competitionLevel, "Tinggi")
)

# Gender calibration using Disnaker 2025 L/P columns + safe total fallback
c_sukabumi_l <- tg_estimate_chance("3202", 4, 48, 65, ctx = ctx, gender = "Laki-laki")
c_sukabumi_p <- tg_estimate_chance("3202", 4, 48, 65, ctx = ctx, gender = "Perempuan")
c_sukabumi_total <- tg_estimate_chance("3202", 4, 48, 65, ctx = ctx, gender = "")
stopifnot(
  c_sukabumi_p$acceptanceChance > c_sukabumi_l$acceptanceChance,
  c_sukabumi_total$acceptanceChance >= 5 && c_sukabumi_total$acceptanceChance <= 95,
  c_sukabumi_l$estimatedAcceptanceRate >= 0.5 && c_sukabumi_l$estimatedAcceptanceRate <= 65.0,
  c_sukabumi_p$estimatedAcceptanceRate >= 0.5 && c_sukabumi_p$estimatedAcceptanceRate <= 65.0
)

# Domicile region match (+4), education fit, and bounded age weighting
c_dom_match <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, domicile_region = "3273")
c_dom_name  <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, domicile_region = "Kota Bandung")
c_dom_other <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, domicile_region = "3201")
stopifnot(
  identical(c_dom_match$acceptanceChance, c_dom_name$acceptanceChance),
  abs((c_dom_match$acceptanceChance - c_dom_other$acceptanceChance) - 4.0) < 1e-6
)

c_edu_ok  <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, user_education = "S1", job_education = "D4/S1")
c_edu_low <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, user_education = "SMA/SMK", job_education = "D4/S1")
stopifnot(c_edu_ok$acceptanceChance > c_edu_low$acceptanceChance)

c_age_prime <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, age = 26L)
c_age_senior <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, age = 58L)
c_age_na <- tg_estimate_chance("3273", 4, 60, 62, ctx = ctx, age = NA_integer_)
stopifnot(
  c_age_prime$acceptanceChance > c_age_senior$acceptanceChance,
  is.finite(c_age_na$acceptanceChance)
)

for (fit in c(-10, 0, 50, 100, 120)) {
  for (app in c(0, 1, 15, 250, 5000)) {
    for (q in c(1, 5, 20)) {
      res <- tg_estimate_chance("3273", q, app, fit, major_match = TRUE, ctx = ctx, gender = "Perempuan", age = 27L, user_education = "S1", job_education = "D3", domicile_region = "3273")
      stopifnot(
        is.finite(res$estimatedAcceptanceRate),
        res$estimatedAcceptanceRate >= 0.5 && res$estimatedAcceptanceRate <= 65.0,
        abs(res$estimatedAcceptanceRate - round(res$estimatedAcceptanceRate, 1)) < 1e-9,
        is.finite(res$acceptanceChance),
        res$acceptanceChance >= 5 && res$acceptanceChance <= 95,
        res$competitionLevel %in% c("Rendah", "Sedang", "Tinggi")
      )
    }
  }
}

# 5. Validate scripts/score_jobs.R CLI stdin -> stdout round-trip (single + batch)
cli_script <- file.path(root, "scripts", "score_jobs.R")
single_in <- jsonlite::toJSON(list(
  root = root,
  job = list(id = "job-single-1", companyId = "comp-1", applicantTotal = 78L, quota = 4L, regionId = "3273", education = "D4/S1", daysAgo = 7L),
  fitScore = 84,
  majorMatch = TRUE,
  gender = "Perempuan",
  age = 25L,
  userEducation = "S1",
  domicileRegion = "3273",
  dailyEvents = c(4L, 6L, 5L, 7L, 8L, 6L, 9L)
), auto_unbox = TRUE)

single_out_lines <- system2("Rscript", shQuote(cli_script), input = single_in, stdout = TRUE)
status_single <- attr(single_out_lines, "status")
stopifnot(is.null(status_single) || status_single == 0L)
single_out <- jsonlite::fromJSON(paste(single_out_lines, collapse = "\n"), simplifyVector = FALSE)
stopifnot(
  all(c("id", "companyId", "trends", "estimatedAcceptanceRate", "acceptanceChance", "competitionLevel") %in% names(single_out)),
  identical(single_out$id, "job-single-1"),
  identical(single_out$companyId, "comp-1"),
  length(single_out$trends$daily) == 7L,
  length(single_out$trends$weekly) == 4L,
  length(single_out$trends$monthly) == 3L,
  single_out$estimatedAcceptanceRate >= 0.5 && single_out$estimatedAcceptanceRate <= 65.0,
  single_out$acceptanceChance >= 5 && single_out$acceptanceChance <= 95,
  identical(single_out$competitionLevel, "Sedang")
)

batch_in <- jsonlite::toJSON(list(
  root = root,
  gender = "Laki-laki",
  age = 27L,
  userEducation = "S1",
  domicileRegion = "3201",
  jobs = list(
    list(id = "job-a", companyId = "comp-a", job = list(applicantTotal = 15L, quota = 3L, regionId = "3201", education = "D4/S1"), fitScore = 88, majorMatch = TRUE),
    list(job = list(id = "job-b", companyId = "comp-b", applicantTotal = 250L, quota = 2L, regionId = "3216", education = "S2"), fitScore = 45, majorMatch = FALSE, gender = "Perempuan")
  )
), auto_unbox = TRUE)

batch_out_lines <- system2("Rscript", shQuote(cli_script), input = batch_in, stdout = TRUE)
status_batch <- attr(batch_out_lines, "status")
stopifnot(is.null(status_batch) || status_batch == 0L)
batch_out <- jsonlite::fromJSON(paste(batch_out_lines, collapse = "\n"), simplifyVector = FALSE)
stopifnot(
  length(batch_out$results) == 2L,
  identical(batch_out$results[[1L]]$id, "job-a"),
  identical(batch_out$results[[1L]]$companyId, "comp-a"),
  identical(batch_out$results[[2L]]$id, "job-b"),
  identical(batch_out$results[[2L]]$companyId, "comp-b"),
  identical(batch_out$results[[1L]]$competitionLevel, "Rendah"),
  identical(batch_out$results[[2L]]$competitionLevel, "Tinggi"),
  batch_out$results[[1L]]$estimatedAcceptanceRate >= 0.5 && batch_out$results[[1L]]$estimatedAcceptanceRate <= 65.0,
  batch_out$results[[2L]]$estimatedAcceptanceRate >= 0.5 && batch_out$results[[2L]]$estimatedAcceptanceRate <= 65.0,
  batch_out$results[[1L]]$acceptanceChance > batch_out$results[[2L]]$acceptanceChance
)

cat(sprintf(
  "Matching tests passed: %d companies, %d jobs, %d/27 regions, CLI single+batch round-trip OK\n",
  length(catalog$companies), length(catalog$jobs), length(region_counts)
))
