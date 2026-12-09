# Run: Rscript tests/test_api.R (also works outside project cwd).
args <- commandArgs(FALSE)
script <- sub("^--file=", "", args[grepl("^--file=", args)])
root <- dirname(dirname(normalizePath(script, mustWork = TRUE)))
for (file in c("01_descriptive.R", "02_worked_steps.R", "presentation.R", "api.R")) source(file.path(root, "R", file))
bundle <- tg_load_data(root)
payload <- list(request_id = "test-1", dataset_id = "jabar-2025", indicator = "pencari_kerja", sex = "Total", scope = "Semua", statistic = "mean", denominator = "n-1")
stopifnot(identical(tg_decode(tg_json(payload)), payload), tg_format(12439.6666666667) == "12.439,67",
  tg_format(1946) == "1.946", tg_format(NA_real_) == "Tidak terdefinisi")
for (value in c(Inf, -Inf, NaN)) stopifnot(inherits(try(tg_format(value), silent = TRUE), "try-error"))
local({
  old <- options(OutDec = ",", digits = 3)
  on.exit(options(old))
  stopifnot(identical(tg_format(c(NA, 0, -0.001, 0.1, 1000, -1234.567, 123456789.123)),
    c("Tidak terdefinisi", "0", "0", "0,1", "1.000", "-1.234,57", "123.456.789,12")),
    identical(tg_format(numeric()), character()))
})
count <- 0L
for (indicator in names(tg_options$indicator)) for (sex in names(tg_options$sex)) for (scope in names(tg_options$scope)) for (statistic in names(tg_options$statistic)) for (denominator in names(tg_options$denominator)) {
  p <- utils::modifyList(payload, list(indicator = indicator, sex = sex, scope = scope, statistic = statistic, denominator = denominator))
  out <- tg_analysis(p, bundle, chart = FALSE)
  d <- bundle$wide
  if (scope != "Semua") d <- d[d$tipe_wilayah == scope, ]
  x <- d[[paste(indicator, sex, sep = "_")]]
  expected <- describe_values(x, denominator)
  stopifnot(identical(vapply(out$summary, `[[`, numeric(1), "value"), unname(expected)),
    identical(vapply(out$steps, `[[`, integer(1), "id"), 1:5),
    identical(out$steps[[5]]$value, expected[[statistic]]),
    isTRUE(all.equal(as.numeric(vapply(out$summary, `[[`, character(1), "full_precision")), unname(expected), tolerance = 1e-15)),
    isTRUE(all.equal(as.numeric(out$steps[[5]]$full_precision), expected[[statistic]], tolerance = 1e-15)),
    identical(out$context$statistic, statistic), out$context$year == 2025L,
    length(out$values) == nrow(d), length(out$steps[[2]]$table$rows) == nrow(d),
    length(out$steps[[4]]$table$rows) == nrow(d),
    identical(vapply(out$values, `[[`, numeric(1), "value"), as.numeric(x)),
    all(vapply(out$steps[[4]]$table$rows, function(row) all(vapply(row, is.character, logical(1))), logical(1))))
  result_relation <- if (expected[[statistic]] != round(expected[[statistic]], 2)) " ≈ " else " = "
  stopifnot(startsWith(out$steps[[5]]$text, paste0(out$context$statistic_label, result_relation)),
    grepl(bundle$provenance$source, out$steps[[1]]$text, fixed = TRUE),
    grepl(out$context$indicator_label, out$steps[[1]]$text, fixed = TRUE),
    !grepl("ctx\\$|context\\$|indicator:|source:|scope:|Runtime:|missing =", out$steps[[1]]$text),
    nchar(out$steps[[4]]$text) < 800L)
  if (statistic == "mean") stopifnot(grepl(paste0(result_relation, tg_format(expected[[statistic]]), "."), out$steps[[4]]$text, fixed = TRUE))
  if (statistic == "sd") {
    parts <- .sd_terms(x, denominator)
    rounded <- function(v) if (any(v != round(v, 2))) " ≈ " else " = "
    stopifnot(grepl(paste0("Jumlah kuadrat deviasi", rounded(parts$sum_squares), tg_format(parts$sum_squares)), out$steps[[4]]$text, fixed = TRUE),
      grepl(paste0("SD", rounded(parts$variance), "√", tg_format(parts$variance), rounded(c(parts$variance, parts$value)), tg_format(parts$value)), out$steps[[4]]$text, fixed = TRUE),
      all(vapply(out$steps[[4]]$table$rows,
        function(row) grepl(" ≈ ", row$term, fixed = TRUE) && !grepl(" = ", row$term, fixed = TRUE), logical(1))))
  }
  if (scope == "Semua") {
    check <- bundle$checks[bundle$checks$indikator == indicator & bundle$checks$jenis_kelamin == sex, ]
    stopifnot(out$audit$comparable, out$audit$delta == check$delta)
  } else stopifnot(!out$audit$comparable, is.null(out$audit$delta))
  wire <- jsonlite::fromJSON(tg_json(out), simplifyVector = FALSE)
  stopifnot(length(wire$steps) == 5, is.numeric(wire$summary[[1]]$value), is.character(wire$steps[[2]]$table$rows[[1]]$value))
  count <- count + 1L
}
stopifnot(count == 162L)
ref <- tg_analysis(payload, bundle, chart = FALSE)
stopifnot(ref$overview$matching == "13", ref$overview$total == "27", ref$overview$percent == "48,15%",
  identical(vapply(ref$overview$groups, `[[`, character(1), "fraction"), c("11 dari 18", "2 dari 9")),
  identical(vapply(ref$overview$groups, `[[`, character(1), "reversed"), c("11 dari 13", "2 dari 13")),
  sum(vapply(ref$values, `[[`, logical(1), "above")) == 13L,
  ref$distributions[[2]]$grouped_mean == "13.148,15",
  identical(vapply(ref$distributions[[2]]$table$rows, `[[`, character(1), "frequency"), c("14", "6", "5", "2")),
  ref$draws$rows[[4]]$replacement == "11,16%", ref$draws$rows[[4]]$no_replacement == "9,78%")
