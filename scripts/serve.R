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
if (identical(Sys.getenv("TALENTGAGE_DISABLE_ACCOUNTS"), "1")) {
  account_dir <- ""
} else {
  account_dir <- Sys.getenv("TALENTGAGE_DEV_ACCOUNTS")
  if (!nzchar(account_dir)) {
    account_dir <- file.path(tools::R_user_dir("talentgage", "data"), "accounts")
  }
  if (!dir.exists(account_dir)) {
    parent_dir <- dirname(account_dir)
    if (!dir.exists(parent_dir)) dir.create(parent_dir, mode = "0700", recursive = TRUE, showWarnings = FALSE)
    dir.create(account_dir, mode = "0700", showWarnings = FALSE)
    Sys.chmod(account_dir, "0700")
  }
}
cv <- if (exists("tg_account_cv", mode = "function")) tg_account_cv else NULL
app <- tg_app(root, port, account = tg_account(account_dir, port, cv, notify = TRUE))
if (nzchar(account_dir)) {
  cat(sprintf("Akun lokal aktif di: %s\nGunakan alamat .test; kode verifikasi juga dicetak di terminal dan %s.\n",
    account_dir, file.path(account_dir, "email-lokal.txt")))
}
cat(sprintf("TalentGage berjalan di:\n  http://127.0.0.1:%d/\n  http://localhost:%d/\nTekan Ctrl+C untuk berhenti.\n", port, port))
httpuv::runServer("127.0.0.1", port, app)
