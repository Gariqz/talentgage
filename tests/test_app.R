# Run from project root: Rscript tests/test_app.R
app <- source("app.R")$value
shiny::testServer(server, {
  session$setInputs(indicator = "pencari_kerja", sex = "Total", scope = "Semua", statistic = "mean", denominator = "n-1")
  stopifnot(summary()[["sum"]] == 335871, length(trace()) == 5L, step() == 1L)
  session$setInputs(next_step = 1)
  stopifnot(step() == 2L)
  session$setInputs(show_all = 1)
  stopifnot(all_steps())
  session$setInputs(scope = "Kota")
  stopifnot(nrow(selected()) == 9L, step() == 1L, !all_steps())
  session$setInputs(statistic = "sd", denominator = "n")
  stopifnot(isTRUE(all.equal(attr(trace(), "result"), unname(summary()["sd"]))))
  session$setInputs(replay = 1)
  stopifnot(step() == 1L)
})
css <- paste(readLines("www/css/talentgage.css", warn = FALSE), collapse = "\n")
stopifnot(grepl("prefers-reduced-motion", css, fixed = TRUE), !grepl("@import", css, fixed = TRUE))
cat("PASS: Shiny state, subset, worked result, reset, local CSS and reduced-motion rule.\n")