set.seed(1L)
saved_seed <- .Random.seed
edge <- tg_region_lessons(c(0, 9999, 10000), rep("Kota", 3))
stopifnot(!any(edge$included), edge$overview$matching == "0", length(edge$overview$groups) == 1L,
  edge$distributions[[2]]$table$rows[[2]]$frequency == "1", edge$draws$rows[[1]]$no_replacement == "100%",
  edge$simulations[[1]]$replacement == "0 dari 50", edge$simulations[[2]]$no_replacement == "0 dari 500",
  identical(.Random.seed, saved_seed))
chart <- tg_analysis(payload, bundle)$chart
png <- jsonlite::base64_dec(sub("^data:image/png;base64,", "", chart$src))
stopifnot(identical(png[1:8], as.raw(c(137, 80, 78, 71, 13, 10, 26, 10))), nzchar(chart$alt))

# Isolated static build fixture: never changes the frontend agent's files.
fixture <- tempfile("talentgage-test-")
dir.create(file.path(fixture, "frontend", "dist", "assets"), recursive = TRUE)
stopifnot(file.copy(file.path(root, "data"), fixture, recursive = TRUE))
writeLines("<!doctype html><title>fixture</title>", file.path(fixture, "frontend", "dist", "index.html"))
writeLines("body {}", file.path(fixture, "frontend", "dist", "assets", "test.css"))
app <- tg_app(fixture, chart = FALSE)
make_req <- function(path = "/", method = "GET", body = "", cookie = "") {
  req <- new.env(parent = emptyenv())
  values <- list(REQUEST_METHOD = method, PATH_INFO = path, REQUEST_URI = path, QUERY_STRING = "",
    HTTP_HOST = "127.0.0.1:8765", HTTP_COOKIE = cookie,
    CONTENT_LENGTH = as.character(nchar(body, type = "bytes")), CONTENT_TYPE = "application/json",
    HTTP_X_TALENTGAGE_REQUEST = "1", HTTP_ORIGIN = "http://127.0.0.1:8765", HTTP_SEC_FETCH_SITE = "same-origin")
  for (key in names(values)) req[[key]] <- values[[key]]
  req$rook.input <- list(read = function(n) head(charToRaw(body), n))
  req
}
status <- function(req, expected, early = FALSE) {
  result <- if (early) app$onHeaders(req) else app$call(req)
  stopifnot(result$status == expected, !"Access-Control-Allow-Origin" %in% names(result$headers))
  if (expected >= 400) {
    error <- jsonlite::fromJSON(result$body)
    stopifnot(nzchar(error$code), nzchar(error$message), nzchar(error$recovery), !grepl(fixture, result$body, fixed = TRUE))
  }
  invisible(result)
}
bootstrap <- status(make_req(), 200)
cookie <- strsplit(bootstrap$headers[["Set-Cookie"]], ";", fixed = TRUE)[[1]][[1]]
stopifnot(identical(bootstrap$headers[["Cache-Control"]], "no-store"),
  grepl("HttpOnly; SameSite=Strict", bootstrap$headers[["Set-Cookie"]], fixed = TRUE),
  !grepl(cookie, rawToChar(bootstrap$body), fixed = TRUE))
