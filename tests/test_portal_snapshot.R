# Run from project root: Rscript tests/test_portal_snapshot.R
# Synthetic listing metadata only; no provider contacted.
local({
  input <- tempfile(fileext = ".csv")
  errors <- tempfile()
  on.exit(unlink(c(input, errors)))
  cutoff <- "2026-11-26"
  synthetic <- data.frame(
    source_id = c("fixture", "fixture", "fixture", "other"),
    listing_id = c("001", "1", "002", "001"),
    title = c('Analis, "Data"', "Teknisi", "Editor", "Perancang"),
    company_name = c("PT Contoh", "PT Contoh", "PT Lama", "PT R\u00e9ka"),
    company_url = c("https://example.test", "", "", ""),
    location = "Bandung",
    listing_url = paste0("https://example.test/jobs/", 1:4),
    posted_on = "2026-10-25",
    expires_on = c(cutoff, "2026-12-01", "2026-11-25", "2026-11-30"),
    education_min = c("D3", "", "", "S1"),
    salary_min_idr_monthly = c("4000000", "", "4000000", ""),
    salary_max_idr_monthly = c("5000000", "", "5000000", "6000000")
  )
  cli <- function(date = cutoff, flag = "--authorized") {
    suppressWarnings(system2(file.path(R.home("bin"), "Rscript"),
      c("scripts/prepare_portal_snapshot.R", flag, shQuote(input), shQuote(date)),
      stdout = TRUE, stderr = errors))
  }
  write_fixture <- function(data) write.csv(data, input, row.names = FALSE, fileEncoding = "UTF-8")
  expect_failure <- function(output, reason) {
    stopifnot(identical(attr(output, "status"), 1L), length(output) == 0L,
              any(grepl(reason, readLines(errors), fixed = TRUE)))
  }
  write_fixture(synthetic[rev(names(synthetic))])
  output <- cli()
  stopifnot(is.null(attr(output, "status")), length(readLines(errors)) == 0L,
            any(grepl("4000000,5000000$", output)))
  prepared <- read.csv(text = output, colClasses = "character", na.strings = NULL, encoding = "UTF-8")
  expected <- synthetic[c(1, 2, 4), ]
  rownames(expected) <- NULL
  stopifnot(identical(prepared, expected))
  stopifnot(identical(cli(date = "2027-01-01"), output[1]))
  expect_failure(cli(flag = "--no-authorization"), "Usage:")
  expect_failure(cli(date = "2026-02-30"), "As-of date")

  bad_field <- function(field, value, reason = field) {
    bad <- synthetic
    bad[[field]][1] <- value
    write_fixture(bad)
    expect_failure(cli(), reason)
  }
  write_fixture(rbind(synthetic, synthetic[1, ]))
  expect_failure(cli(), "Duplicate source_id and listing_id pair")
  write_fixture(synthetic[FALSE, ])
  expect_failure(cli(), "at least one row")
  write_fixture(transform(synthetic, age = "synthetic forbidden field"))
  expect_failure(cli(), "well-formed fields")
  bad <- synthetic
  names(bad)[3] <- "applicant_name"
  write_fixture(bad)
  expect_failure(cli(), "Expected only these columns")
  write_fixture(synthetic)
  lines <- readLines(input)
  writeLines(c(lines, paste0(lines[2], ",extra")), input)
  expect_failure(cli(), "well-formed fields")
  bad_field("listing_id", "")
  bad_field("title", "=1+1")
  bad_field("listing_url", "https://user@example.test/jobs/1")
  bad_field("listing_url", "https://example.test/jobs/1?token=private")
  bad_field("posted_on", "2026-11-27", "after as-of date")
  bad_field("expires_on", "2026-11-31")
  bad_field("expires_on", "2026-10-24", "before posted_on")
  bad_field("salary_min_idr_monthly", "6000000", "minimum exceeds maximum")
  for (value in c("-1", "0", "1e6", "Inf", "NA")) bad_field("salary_min_idr_monthly", value)
})
cat("Portal snapshot smoke test passed.\n")
