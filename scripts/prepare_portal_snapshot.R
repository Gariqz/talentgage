# Usage: Rscript scripts/prepare_portal_snapshot.R --authorized path.csv YYYY-MM-DD
portal_columns <- c("source_id", "listing_id", "title", "company_name", "company_url",
                    "location", "listing_url", "posted_on", "expires_on", "education_min",
                    "salary_min_idr_monthly", "salary_max_idr_monthly")

portal_dates <- function(x, field) {
  parsed <- as.Date(x, "%Y-%m-%d")
  if (any(!grepl("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", x) | is.na(parsed) |
          format(parsed, "%Y-%m-%d") != x)) {
    stop(field, " must contain real YYYY-MM-DD dates.", call. = FALSE)
  }
  parsed
}

prepare_portal_snapshot <- function(path, as_of) {
  cutoff <- portal_dates(as_of, "As-of date")
  path <- normalizePath(path, mustWork = TRUE)
  if (!file_test("-f", path)) stop("Expected a local CSV file.", call. = FALSE)
  lines <- tryCatch(readLines(path, encoding = "UTF-8"), warning = function(w) {
    stop("CSV must be UTF-8, NUL-free and newline-terminated.", call. = FALSE)
  })
  if (length(lines) < 2L || any(!validUTF8(lines)) || any(grepl("[[:cntrl:]]", lines))) {
    stop("Expected a UTF-8 CSV with a header and at least one row, without control characters.", call. = FALSE)
  }
  lines[[1]] <- sub("^\ufeff", "", lines[[1]])
  # ponytail: one physical line per record; add a stricter multiline parser only if the feed needs it.
  field <- '(?:"(?:[^"]|"")*"|[^",]*)'
  row_pattern <- paste0("^", paste(rep(field, length(portal_columns)), collapse = ","), "$")
  if (any(!grepl(row_pattern, lines, perl = TRUE))) {
    stop("Each CSV line must have exactly ", length(portal_columns), " well-formed fields.", call. = FALSE)
  }
  rows <- read.csv(text = lines, header = FALSE, colClasses = "character", na.strings = NULL,
                   fill = FALSE, blank.lines.skip = FALSE, encoding = "UTF-8")
  names(rows) <- unlist(rows[1, ], use.names = FALSE)
  if (anyDuplicated(names(rows)) || !setequal(names(rows), portal_columns)) {
    stop("Expected only these columns: ", paste(portal_columns, collapse = ", "), call. = FALSE)
  }
  data <- rows[-1, portal_columns, drop = FALSE]
  data[] <- lapply(data, trimws)
  reject <- function(bad, reason) {
    if (any(bad)) stop(reason, " (CSV line ", match(TRUE, bad) + 1L, ").", call. = FALSE)
  }

  id <- "^[A-Za-z0-9][A-Za-z0-9._:-]*$"
  reject(!grepl(id, data$source_id) | !grepl(id, data$listing_id), "Invalid source_id or listing_id")
  reject(duplicated(data[c("source_id", "listing_id")]), "Duplicate source_id and listing_id pair")
  for (name in c("title", "company_name", "location", "education_min")) {
    text <- data[[name]]
    reject((name != "education_min" & !nzchar(text)) | grepl("^[=+@-]", text), paste("Invalid", name))
  }

  # Plain, public HTTPS links only: no credentials, tracking queries or fragments.
  label <- "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
  https <- paste0("^https://(?:", label,
                  "\\.)+[A-Za-z]{2,63}(?:/(?:[A-Za-z0-9._~!$&'()*+,;=:@/-]|%[0-9A-Fa-f]{2})*)?$")
  reject(!grepl(https, data$listing_url, perl = TRUE), "Invalid listing_url")
  reject(nzchar(data$company_url) & !grepl(https, data$company_url, perl = TRUE), "Invalid company_url")
  posted <- portal_dates(data$posted_on, "posted_on")
  expires <- portal_dates(data$expires_on, "expires_on")
  reject(posted > cutoff, "posted_on is after as-of date")
  reject(expires < posted, "expires_on is before posted_on")

  for (name in c("salary_min_idr_monthly", "salary_max_idr_monthly")) {
    amount <- data[[name]]
    reject(nzchar(amount) & !grepl("^[1-9][0-9]{0,14}$", amount), paste("Invalid", name))
    data[[name]] <- as.numeric(amount)
  }
  lower <- data$salary_min_idr_monthly
  upper <- data$salary_max_idr_monthly
  reject(!is.na(lower) & !is.na(upper) & lower > upper, "Monthly salary minimum exceeds maximum")
  data[expires >= cutoff, , drop = FALSE]
}

if (sys.nframe() == 0L) {
  tryCatch({
    args <- commandArgs(trailingOnly = TRUE)
    if (length(args) != 3L || args[[1]] != "--authorized") {
      stop("Usage: Rscript scripts/prepare_portal_snapshot.R --authorized path.csv YYYY-MM-DD", call. = FALSE)
    }
    if (!l10n_info()[["UTF-8"]]) stop("Run Rscript with a UTF-8 locale to preserve CSV text.", call. = FALSE)
    prepared <- prepare_portal_snapshot(args[[2]], args[[3]])
    # Salary units remain plain decimal integers; keep unknown bounds blank.
    options(scipen = 999)
    write.csv(prepared, stdout(), row.names = FALSE, na = "")
  }, error = function(e) {
    message(conditionMessage(e))
    quit(save = "no", status = 1L)
  })
}