status(make_req("/api/meta"), 401)
status(make_req("/api/health"), 401)
status(make_req("/api/meta", cookie = cookie), 200)
status(make_req("/api/health", cookie = cookie), 200)
acc_status <- status(make_req("/account/status"), 200)
acc_json <- jsonlite::fromJSON(acc_status$body)
stopifnot(identical(acc_status$headers[["Cache-Control"]], "no-store"),
  identical(acc_json$accountsEnabled, FALSE), identical(acc_json$cvEnabled, FALSE))
status(make_req("/account/status", "POST"), 405)
asset_res <- status(make_req("/assets/test.css"), 200)
stopifnot(identical(asset_res$headers[["Cache-Control"]], "public, max-age=31536000, immutable"))
status(make_req("/missing"), 404)
status(make_req("/api/missing", cookie = cookie), 404)
status(make_req("/api/analysis", cookie = cookie), 405)
post <- function(body = tg_json(payload)) make_req("/api/analysis", "POST", body, cookie)
status(post(), 200)
for (body in c("{", "null", "[]", "1", "{}", "{\"request_id\":\"a\",\"request_id\":\"b\"}",
  sub('"request_id":"test-1"', '"request_id":["test-1"]', tg_json(payload), fixed = TRUE),
  sub('"request_id":"test-1"', '"request_id":null', tg_json(payload), fixed = TRUE),
  sub('"request_id":"test-1"', '"request_id":"a","request_id":"b"', tg_json(payload), fixed = TRUE),
  sub('"request_id":"test-1"', '"request_id":"a","request_\\u0069d":"b"', tg_json(payload), fixed = TRUE))) status(post(body), 400)
