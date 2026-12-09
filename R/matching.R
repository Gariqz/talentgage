# TalentGage statistical matching, competition calibration, and trend engine.
# Keeps BPS periods strictly separate (August 2026 TPT vs August 2025 Employed).

.tg_as_scalar_num <- function(x, default = NA_real_) {
  if (is.null(x) || length(x) == 0L) return(default)
  val <- suppressWarnings(as.numeric(x[[1L]]))
  if (is.na(val) || !is.finite(val)) return(default)
  val
}

.tg_as_bool <- function(x, default = FALSE) {
  if (is.null(x) || length(x) == 0L) return(default)
  if (is.logical(x)) return(isTRUE(x[[1L]]))
  if (is.numeric(x)) return(is.finite(x[[1L]]) && x[[1L]] != 0)
  if (is.character(x)) return(tolower(trimws(x[[1L]])) %in% c("true", "1", "yes", "ya"))
  default
}

tg_load_region_context <- function(root = ".") {
  tpt_path <- file.path(root, "frontend/public/data/worker-map.json")
  emp_path <- file.path(root, "frontend/public/data/worker-map-employed.json")
  cw_path <- file.path(root, "data/portal/worker-map-crosswalk.csv")
  lab_path <- file.path(root, "data/processed/jabar_labour_2025_wide.csv")

  stopifnot(
    file.exists(tpt_path),
    file.exists(emp_path),
    file.exists(cw_path),
    file.exists(lab_path)
  )

  crosswalk <- utils::read.csv(cw_path, colClasses = "character", encoding = "UTF-8")
  stopifnot(
    all(c("id", "name") %in% names(crosswalk)),
    !anyDuplicated(crosswalk$id),
    !anyDuplicated(crosswalk$name)
  )

  tpt_json <- jsonlite::fromJSON(tpt_path, simplifyVector = TRUE)
  tpt_2026_08 <- data.frame(
    region_id = as.character(tpt_json$regions$id),
    region_name = as.character(tpt_json$regions$name),
    tpt_pct = as.numeric(tpt_json$regions$value),
    period = rep(as.character(tpt_json$period), nrow(tpt_json$regions)),
    stringsAsFactors = FALSE
  )

  emp_json <- jsonlite::fromJSON(emp_path, simplifyVector = TRUE)
  employed_2025_08 <- data.frame(
    region_id = as.character(emp_json$regions$id),
    region_name = as.character(emp_json$regions$name),
    employed_count = as.numeric(emp_json$regions$value),
    period = rep(as.character(emp_json$period), nrow(emp_json$regions)),
    stringsAsFactors = FALSE
  )

  labour_raw <- utils::read.csv(lab_path, stringsAsFactors = FALSE, encoding = "UTF-8")
  id_by_name <- stats::setNames(crosswalk$id, crosswalk$name)
  matched_ids <- unname(id_by_name[as.character(labour_raw$wilayah_id)])
  stopifnot(!anyNA(matched_ids))

  pencari <- as.numeric(labour_raw$pencari_kerja_Total)
  lowongan <- as.numeric(labour_raw$lowongan_Total)
  penempatan <- as.numeric(labour_raw$penempatan_Total)

  disnaker_2025 <- data.frame(
    region_id = matched_ids,
    region_name = as.character(labour_raw$wilayah_id),
    pencari_kerja_total = pencari,
    lowongan_total = lowongan,
    penempatan_total = penempatan,
    seeker_to_vacancy_ratio = round(pencari / pmax(lowongan, 1), 4),
    year = as.integer(labour_raw$tahun),
    stringsAsFactors = FALSE
  )

  list(
    tpt_2026_08 = tpt_2026_08,
    employed_2025_08 = employed_2025_08,
    disnaker_2025 = disnaker_2025,
    crosswalk = crosswalk
  )
}

tg_region_tpt <- function(context, region_id, default_tpt = 6.67) {
  if (is.null(context) || is.null(context$tpt_2026_08) || is.null(region_id) || !nzchar(as.character(region_id))) {
    return(default_tpt)
  }
  df <- context$tpt_2026_08
  idx <- match(as.character(region_id), df$region_id)
  if (is.na(idx)) return(default_tpt)
  val <- as.numeric(df$tpt_pct[[idx]])
  if (is.na(val) || !is.finite(val)) return(default_tpt)
  val
}

.tg_trend_points <- function(labels, applicants_vec, accept_share, quota) {
  stopifnot(length(labels) == length(applicants_vec))
  lapply(seq_along(labels), function(i) {
    app <- max(0, as.numeric(applicants_vec[[i]]))
    acc <- min(as.numeric(quota), max(0, round(app * accept_share, 2)))
    list(
      label = labels[[i]],
      applicants = round(app, 0),
      acceptedEstimate = acc
    )
  })
}

