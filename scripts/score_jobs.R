# CLI entrypoint: reads JSON on stdin and writes calibrated job trends and chances to stdout.
# Single mode: { root?, job: { applicantTotal, quota, regionId }, fitScore, majorMatch, dailyEvents? }
# Batch mode:  { root?, jobs: [ { id?, job: { ... }, fitScore, majorMatch, dailyEvents? } ] }

resolve_repo_root <- function(explicit_root = NULL) {
  if (!is.null(explicit_root) && is.character(explicit_root) && length(explicit_root) == 1L && nzchar(explicit_root)) {
    if (file.exists(file.path(explicit_root, "R/matching.R"))) return(explicit_root)
  }
  if (file.exists("R/matching.R")) return(".")
  args <- commandArgs(trailingOnly = FALSE)
  file_arg <- args[grepl("^--file=", args)]
  if (length(file_arg)) {
    script_dir <- dirname(normalizePath(sub("^--file=", "", file_arg[[1L]]), mustWork = FALSE))
    candidate <- dirname(script_dir)
    if (file.exists(file.path(candidate, "R/matching.R"))) return(candidate)
  }
  stop("Unable to locate repository root containing R/matching.R.")
}

first_present <- function(lst, keys, default = NULL) {
  for (k in keys) {
    if (!is.null(lst[[k]])) return(lst[[k]])
  }
  default
}

score_single_item <- function(item, context) {
  job <- if (!is.null(item$job) && is.list(item$job)) item$job else item
  applicant_total <- first_present(job, c("applicantTotal", "applicant_total", "applicantCount"), 0)
  quota <- first_present(job, c("quota"), 1)
  region_id <- first_present(job, c("regionId", "region_id"), NULL)

  fit_score <- first_present(item, c("fitScore", "fit_score"), 50)
  major_match <- first_present(item, c("majorMatch", "major_match"), FALSE)
  daily_events <- first_present(item, c("dailyEvents", "daily_events"), numeric())

  region_tpt <- tg_region_tpt(context, region_id, default_tpt = 6.67)
  trends <- tg_compute_trends(
    applicant_total = applicant_total,
    quota = quota,
    daily_events = daily_events,
    region_tpt = region_tpt
  )
  chance <- tg_estimate_chance(
    fit_score = fit_score,
    applicant_total = applicant_total,
    quota = quota,
    region_tpt = region_tpt,
    major_match = major_match
  )

  out <- list(
    trends = trends,
    estimatedAcceptanceRate = chance$estimatedAcceptanceRate,
    acceptanceChance = chance$acceptanceChance,
    competitionLevel = chance$competitionLevel
  )
  item_id <- first_present(item, c("id"), first_present(job, c("id"), NULL))
  if (!is.null(item_id) && nzchar(as.character(item_id))) {
    out <- c(list(id = as.character(item_id)), out)
  }
  out
}

main <- function() {
  raw_lines <- readLines(file("stdin"), warn = FALSE)
  input_text <- paste(raw_lines, collapse = "\n")
  if (!nzchar(trimws(input_text))) stop("Empty stdin JSON payload.")

  payload <- jsonlite::fromJSON(input_text, simplifyVector = FALSE)
  if (!is.list(payload)) stop("Expected JSON object on stdin.")

  root <- resolve_repo_root(payload$root)
  source(file.path(root, "R/matching.R"), local = .GlobalEnv)
  context <- tg_load_region_context(root)

  result <- if (!is.null(payload$jobs) && is.list(payload$jobs)) {
    list(results = lapply(payload$jobs, function(item) score_single_item(item, context)))
  } else {
    score_single_item(payload, context)
  }

  cat(as.character(jsonlite::toJSON(result, auto_unbox = TRUE, null = "null")), "\n", sep = "")
}

if (sys.nframe() == 0L) {
  main()
}
