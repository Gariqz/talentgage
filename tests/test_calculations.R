# Run from project root: Rscript tests/test_calculations.R
source("R/01_descriptive.R")
source("R/02_worked_steps.R")

# 1. Synthetic test case: 10, 20, 30
syn <- c(10, 20, 30)
syn_desc <- describe_values(syn, denominator = "n-1")
stopifnot(
  syn_desc[["n_total"]] == 3,
  syn_desc[["n_valid"]] == 3,
  syn_desc[["n_missing"]] == 0,
  syn_desc[["sum"]] == 60,
  syn_desc[["mean"]] == 20,
  syn_desc[["median"]] == 20,
  syn_desc[["min"]] == 10,
  syn_desc[["max"]] == 30,
  syn_desc[["range"]] == 20,
  isTRUE(all.equal(syn_desc[["sd"]], 10))
)

# Population SD for 10, 20, 30: sqrt(((10-20)^2 + (20-20)^2 + (30-20)^2)/3) = sqrt(200/3)
syn_pop <- describe_values(syn, denominator = "n")
stopifnot(isTRUE(all.equal(syn_pop[["sd"]], sqrt(200 / 3))))

# 2. Edge case: empty or all NA
empty_desc <- describe_values(numeric(0))
stopifnot(empty_desc[["n_valid"]] == 0, empty_desc[["sum"]] == 0, is.na(empty_desc[["mean"]]))

na_desc <- describe_values(c(10, NA, 30))
stopifnot(na_desc[["n_total"]] == 3, na_desc[["n_valid"]] == 2, na_desc[["n_missing"]] == 1, na_desc[["sum"]] == 40, na_desc[["mean"]] == 20)

# Edge case: single value
one_desc <- describe_values(42, denominator = "n-1")
stopifnot(one_desc[["n_valid"]] == 1, is.na(one_desc[["sd"]]))
one_pop <- describe_values(42, denominator = "n")
stopifnot(one_pop[["n_valid"]] == 1, one_pop[["sd"]] == 0)

# 3. Trust boundary: rejection of non-finite
stopifnot(inherits(try(.validate_values(c(1, NaN)), silent = TRUE), "try-error"))
stopifnot(inherits(try(.validate_values(c(1, Inf)), silent = TRUE), "try-error"))

# 4. Real West Java 2025 dataset check
wide <- read.csv("data/processed/jabar_labour_2025_wide.csv", stringsAsFactors = FALSE)
stopifnot(nrow(wide) == 27)

pk_desc <- describe_values(wide$pencari_kerja_Total)
stopifnot(
  pk_desc[["n_valid"]] == 27,
  pk_desc[["sum"]] == 335871,
  isTRUE(all.equal(pk_desc[["mean"]], 335871 / 27)),
  pk_desc[["median"]] == 9598,
  pk_desc[["min"]] == 952,
  pk_desc[["max"]] == 35673
)

# 5. Worked steps output structure (5 stages)
steps_mean <- worked_steps(wide$pencari_kerja_Total, wide$wilayah_id, statistic = "mean")
stopifnot(
  length(steps_mean) == 5,
  isTRUE(all.equal(attr(steps_mean, "result"), pk_desc[["mean"]])),
  steps_mean[[1]]$title == "1. Variabel dan definisi",
  steps_mean[[2]]$title == "2. Observasi yang dipakai",
  steps_mean[[3]]$title == "3. Rumus dan konvensi",
  steps_mean[[4]]$title == "4. Substitusi dan langkah antara",
  steps_mean[[5]]$title == "5. Hasil dan interpretasi",
  nrow(steps_mean[[2]]$table) == 27,
  nrow(steps_mean[[4]]$table) == 27
)

steps_sd <- worked_steps(wide$pencari_kerja_Total, wide$wilayah_id, statistic = "sd", denominator = "n-1")
stopifnot(isTRUE(all.equal(attr(steps_sd, "result"), pk_desc[["sd"]])))

# Extended edge checks preserve integration fixtures above.
close_to <- function(actual, expected) {
  stopifnot(isTRUE(all.equal(unname(actual), unname(expected), tolerance = 1e-12)))
}
fails <- function(expr, pattern) {
  error <- tryCatch({ force(expr); NULL }, error = identity)
  stopifnot(inherits(error, "error"), grepl(pattern, conditionMessage(error), fixed = TRUE))
}
stopifnot(identical(names(syn_desc), c("n_total", "n_valid", "n_missing", "sum", "mean",
                                    "median", "min", "max", "range", "q1", "q3", "iqr", "sd")))
