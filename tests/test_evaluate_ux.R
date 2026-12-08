# Run from project root: Rscript tests/test_evaluate_ux.R
# All rows below are synthetic test inputs, NOT real participant observations.
stopifnot(length(capture.output(source("scripts/evaluate_ux.R"))) == 0L)

synthetic <- data.frame(
  participant_id = c("synthetic-01", "synthetic-02", "synthetic-03", "synthetic-04", "synthetic-01"),
  task_id = c("task-A", "task-A", "task-A", "task-A", "task-B"),
  status = c("unassisted", "assisted", "unassisted", "failed", "failed"),
  seconds = c(10, 20, 30, 100, 40),
  interpretation_errors = c(0, 1, 2, 3, 4),
  stringsAsFactors = FALSE
)
summary <- summarize_ux(synthetic)
stopifnot(
  identical(summary$task_id, c("task-A", "task-B")),
  identical(summary$participants, c(4L, 1L)),
  all(summary$unassisted == c(2, 0)),
  all(summary$assisted == c(1, 0)),
  all(summary$failed == c(1, 1)),
  all(summary$unassisted_rate == c(0.5, 0)),
  summary$successful_median_seconds[1] == 20,
  summary$successful_iqr_seconds[1] == 10,
  is.na(summary$successful_median_seconds[2]),
  is.na(summary$successful_iqr_seconds[2]),
  all(summary$failed_median_seconds == c(100, 40)),
  all(summary$failed_iqr_seconds == 0),
  all(summary$interpretation_errors == c(6, 4)),
  !"participant_id" %in% names(summary),
  !any(synthetic$participant_id %in% unlist(summary))
)
one <- summarize_ux(synthetic[1, ])
stopifnot(one$successful_median_seconds == 10, one$successful_iqr_seconds == 0,
          is.na(one$failed_median_seconds), is.na(one$failed_iqr_seconds))
zero <- synthetic[1, ]
zero$seconds <- zero$interpretation_errors <- 0
stopifnot(summarize_ux(zero)$successful_median_seconds == 0)
stopifnot(identical(summarize_ux(synthetic[rev(names(synthetic))]), summary))

reject <- function(data) stopifnot(inherits(try(summarize_ux(data), silent = TRUE), "try-error"))
reject(NULL)
reject(as.matrix(synthetic))
reject(synthetic[FALSE, ])
reject(synthetic[-1])
reject(cbind(synthetic, extra = 1))
bad <- synthetic
names(bad)[5] <- "seconds"
reject(bad)
reject(rbind(synthetic, synthetic[1, ]))
for (name in names(synthetic)) {
  bad <- synthetic
  bad[[name]][1] <- NA
  reject(bad)
  bad <- synthetic
  bad[[name]] <- as.list(bad[[name]])
  reject(bad)
  bad[[name]] <- matrix(seq_len(nrow(bad)), ncol = 1)
  reject(bad)
}
for (name in c("participant_id", "task_id")) {
  for (value in c("", " \t\n")) {
    bad <- synthetic
    bad[[name]][1] <- value
    reject(bad)
  }
}
for (name in c("seconds", "interpretation_errors")) {
  for (value in c(-1, NaN, Inf, -Inf)) {
    bad <- synthetic
    bad[[name]][1] <- value
    reject(bad)
  }
  bad <- synthetic
  bad[[name]] <- as.character(bad[[name]])
  reject(bad)
}
bad <- synthetic
bad$interpretation_errors[1] <- 0.5
reject(bad)
for (value in c("", "success", "Unassisted", " assisted")) {
  bad <- synthetic
  bad$status[1] <- value
  reject(bad)
}

# CLI checks use disposable synthetic CSVs; no study results are written.
local({
  input <- tempfile(fileext = ".csv")
  errors <- tempfile()
  on.exit(unlink(c(input, errors)))
  cli <- function(args = shQuote(input)) {
    suppressWarnings(system2(file.path(R.home("bin"), "Rscript"),
      c("scripts/evaluate_ux.R", args), stdout = TRUE, stderr = errors))
  }
  write.csv(synthetic, input, row.names = FALSE)
  output <- cli()
  stopifnot(is.null(attr(output, "status")), length(readLines(errors)) == 0L,
            isTRUE(all.equal(read.csv(text = paste(output, collapse = "\n")), summary)))
  # Preserve distinct pseudonymous codes, including leading zeros.
  codes <- synthetic[1:2, ]
  codes$participant_id <- c("01", "1")
  codes$task_id <- "001"
  write.csv(codes, input, row.names = FALSE)
  output <- cli()
  stopifnot(is.null(attr(output, "status")), any(grepl('"001"', output, fixed = TRUE)))
  stopifnot(attr(cli(character()), "status") == 1L)
  stopifnot(attr(cli(shQuote(paste0(input, "-missing"))), "status") == 1L)
  header <- paste(names(synthetic), collapse = ",")
  for (lines in list(character(), header,
                     c(header, "synthetic-01,task-A,failed,3"),
                     c(header, "synthetic-01,task-A,failed,3,0,extra"),
                     c(header, "synthetic-01,task-A,failed,NaN,0"),
                     c(header, "synthetic-01,task-A,failed,,0"))) {
    writeLines(lines, input)
    output <- cli()
    stopifnot(attr(output, "status") == 1L, length(output) == 0L)
  }
})
cat("UX evaluation tests passed (synthetic inputs only).\n")
