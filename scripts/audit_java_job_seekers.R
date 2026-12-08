# Run from project root: Rscript scripts/audit_java_job_seekers.R /path/to/source.csv
args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L || !file.exists(args[1L])) {
  stop("Usage: Rscript scripts/audit_java_job_seekers.R /path/to/source.csv", call. = FALSE)
}
source <- args[1L]
expected <- "abc9f1acbd1c8b45f3364d02d4c6eafdf8f34461d07d93d9aed3193a4d95d54d"
con <- file(source, "rb")
sha <- tryCatch(paste0(openssl::sha256(con)), finally = close(con))
if (!identical(sha, expected)) stop("SHA-256 differs from Zenodo v1 snapshot", call. = FALSE)

# Check original header separately because read.table trims it. Never output respondent rows.
d <- read.table(source, header = TRUE, sep = ";", quote = "", comment.char = "",
                colClasses = "character", check.names = FALSE, na.strings = NULL)
raw_headers <- strsplit(readLines(source, n = 1L), ";", fixed = TRUE)[[1L]]
headers <- trimws(raw_headers)
codes <- as.character(1:5)
stopifnot(identical(dim(d), c(351L, 69L)), identical(names(d), headers),
          sum(raw_headers != headers) == 33L, !anyDuplicated(headers),
          all(vapply(d, function(x) all(x %in% codes), logical(1))))

# ponytail: audit codes only; add scoring once item wording and anchors are verified.
item <- "ITA-ISI1."
frequency <- table(factor(d[[item]], levels = codes))
stopifnot(sum(frequency) == nrow(d))
cat("Zenodo v1 (10.5281/zenodo.23724795): SHA-256 and schema match. Candidate not activated.\n")
cat(sprintf("%d rows, %d items, %d headers with trailing whitespace.\n",
            nrow(d), ncol(d), sum(raw_headers != headers)))
cat("Code frequencies for", item, "(item wording unverified):\n")
print(frequency)