for (key in names(payload)) for (bad in list(NULL, list("x"), list(), TRUE, 1, "", "../path", "x\n", "invalid")) {
  p <- payload
  p[key] <- list(bad)
  if (key == "request_id" && identical(bad, "invalid")) next
  status(post(tg_json(p)), 400)
}
for (value in c(strrep("a", 65), "é", "a b", "a\n", "a.b", "a/b")) {
  p <- payload; p$request_id <- value; status(post(tg_json(p)), 400)
}
p <- payload; p$unknown <- "x"; status(post(tg_json(p)), 400)
for (key in names(payload)) { p <- payload; p[[key]] <- NULL; status(post(tg_json(p)), 400) }
for (origin in c("", "null", "http://evil.test", "http://localhost:8765", "http://127.0.0.1:9999")) {
  req <- post(); req$HTTP_ORIGIN <- origin; status(req, 403, early = TRUE)
}
for (host in c("evil.test", "localhost:9999", "127.0.0.1:9999", "127.0.0.1:8765,evil.test")) {
  req <- make_req(); req$HTTP_HOST <- host; status(req, 403, early = TRUE)
}
req <- make_req(); req$HTTP_HOST <- "localhost:9999"; req$HTTP_ORIGIN <- "http://localhost:9999"; status(req, 403, early = TRUE)
req <- make_req(); req$HTTP_HOST <- "localhost:8765"; req$HTTP_ORIGIN <- "http://localhost:8765"; status(req, 200)
req <- make_req(); req$HTTP_HOST <- "localhost:8765"; req$HTTP_ORIGIN <- ""; status(req, 200)
req <- post(); req$HTTP_HOST <- "localhost:8765"; req$HTTP_ORIGIN <- "http://localhost:8765"; status(req, 200)
req <- make_req(); req$HTTP_HOST <- "localhost:8765"; req$HTTP_ORIGIN <- "http://127.0.0.1:8765"; status(req, 403, early = TRUE)
req <- post(); req$HTTP_HOST <- "localhost:8765"; req$HTTP_ORIGIN <- "http://127.0.0.1:8765"; status(req, 403, early = TRUE)
req <- make_req(); req$HTTP_ORIGIN <- ""; req$HTTP_SEC_FETCH_SITE <- "none"; status(req, 200)
for (site in c("cross-site", "same-site", "unknown")) { req <- make_req(); req$HTTP_SEC_FETCH_SITE <- site; status(req, 403, early = TRUE) }
req <- post(); req$HTTP_X_TALENTGAGE_REQUEST <- ""; status(req, 403, early = TRUE)
req <- post(); req$CONTENT_TYPE <- "text/plain"; status(req, 415, early = TRUE)
req <- post(); req$CONTENT_LENGTH <- ""; status(req, 411, early = TRUE)
req <- post(); req$HTTP_TRANSFER_ENCODING <- "chunked"; status(req, 400, early = TRUE)
req <- post(); req$CONTENT_LENGTH <- "4097"; status(req, 413, early = TRUE)
req <- post(); req$CONTENT_LENGTH <- "1"; status(req, 400)
req <- post(strrep("x", 5000)); req$CONTENT_LENGTH <- "4096"; status(req, 413)
req <- post(); req$HTTP_COOKIE <- paste(cookie, cookie, sep = "; "); status(req, 401)
req <- post(); req$HTTP_COOKIE <- paste0(cookie, "x"); status(req, 401)
req <- make_req(); req$HTTP_UPGRADE <- "websocket"; status(req, 400, early = TRUE)
for (path in c("/../app.R", "/assets/../../app.R", "/%2e%2e/app.R", "/assets\\test.css", "//index.html", "/./index.html", "/?token=x")) status(make_req(path), 400)
req <- make_req(); req$QUERY_STRING <- "token=x"; status(req, 400)
stopifnot(file.symlink(file.path(root, "app.R"), file.path(fixture, "frontend", "dist", "escape.js")))
status(make_req("/escape.js"), 403)
stopifnot(is.null(app$onHeaders(post())))
req <- post(); req$rook.input$read <- function(n) stop("private internal path")
internal <- status(req, 500)
stopifnot(!grepl("private internal path", internal$body, fixed = TRUE))
# Secrets change with process/app instance; old cookies cannot authenticate a new app.
next_app <- tg_app(fixture, chart = FALSE)
stopifnot(next_app$call(post())$status == 401L)
unlink(fixture, recursive = TRUE)
cat("PASS: 162 combinations; R trace/summary parity; PNG; strict payloads; cookie/origin/host/header gates; bounded bodies; static paths.\n")