tg_compute_trends <- function(applicant_total, quota, daily_events = numeric(), region_tpt = 6.67) {
  app_total <- max(0, .tg_as_scalar_num(applicant_total, 0))
  q <- max(1, .tg_as_scalar_num(quota, 1))
  tpt <- max(0, min(100, .tg_as_scalar_num(region_tpt, 6.67)))

  raw_rate <- min(0.65, max(0.005, q / max(app_total, q, 1)))
  tpt_factor <- min(1.15, max(0.75, 1 - (tpt - 6.67) * 0.02))
  accept_share <- min(0.65, max(0.005, raw_rate * tpt_factor))

  events <- suppressWarnings(as.numeric(unlist(daily_events, use.names = FALSE)))
  events <- events[is.finite(events) & events >= 0]

  daily_labels <- c("H-6", "H-5", "H-4", "H-3", "H-2", "H-1", "Hari ini")
  if (length(events) > 0L) {
    if (length(events) >= 7L) {
      daily_vals <- utils::tail(events, 7L)
    } else {
      pad_n <- 7L - length(events)
      pad_base <- if (app_total > 0) round(max(0, (app_total * 0.25) / 7)) else 0
      daily_vals <- c(rep(pad_base, pad_n), events)
    }
    daily_vals <- round(pmax(0, daily_vals))
    effective_total <- max(app_total, sum(daily_vals))
  } else {
    if (app_total == 0) {
      daily_vals <- rep(0, 7L)
    } else {
      base_weights <- c(0.10, 0.12, 0.13, 0.15, 0.16, 0.15, 0.19)
      tpt_tilt <- seq(-0.015, 0.015, length.out = 7L) * ((tpt - 6.67) / 6.67)
      weights <- pmax(0.04, base_weights + tpt_tilt)
      weights <- weights / sum(weights)
      recent_7d <- max(1, round(app_total * 0.35))
      daily_vals <- round(recent_7d * weights)
    }
    effective_total <- app_total
  }

  weekly_labels <- c("Minggu 1", "Minggu 2", "Minggu 3", "Minggu 4")
  if (effective_total == 0) {
    weekly_vals <- rep(0, 4L)
  } else {
    w4 <- if (length(events) > 0L) max(sum(daily_vals), round(effective_total * 0.30)) else round(effective_total * 0.30)
    w4 <- min(effective_total, w4)
    rem <- max(0, effective_total - w4)
    earlier_weights <- c(0.26, 0.34, 0.40)
    w1_3 <- floor(rem * earlier_weights)
    diff_rem <- rem - sum(w1_3)
    if (diff_rem > 0) w1_3[[3L]] <- w1_3[[3L]] + diff_rem
    weekly_vals <- c(w1_3, w4)
  }

  monthly_labels <- c("2 bulan lalu", "Bulan lalu", "Bulan ini")
  if (effective_total == 0) {
    monthly_vals <- rep(0, 3L)
  } else {
    pressure <- min(1.25, max(0.80, 1 + (tpt - 6.67) * 0.025))
    m_2 <- round(effective_total * 0.68 * pressure)
    m_1 <- round(effective_total * 0.84 * pressure)
    m_0 <- round(effective_total)
    monthly_vals <- pmax(0, c(m_2, m_1, m_0))
  }

  list(
    daily = .tg_trend_points(daily_labels, daily_vals, accept_share, q),
    weekly = .tg_trend_points(weekly_labels, weekly_vals, accept_share, q),
    monthly = .tg_trend_points(monthly_labels, monthly_vals, accept_share, q)
  )
}

tg_estimate_chance <- function(fit_score, applicant_total, quota, region_tpt = 6.67, major_match = FALSE) {
  fit <- min(100, max(0, .tg_as_scalar_num(fit_score, 50)))
  app_total <- max(0, .tg_as_scalar_num(applicant_total, 0))
  q <- max(1, .tg_as_scalar_num(quota, 1))
  tpt <- min(100, max(0, .tg_as_scalar_num(region_tpt, 6.67)))
  has_major <- .tg_as_bool(major_match, FALSE)

  raw_accept_pct <- (q / max(app_total, q, 1)) * 100
  estimated_acceptance_rate <- round(min(65, max(0.5, raw_accept_pct)), 2)

  ratio <- app_total / q
  competition_level <- if (ratio <= 8) {
    "Rendah"
  } else if (ratio <= 25) {
    "Sedang"
  } else {
    "Ketat"
  }

  comp_penalty <- 8 * log1p(max(0, ratio - 1))
  tpt_adj <- -(tpt - 6.67) * 0.8
  major_bonus <- if (has_major) 6 else 0

  raw_chance <- 18 + 0.72 * fit - comp_penalty + tpt_adj + major_bonus
  acceptance_chance <- round(min(95, max(5, raw_chance)), 1)

  list(
    estimatedAcceptanceRate = estimated_acceptance_rate,
    competitionLevel = competition_level,
    acceptanceChance = acceptance_chance
  )
}