close_to(describe_values(c(0, 0, 1, 9, NA_real_)),
         c(5, 4, 1, 10, 2.5, 0.5, 0, 9, 9, 0, 3, 3, sqrt(19)))
close_to(describe_values(1:4)[c("q1", "q3", "iqr")], c(1.75, 3.25, 1.5))
for (x in list(numeric(), c(NA_real_, NA_real_))) {
  d <- describe_values(x)
  stopifnot(d["n_total"] == length(x), d["n_valid"] == 0, d["sum"] == 0,
            d["n_missing"] == length(x), all(is.na(d[5:13])))
}
stopifnot(describe_values(c(7, 7, NA_real_))["sd"] == 0,
          describe_values(c(7, 7))["range"] == 0, describe_values(c(7, 7))["iqr"] == 0)
close_to(describe_values(1e300)["mean"], 1e300)
close_to(describe_values(c(1e150, 2e150, 3e150))["sd"], 1e150)
close_to(describe_values(rep(1e150, 3))["sd"], 0)
x <- c(0.1, 0.2, 0.3, 1 / 7, NA_real_)
close_to(describe_values(x)["mean"], mean(x, na.rm = TRUE))
close_to(describe_values(x)["sd"], stats::sd(x, na.rm = TRUE))

fixtures <- list(numeric(), NA_real_, 0, c(7, 7), c(30, NA_real_, 10, 20),
                 c(4, 2, 2, 0), c(-3, 0, 8), c(1e150, 2e150, 3e150))
for (x in fixtures) for (denominator in c("n-1", "n")) for (statistic in c("mean", "median", "sd")) {
  labels <- if (length(x)) paste0("row-", seq_along(x)) else character()
  steps <- worked_steps(x, labels, statistic, denominator)
  stopifnot(length(steps) == 5L,
            identical(attr(steps, "result"), unname(describe_values(x, denominator)[statistic])))
  for (step in steps) {
    stopifnot(is.list(step), all(c("title", "text") %in% names(step)),
              all(names(step) %in% c("title", "text", "table")),
              is.character(step$title), length(step$title) == 1L,
              is.character(step$text), length(step$text) == 1L,
              !anyNA(c(step$title, step$text)))
    if (!is.null(step$table)) stopifnot(is.data.frame(step$table))
  }
  rows <- steps[[2]]$table
  terms <- steps[[4]]$table
  stopifnot(nrow(rows) == length(x), nrow(terms) == sum(!is.na(x)),
            identical(rows$label, labels), identical(rows$value, as.numeric(x)),
            identical(rows$included, !is.na(x)), all(nzchar(rows$reason[!rows$included])),
            setequal(terms$row, which(!is.na(x))),
            grepl("R Core Team", steps[[3]]$text, fixed = TRUE),
            grepl("https://stat.ethz.ch/R-manual/", steps[[3]]$text, fixed = TRUE),
            !grepl("Hyndman", steps[[3]]$text, fixed = TRUE),
            !grepl("NaN", steps[[5]]$text, fixed = TRUE))
  if (statistic == "mean") close_to(sum(terms$value), describe_values(x)["sum"])
  if (statistic == "median") {
    stopifnot(identical(terms$value, sort(as.numeric(x), na.last = NA)))
    if (nrow(terms)) close_to(mean(terms$value[terms$selected]), attr(steps, "result"))
  }
  if (statistic == "sd" && nrow(terms)) {
    close_to(terms$deviation, terms$value - mean(x, na.rm = TRUE))
    close_to(terms$squared_deviation, terms$deviation^2)
    divisor <- if (denominator == "n") nrow(terms) else nrow(terms) - 1
    if (divisor > 0) close_to(sqrt(sum(terms$squared_deviation) / divisor), attr(steps, "result"))
  }
}
simulation <- list(indicator = "Fixture 10/20/30", sex = "Total", scope = "Tiga observasi",
                   source = "Fixture sintetis, bukan BPS", unit = "orang", status = "SIMULASI")
s <- worked_steps(c(10, 20, 30), c("A", "B", "C"), context = simulation)
stopifnot(attr(s, "result") == 20, grepl("SIMULASI", s[[1]]$text),
          grepl("SIMULASI", s[[5]]$text), grepl("orang", s[[5]]$text),
          grepl("(10) + (20) + (30)", s[[4]]$text, fixed = TRUE),
          grepl("60 / 3 = 20", s[[4]]$text, fixed = TRUE))
