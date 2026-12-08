# Usage: Rscript scripts/evaluate_ux.R path.csv
# participant_id must be pseudonymous: use study codes, never names or emails.
# One row per participant/task. Output contains task aggregates, not participant IDs.
# ponytail: repeated trials unsupported; add trial_id and trial-aware summaries
# when the study design includes repeated attempts.
summarize_ux <- function(data) {
  required <- c("participant_id", "task_id", "status", "seconds", "interpretation_errors")
  if (!is.data.frame(data) || nrow(data) == 0L ||
      length(names(data)) != length(required) || anyDuplicated(names(data)) ||
      !setequal(names(data), required)) {
    stop("Expected a nonempty data frame with exactly: ", paste(required, collapse = ", "), call. = FALSE)
  }
  if (any(!vapply(data, function(x) is.atomic(x) && is.null(dim(x)), logical(1)))) {
    stop("Columns must contain scalar values, not lists, matrices or nested tables.", call. = FALSE)
  }
  for (name in c("participant_id", "task_id")) {
    x <- data[[name]]
    if (!(is.character(x) || is.factor(x) || is.numeric(x)) || anyNA(x) ||
        (is.numeric(x) && any(!is.finite(x))) || any(!nzchar(trimws(as.character(x))))) {
      stop(name, " must contain nonmissing, nonblank IDs.", call. = FALSE)
    }
    data[[name]] <- as.character(x)
  }
  if (!(is.character(data$status) || is.factor(data$status)) ||
      anyNA(data$status) || any(!data$status %in% c("unassisted", "assisted", "failed"))) {
    stop("status must be unassisted, assisted or failed.", call. = FALSE)
  }
  for (name in c("seconds", "interpretation_errors")) {
    x <- data[[name]]
    if (!is.numeric(x) || any(!is.finite(x)) || any(x < 0)) {
      stop(name, " must contain finite nonnegative numbers.", call. = FALSE)
    }
  }
  if (any(data$interpretation_errors != floor(data$interpretation_errors))) {
    stop("interpretation_errors must contain integers.", call. = FALSE)
  }
  if (anyDuplicated(data[c("participant_id", "task_id")])) {
    stop("Duplicate participant-task pair; only one row per pair is allowed.", call. = FALSE)
  }

  # Successful times include assisted and unassisted tasks; failures stay separate.
  # IQR uses R's default type-7 quantiles. Empty groups produce NA, never zero.
  result <- lapply(unique(data$task_id), function(task) {
    rows <- data[data$task_id == task, , drop = FALSE]
    successful <- rows$seconds[rows$status != "failed"]
    failed <- rows$seconds[rows$status == "failed"]
    data.frame(
      task_id = task,
      participants = nrow(rows),
      unassisted = sum(rows$status == "unassisted"),
      assisted = sum(rows$status == "assisted"),
      failed = length(failed),
      unassisted_rate = mean(rows$status == "unassisted"),
      successful_median_seconds = if (length(successful)) median(successful) else NA_real_,
      successful_iqr_seconds = if (length(successful)) IQR(successful) else NA_real_,
      failed_median_seconds = if (length(failed)) median(failed) else NA_real_,
      failed_iqr_seconds = if (length(failed)) IQR(failed) else NA_real_,
      interpretation_errors = sum(rows$interpretation_errors),
      stringsAsFactors = FALSE
    )
  })
  do.call(rbind, result)
}

if (sys.nframe() == 0L) {
  tryCatch({
    args <- commandArgs(trailingOnly = TRUE)
    if (length(args) != 1L) stop("Usage: Rscript scripts/evaluate_ux.R path.csv", call. = FALSE)
    data <- read.csv(args[[1]], stringsAsFactors = FALSE, check.names = FALSE,
                     row.names = NULL, fill = FALSE, blank.lines.skip = FALSE,
                     colClasses = c(participant_id = "character", task_id = "character", status = "character"))
    write.csv(summarize_ux(data), stdout(), row.names = FALSE, na = "NA")
  }, error = function(e) {
    message(conditionMessage(e))
    quit(save = "no", status = 1L)
  })
}
