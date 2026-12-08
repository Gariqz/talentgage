#!/usr/bin/env Rscript
args <- commandArgs(trailingOnly = FALSE)
script <- sub("^--file=", "", args[grepl("^--file=", args)])
if (length(script) != 1L) stop("Jalankan melalui Rscript scripts/serve.R.", call. = FALSE)
root <- dirname(dirname(normalizePath(script, mustWork = TRUE)))
for (package in c("httpuv", "jsonlite", "openssl")) {
  if (!requireNamespace(package, quietly = TRUE)) stop(paste("Paket R diperlukan:", package), call. = FALSE)
}
for (file in c("01_descriptive.R", "02_worked_steps.R", "presentation.R", "api.R")) source(file.path(root, "R", file))
port <- Sys.getenv("TALENTGAGE_PORT", "8765")
if (!grepl("^[0-9]{4,5}$", port) || as.numeric(port) < 1024 || as.numeric(port) > 65535)
  stop("TALENTGAGE_PORT harus berupa bilangan bulat 1024–65535.", call. = FALSE)
port <- as.integer(port)
if (!file.exists(file.path(root, "frontend", "dist", "index.html")))
  stop("Build frontend belum tersedia. Jalankan npm --prefix frontend run build.", call. = FALSE)
source(file.path(root, "R", "account.R"))
cv_file <- file.path(root, "R", "account_cv.R")
if (file.exists(cv_file)) source(cv_file)
account_dir <- Sys.getenv("TALENTGAGE_DEV_ACCOUNTS")
cv <- if (exists("tg_account_cv", mode = "function")) tg_account_cv else NULL
app <- tg_app(root, port, account = tg_account(account_dir, port, cv))
if (nzchar(account_dir)) cat("Akun lokal: gunakan alamat .test dan kotak masuk email-lokal.txt di direktori privat.\n")
cat(sprintf("TalentGage: http://127.0.0.1:%d/\nTekan Ctrl+C untuk berhenti.\n", port))
httpuv::runServer("127.0.0.1", port, app)