missing <- worked_steps(c(3, NA_real_, 1), c("A", "B", "C"), "median")
stopifnot(identical(missing[[4]]$table$row, c(3L, 1L)),
          grepl("NA", missing[[2]]$table$reason[2], fixed = TRUE))

# Independent integer sums/sums of squares; SD anchors use exact rational variance.
anchors <- data.frame(indicator = c("pencari_kerja", "lowongan", "penempatan"),
                      total = c(335871, 186926, 198649),
                      sum_squares = c(6788246737, 2505878846, 2908141543),
                      mean = c(12439.6666666666667, 6923.18518518518519, 7357.37037037037037),
                      sd = c(10019.4492670697532, 6826.85740314304521, 7459.13811348277664))
for (i in seq_len(nrow(anchors))) {
  x <- wide[[paste0(anchors$indicator[i], "_Total")]]
  close_to(sum(x^2), anchors$sum_squares[i])
  d <- describe_values(x)
  close_to(d[c("sum", "mean", "sd")], c(anchors$total[i], anchors$mean[i], anchors$sd[i]))
  close_to(d["sd"], sqrt((27 * anchors$sum_squares[i] - anchors$total[i]^2) / (27 * 26)))
}
tidy <- read.csv("data/processed/jabar_labour_2025_tidy.csv", stringsAsFactors = FALSE)
stopifnot(nrow(tidy) == 243L, !any(wide$tipe_wilayah == "Provinsi"))
for (indicator in anchors$indicator) for (sex in c("L", "P", "Total")) {
  x <- wide[[paste(indicator, sex, sep = "_")]]
  t <- tidy[tidy$indikator == indicator & tidy$jenis_kelamin == sex, ]
  stopifnot(identical(as.numeric(x), as.numeric(t$nilai[match(wide$wilayah_id, t$wilayah_id)])))
  for (denominator in c("n-1", "n")) {
    d <- describe_values(x, denominator)
    close_to(d["sum"], sum(x))
    close_to(d["mean"], mean(x))
    close_to(d["sd"], if (denominator == "n-1") stats::sd(x) else sqrt(mean((x - mean(x))^2)))
    for (statistic in c("mean", "median", "sd")) {
      steps <- worked_steps(x, wide$wilayah_id, statistic, denominator,
                            list(indicator = indicator, sex = sex, scope = "27 wilayah; 2025",
                                 source = unique(t$dataset_id), unit = unique(t$satuan),
                                 status = unique(t$status_audit)))
      stopifnot(identical(attr(steps, "result"), unname(d[statistic])),
                nrow(steps[[4]]$table) == 27L,
                grepl(unique(t$status_audit), steps[[5]]$text, fixed = TRUE))
    }
  }
}
for (bad in list(NULL, TRUE, c(NA, NA), "10", factor("10"), list(10), 1 + 1i,
                 matrix(1:4, 2), as.Date("2025-01-01"), structure(1, class = "custom"))) {
  fails(describe_values(bad), "plain numeric vector")
  fails(worked_steps(bad, character()), "plain numeric vector")
}
for (bad in list(NaN, Inf, -Inf, c(1, NA_real_, NaN))) {
  fails(describe_values(bad), "NaN and Inf")
  fails(worked_steps(bad, rep("row", length(bad))), "NaN and Inf")
}
for (bad in list("n+1", NA_character_, c("n", "n-1"))) {
  fails(describe_values(1:3, bad), "arg")
  fails(worked_steps(1:3, letters[1:3], denominator = bad), "arg")
}
for (bad in list(character(), c("A", NA_character_), c("A", " "), 1:2, matrix(c("A", "B"))))
  fails(worked_steps(1:2, bad), "labels")
fails(worked_steps(1, "A", statistic = "cor"), "arg")
fails(worked_steps(1, "A", context = "x"), "context")
fails(worked_steps(1, "A", context = list("x")), "context")
fails(worked_steps(1, "A", context = list(unit = "x", unit = "y")), "context")
fails(worked_steps(1, "A", context = list(unit = NA_character_)), "context$unit")
fails(worked_steps(1, "A", context = list(sex = 1)), "context$sex")
for (x in list(c(.Machine$double.xmax, .Machine$double.xmax),
               c(-.Machine$double.xmax, .Machine$double.xmax), c(0, 1e200))) {
  fails(describe_values(x), "Numeric overflow")
  fails(worked_steps(x, c("A", "B"), "sd"), "Numeric overflow")
}
cat("PASS: calculation API, five-stage traces, edge cases, real dataset, validation and overflow. No bivariate analysis enabled.\n")
