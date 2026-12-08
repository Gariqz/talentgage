# Offline only: every provider response is fake, except explicit disabled checks.
source("R/account_cv.R")
wire <- function(x) as.character(jsonlite::toJSON(x, auto_unbox = TRUE, null = "null"))
body <- list(text = "Contoh: SQL\nMagang inventaris 6 bulan\nLulus D3 Logistik")
fields <- list(skills = I(c(" SQL ", "sql", "")), experience = "Kurang dari 1 tahun", education = "D3")
reply <- function(content = wire(fields), finish = "stop", ...) {
  wire(list(choices = list(list(finish_reason = finish,
    message = list(role = "assistant", content = content, ...)))))
}
fake <- function(output) function(text) {
  stopifnot(identical(text, body$text))
  output
}
expect_error <- function(expr, status, code) {
  failure <- tryCatch(force(expr), error = identity)
  stopifnot(inherits(failure, "tg_account_cv_error"), inherits(failure, "tg_api_error"),
    identical(failure$status, status), identical(failure$code, code),
    is.null(failure$call), !grepl("FAKE_PRIVATE_DETAIL", failure$message, fixed = TRUE))
}

result <- tg_account_cv(body, fake(reply()))
stopifnot(identical(result, list(skills = "SQL", experience = "Kurang dari 1 tahun", education = "D3")))
result <- tg_account_cv(body, fake(reply('{"skills":[],"experience":"","education":"D3"}')))
stopifnot(identical(result, list(skills = character(), experience = "", education = "D3")))

never <- function(...) stop("FAKE_PRIVATE_DETAIL: provider must not be called")
for (invalid in list(NULL, list(text = NULL), list(text = list("SQL")), list(text = ""), list(text = "\t\u00a0"),
                     list(text = "a\001"), list(text = strrep("é", 1601L)),
                     list(text = "SQL", file = "extra"), setNames(list("SQL", "D3"), c("text", "text")))) {
  expect_error(tg_account_cv(invalid, never), 400L, "CV_INVALID_TEXT")
}
boundary <- list(text = strrep("é", 1600L))
stopifnot(identical(tg_account_cv(boundary, function(text) {
  stopifnot(identical(text, boundary$text))
  reply()
})$skills, "SQL"))

for (bad in list(reply('{"skills":{},"experience":"","education":"D3"}'),
                 reply('{"skills":"SQL","experience":"","education":""}'),
                 reply('{"skills":[23],"experience":"","education":""}'),
                 reply('{"skills":[],"experience":"","education":null}'),
                 reply('{"skills":["SQL"],"experience":"Magang","education":""}'),
                 reply('{"skills":["SQL"],"experience":"","education":"D3 Logistik"}'),
                 reply('{"skills":[],"experience":"","education":"D3","education":"D4"}'),
                 reply('{"skills":[],"experience":"","admission_rate":99}'),
                 reply(wire(list(skills = I(rep("a", 21L)), experience = "", education = ""))),
                 reply(wire(list(skills = I("SQL"), experience = strrep("é", 65L), education = ""))),
                 reply('{"skills":["SQL"],"experience":"A\\nB","education":""}'),
                 reply('{"skills":["<b>SQL</b>"],"experience":"","education":""}'),
                 reply("https://example.invalid/FAKE_PRIVATE_DETAIL"), reply(finish = "length"),
                 reply(tool_calls = list(list(id = "FAKE_PRIVATE_DETAIL"))),
                 '{"choices0":[{"message":{}}]}', '{"choices":{"0":{}}}',
                 "not JSON: FAKE_PRIVATE_DETAIL", strrep("x", 32769L))) {
  expect_error(tg_account_cv(body, fake(bad)), 502L, "CV_UPSTREAM")
}
expect_error(tg_account_cv(body, never), 502L, "CV_UPSTREAM")
expect_error(tg_account_cv(body, function(...) warning("FAKE_PRIVATE_DETAIL")), 502L, "CV_UPSTREAM")
for (denied in list(reply(content = NULL, refusal = "FAKE_PRIVATE_DETAIL"),
                    reply(content = NULL, finish = "content_filter"),
                    reply('{"skills":[" "],"experience":"","education":""}'))) {
  expect_error(tg_account_cv(body, fake(denied)), 422L, "CV_NO_FIELDS")
}

# Either missing setting must disable the real provider before any outbound call.
Sys.setenv(OPENAI_API_KEY = "", TALENTGAGE_CV_MODEL = "gpt-4o-mini")
expect_error(tg_account_cv(body), 503L, "CV_DISABLED")
Sys.setenv(OPENAI_API_KEY = "fake-key", TALENTGAGE_CV_MODEL = "")
expect_error(tg_account_cv(body), 503L, "CV_DISABLED")
cat("CV offline checks passed\n")
