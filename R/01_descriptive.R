# Pure base-R summaries. Empty/all-NA sum is 0 (empty-sum identity);
# other empty summaries are NA. Population SD for one valid value is 0.
.validate_values <- function(x) {
  if (!(typeof(x) %in% c("integer", "double")) || is.object(x) || !is.null(dim(x)))
    stop("x must be a plain numeric vector (integer or double); NA is allowed.", call. = FALSE)
  if (any(is.nan(x)) || any(is.infinite(x)))
    stop("x must contain finite numbers or NA; NaN and Inf are not allowed.", call. = FALSE)
  invisible(x)
}

.check_finite <- function(x, operation) {
  if (any(!is.finite(x)))
    stop(paste0("Numeric overflow in ", operation,
                "; rescale input values and state the new unit."), call. = FALSE)
  x
}

# Shared arithmetic keeps worked SD terms and summary results identical.
.sd_terms <- function(x, denominator) {
  n <- length(x)
  divisor <- if (denominator == "n-1") n - 1 else n
  center <- if (n) mean(x) else NA_real_
  deviation <- .check_finite(x - center, "SD deviations")
  squared <- .check_finite(deviation^2, "SD squared deviations")
  ss <- .check_finite(sum(squared), "SD sum of squared deviations")
  variance <- if (n && divisor > 0) .check_finite(ss / divisor, "SD variance") else NA_real_
  list(center = center, deviation = deviation, squared = squared,
       sum_squares = ss, divisor = divisor, variance = variance,
       value = sqrt(variance))
}

describe_values <- function(x, denominator = c("n-1", "n")) {
  .validate_values(x)
  denominator <- match.arg(denominator)
  valid <- x[!is.na(x)]
  n <- length(valid)
  total <- .check_finite(sum(valid), "sum")
  out <- c(n_total = length(x), n_valid = n, n_missing = sum(is.na(x)),
           sum = total, mean = NA_real_, median = NA_real_, min = NA_real_,
           max = NA_real_, range = NA_real_, q1 = NA_real_, q3 = NA_real_,
           iqr = NA_real_, sd = NA_real_)
  if (!n) return(out)
  # R quantile documentation, Types / Type 7:
  # https://stat.ethz.ch/R-manual/R-devel/library/stats/html/quantile.html
  # Hyndman RJ, Fan Y (1996), The American Statistician 50(4), 361-365.
  # doi:10.1080/00031305.1996.10473566. Type 7 is R's default, not their recommendation.
  q <- stats::quantile(valid, c(0.25, 0.75), type = 7, names = FALSE)
  out[c("mean", "median", "min", "max", "range", "q1", "q3", "iqr")] <-
    .check_finite(c(mean(valid), stats::median(valid), min(valid), max(valid),
                    max(valid) - min(valid), q, q[2] - q[1]), "descriptive summary")
  out["sd"] <- .sd_terms(valid, denominator)$value
  out
}
