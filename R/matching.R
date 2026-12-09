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
  stopifnot(all(c(
    "wilayah_id", "tahun",
    "pencari_kerja_L", "pencari_kerja_P", "pencari_kerja_Total",
    "lowongan_L", "lowongan_P", "lowongan_Total",
    "penempatan_L", "penempatan_P", "penempatan_Total"
  ) %in% names(labour_raw)))
  id_by_name <- stats::setNames(crosswalk$id, crosswalk$name)
  matched_ids <- unname(id_by_name[as.character(labour_raw$wilayah_id)])
  stopifnot(!anyNA(matched_ids))

  pencari <- as.numeric(labour_raw$pencari_kerja_Total)
  lowongan <- as.numeric(labour_raw$lowongan_Total)
  penempatan <- as.numeric(labour_raw$penempatan_Total)

  disnaker_2025 <- data.frame(
    region_id = matched_ids,
    region_name = as.character(labour_raw$wilayah_id),
    pencari_kerja_L = as.numeric(labour_raw$pencari_kerja_L),
    pencari_kerja_P = as.numeric(labour_raw$pencari_kerja_P),
    pencari_kerja_total = pencari,
    lowongan_L = as.numeric(labour_raw$lowongan_L),
    lowongan_P = as.numeric(labour_raw$lowongan_P),
    lowongan_total = lowongan,
    penempatan_L = as.numeric(labour_raw$penempatan_L),
    penempatan_P = as.numeric(labour_raw$penempatan_P),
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

.tg_as_scalar_str <- function(x, default = "") {
  if (is.null(x) || length(x) == 0L) return(default)
  val <- as.character(x[[1L]])
  if (is.na(val)) return(default)
  trimws(val)
}

.tg_normalize_gender <- function(gender) {
  g <- tolower(.tg_as_scalar_str(gender, ""))
  if (g %in% c("laki-laki", "laki laki", "l", "male", "m", "pria")) return("L")
  if (g %in% c("perempuan", "p", "female", "f", "wanita")) return("P")
  ""
}

.tg_resolve_region_id <- function(region_val, ctx = NULL) {
  raw <- .tg_as_scalar_str(region_val, "")
  if (!nzchar(raw)) return("")
  if (is.null(ctx) || is.null(ctx$crosswalk)) return(tolower(raw))

  cw <- ctx$crosswalk
  if (raw %in% cw$id) return(raw)
  idx <- match(tolower(raw), tolower(cw$name))
  if (!is.na(idx)) return(as.character(cw$id[[idx]]))
  # Also allow short names without "Kabupaten "/"Kota " prefix only if unique
  stripped_cw <- tolower(sub("^(kabupaten|kota)\\s+", "", cw$name))
  matches <- which(stripped_cw == tolower(raw))
  if (length(matches) == 1L) return(as.character(cw$id[[matches[[1L]]]]))
  tolower(raw)
}

.tg_education_rank <- function(edu) {
  e <- tolower(.tg_as_scalar_str(edu, ""))
  if (!nzchar(e)) return(NA_integer_)
  if (grepl("s3|doktor|phd", e)) return(6L)
  if (grepl("s2|magister|master", e)) return(5L)
  if (grepl("d4|s1|sarjana", e)) return(4L)
  if (grepl("d1|d2|d3|diploma", e)) return(3L)
  if (grepl("sma|smk|slta|\\bma\\b", e)) return(2L)
  if (grepl("smp|sd|sltp", e)) return(1L)
  NA_integer_
}

.tg_disnaker_multiplier <- function(ctx, region_id, gender = "") {
  if (is.null(ctx) || is.null(ctx$disnaker_2025)) return(1.0)
  reg_id <- .tg_resolve_region_id(region_id, ctx)
  if (!nzchar(reg_id)) return(1.0)

  df <- ctx$disnaker_2025
  idx <- match(reg_id, df$region_id)
  if (is.na(idx)) return(1.0)

  row <- df[idx, , drop = FALSE]
  gcode <- .tg_normalize_gender(gender)

  use_gender <- FALSE
  if (nzchar(gcode)) {
    p_col <- paste0("pencari_kerja_", gcode)
    l_col <- paste0("lowongan_", gcode)
    m_col <- paste0("penempatan_", gcode)
    if (all(c(p_col, l_col, m_col) %in% names(row))) {
      seekers_g <- .tg_as_scalar_num(row[[p_col]], 0)
      vac_g <- .tg_as_scalar_num(row[[l_col]], 0)
      place_g <- .tg_as_scalar_num(row[[m_col]], 0)
      if (seekers_g > 0 && vac_g > 0 && place_g > 0) {
        seekers <- seekers_g
        vacancies <- vac_g
        placements <- place_g
        use_gender <- TRUE
      }
    }
  }

  if (!use_gender) {
    seekers <- .tg_as_scalar_num(row$pencari_kerja_total, 0)
    vacancies <- .tg_as_scalar_num(row$lowongan_total, 0)
    placements <- .tg_as_scalar_num(row$penempatan_total, 0)
    if (seekers <= 0 || vacancies <= 0 || placements <= 0) return(1.0)
  }

  v_ratio <- min(2.0, vacancies / seekers)
  p_rate <- min(2.0, placements / seekers)
  absorption <- 0.55 * v_ratio + 0.45 * p_rate

  raw_mult <- 1.0 + 0.18 * (log1p(absorption) - log1p(0.55))
  min(1.15, max(0.85, raw_mult))
}

.tg_age_adjustment <- function(age) {
  a <- .tg_as_scalar_num(age, NA_real_)
  if (is.na(a) || a < 15 || a > 80) return(0.0)
  if (a < 18) return(-2.0)
  if (a < 21) return(1.0)
  if (a <= 34) return(2.0)
  if (a <= 45) return(round(2.0 - (a - 34) * (2.0 / 11), 2))
  max(-3.0, round(-(a - 45) * 0.2, 2))
}

tg_estimate_chance <- function(
  region_id = NULL,
  quota = 1L,
  applicant_count = 0L,
  fit_score = 50,
  major_match = FALSE,
  days_open = 14L,
  ctx = NULL,
  gender = "",
  age = NA_integer_,
  user_education = "",
  job_education = "",
  domicile_region = "",
  region_tpt = NULL,
  applicant_total = NULL
) {
  fit <- min(100, max(0, .tg_as_scalar_num(fit_score, 50)))
  raw_app <- if (missing(applicant_count) && !is.null(applicant_total)) applicant_total else applicant_count
  app_total <- max(0, .tg_as_scalar_num(raw_app, 0))
  q <- max(1, .tg_as_scalar_num(quota, 1))
  resolved_tpt <- if (!is.null(region_tpt)) {
    .tg_as_scalar_num(region_tpt, 6.67)
  } else {
    tg_region_tpt(ctx, .tg_resolve_region_id(region_id, ctx), default_tpt = 6.67)
  }
  tpt <- min(100, max(0, resolved_tpt))
  has_major <- .tg_as_bool(major_match, FALSE)

  disnaker_mult <- .tg_disnaker_multiplier(ctx, region_id, gender = gender)
  tpt_factor <- min(1.15, max(0.75, 1 - (tpt - 6.67) * 0.02))

  raw_accept_pct <- (q / max(app_total, q, 1)) * 100
  calibrated_rate <- raw_accept_pct * tpt_factor * disnaker_mult
  estimated_acceptance_rate <- round(min(65.0, max(0.5, calibrated_rate)), 1)

  ratio <- app_total / q
  competition_level <- if (ratio <= 8) {
    "Rendah"
  } else if (ratio <= 24) {
    "Sedang"
  } else {
    "Tinggi"
  }

  comp_penalty <- 8 * log1p(max(0, ratio - 1))
  tpt_adj <- -(tpt - 6.67) * 0.8
  major_bonus <- if (has_major) 6 else 0

  days <- max(0, min(90, .tg_as_scalar_num(days_open, 14)))
  days_adj <- max(-3.5, min(2.5, (14 - days) * 0.15))

  reg_resolved <- .tg_resolve_region_id(region_id, ctx)
  dom_resolved <- .tg_resolve_region_id(domicile_region, ctx)
  domicile_bonus <- if (nzchar(reg_resolved) && nzchar(dom_resolved) && identical(reg_resolved, dom_resolved)) 4 else 0

  user_edu_rank <- .tg_education_rank(user_education)
  job_edu_rank <- .tg_education_rank(job_education)
  edu_adj <- if (!is.na(user_edu_rank) && !is.na(job_edu_rank)) {
    diff_edu <- user_edu_rank - job_edu_rank
    if (diff_edu == 0L) {
      3
    } else if (diff_edu > 0L) {
      min(5, 3 + diff_edu)
    } else {
      max(-8, diff_edu * 4)
    }
  } else {
    0
  }

  age_adj <- .tg_age_adjustment(age)
  disnaker_adj <- (disnaker_mult - 1.0) * 35

  raw_chance <- 18 + 0.72 * fit - comp_penalty + tpt_adj + major_bonus +
    disnaker_adj + days_adj + domicile_bonus + edu_adj + age_adj
  acceptance_chance <- round(min(95, max(5, raw_chance)), 1)

  list(
    estimatedAcceptanceRate = estimated_acceptance_rate,
    competitionLevel = competition_level,
    acceptanceChance = acceptance_chance
  )
}
