# Run from project root: Rscript scripts/audit_survey_candidate.R
# Audit only: never activates a dataset or changes source responses.
stopifnot(requireNamespace("readxl", quietly = TRUE),
          requireNamespace("jsonlite", quietly = TRUE),
          requireNamespace("openssl", quietly = TRUE))
root <- "data/candidates/sce_job_search"
path <- file.path(root, "sce-job-search-complete-microdata.xlsx")
stopifnot(file.exists(path))
sha256 <- function(path) {
  con <- file(path, "rb")
  on.exit(close(con))
  paste0(openssl::sha256(con))
}
expected <- "42534d3f2bdae58dd519a7b63a9bc20632d9427161bcedefdee2629d76b80763"
stopifnot(identical(sha256(path), expected))
headers <- names(readxl::read_excel(path, sheet = "Data", n_max = 0))
keep <- c("responseid", "userid", "year", "survey_weight", "l1a_lfs_rc",
          "l1_lfs_rc", "l4_cps_job_selfemp", "l5_ne_looked_for_work",
          "l6_emp_looked_for_work", "l7_days_spent_searching",
          "js7_search_hours_spent", "js14_applied_last4wks",
          "js18a_interviews_last4wks", "js18b_numinterviews_last4wks")
stopifnot(!anyDuplicated(headers), all(keep %in% headers))
d <- as.data.frame(readxl::read_excel(path, sheet = "Data",
  col_types = ifelse(headers %in% keep, "text", "skip")))
number <- function(x) {
  out <- suppressWarnings(as.numeric(x))
  stopifnot(!any(!is.na(x) & (is.na(out) | !is.finite(out))))
  out
}
years <- number(d$year)
stopifnot(!anyNA(years), !anyNA(d$responseid), !anyNA(d$userid),
          !anyDuplicated(paste(d$year, d$responseid, sep = ":")))
# ponytail: one wave for audit; cross-wave analysis needs harmonization first.
y <- d[years == 2024, , drop = FALSE]
stopifnot(nrow(y) == 1021, nrow(d) == 13439, length(headers) == 625)
w <- number(y$survey_weight)
stopifnot(!anyNA(w), all(w > 0))
metrics <- c("l7_days_spent_searching", "js7_search_hours_spent",
             "js14_applied_last4wks", "js18b_numinterviews_last4wks")
profile <- lapply(metrics, function(k) {
  x <- number(y[[k]])
  list(variable = k, present = sum(!is.na(x)), blank = sum(is.na(x)),
       minimum_observed = min(x, na.rm = TRUE), maximum_observed = max(x, na.rm = TRUE),
       negative = sum(x < 0, na.rm = TRUE),
       fractional = sum(x != floor(x), na.rm = TRUE))
})
searched <- y$l5_ne_looked_for_work == "1" | y$l6_emp_looked_for_work %in% c("1", "2")
searched[is.na(searched)] <- FALSE
# Routing diagnostics are flags, not automatic edits or exclusion rules.
js7 <- number(y$js7_search_hours_spent)
interviews <- number(y$js18b_numinterviews_last4wks)
wave_counts <- table(years)
codebook_counts <- c(`2013` = 1333L, `2014` = 1225L, `2015` = 1065L,
  `2016` = 1174L, `2017` = 1120L, `2018` = 1172L, `2019` = 1102L,
  `2020` = 965L, `2021` = 1120L, `2022` = 1039L, `2023` = 1063L, `2024` = 1021L)
comparison <- data.frame(year = as.integer(names(wave_counts)),
  workbook_rows = as.integer(wave_counts),
  codebook_rows = unname(codebook_counts[names(wave_counts)]))
comparison$difference <- comparison$workbook_rows - comparison$codebook_rows
out <- list(
  status = "candidate_only_not_activated",
  audited_at_utc = format(Sys.time(), tz = "UTC", usetz = TRUE),
  r_version = R.version.string,
  source_url = "https://www.newyorkfed.org/medialibrary/interactives/sce/sce/downloads/data/sce-job-search-complete-microdata.xlsx",
  source_sha256 = expected,
  codebook_sha256 = sha256(file.path(root, "sce-labor-market-survey-data-codebook.pdf")),
  country = "United States", release_type = "edited_public_use_respondent_microdata_not_untouched_survey_export",
  rows_all_years = nrow(d), columns_all_years = length(headers),
  repeated_responseid_across_years = sum(duplicated(d$responseid)),
  duplicate_year_responseid = sum(duplicated(paste(d$year, d$responseid))),
  repeated_userid_observed = sum(duplicated(d$userid)),
  year_counts_against_codebook = comparison,
  selected_year = 2024, selected_rows = nrow(y),
  weight_range = range(w), variable_profiles = profile,
  routing_diagnostics = list(search_yes_from_l5_l6 = sum(searched),
    js7_present_without_search_yes = sum(!is.na(js7) & !searched),
    js7_missing_with_search_yes = sum(is.na(js7) & searched),
    interview_count_present_without_yes = sum(!is.na(interviews) &
      (is.na(y$js18a_interviews_last4wks) | y$js18a_interviews_last4wks != "1"))),
  limits = c("Blank values are not automatically zero or item nonresponse.",
    "Routing labels contain inconsistencies; reconcile before cohort activation.",
    "No population estimates, missing-value imputation, or outlier deletion performed.",
    "Unweighted respondent summaries must not be labeled US population estimates.",
    "Not Indonesian data and not proof of lecturer acceptance."))
jsonlite::write_json(out, file.path(root, "audit.json"), pretty = TRUE, auto_unbox = TRUE, na = "null")
print(comparison)
print(profile)
print(out$routing_diagnostics)
cat("PASS: pinned workbook, expected structure, year-response key and positive 2024 weights. Candidate NOT activated.\n")
