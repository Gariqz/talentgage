# Presentation adapter only: arithmetic stays in the existing pure R modules.
tg_options <- list(
  indicator = c(pencari_kerja = "Pencari kerja terdaftar", lowongan = "Lowongan terdaftar", penempatan = "Penempatan tenaga kerja"),
  sex = c(L = "Laki-laki", P = "Perempuan", Total = "Jumlah (L + P)"),
  scope = c(Semua = "Seluruh 27 kabupaten/kota", Kabupaten = "18 kabupaten", Kota = "9 kota"),
  statistic = c(mean = "Rata-rata", median = "Median", sd = "Simpangan baku"),
  denominator = c(`n-1` = "n − 1 (konvensi sd R)", n = "n (populasi wilayah terpilih)"))
tg_unit <- "hitungan administratif; satuan rinci belum dikonfirmasi"
tg_global_audit <- paste("Audit bersyarat. Selisih pencari kerja dengan total provinsi belum terselesaikan.",
  "Satuan rinci, definisi, stock/flow, deduplikasi, dan kohor belum dikonfirmasi.",
  "Rekonsiliasi angka bukan jaminan kelayakan seluruh penggunaan data.")

tg_format <- function(x) vapply(x, function(v) {
  if (is.nan(v) || is.infinite(v)) stop("Nilai tidak hingga.", call. = FALSE)
  if (is.na(v)) return("Tidak terdefinisi")
  v <- round(v, 2)
  if (v == 0) v <- 0
  sub(",$", "", sub("0+$", "", formatC(v, format = "f", digits = 2, big.mark = ".", decimal.mark = ",")))
}, character(1), USE.NAMES = FALSE)
tg_precision <- function(x) if (is.na(x)) NULL else sprintf("%.17g", x)

tg_load_data <- function(root) {
  csv <- function(path) read.csv(file.path(root, path), stringsAsFactors = FALSE)
  wide <- csv("data/processed/jabar_labour_2025_wide.csv")
  columns <- as.vector(outer(names(tg_options$indicator), names(tg_options$sex), paste, sep = "_"))
  stopifnot(nrow(wide) == 27L, !anyDuplicated(wide$wilayah_id), !anyNA(wide$wilayah_id),
    all(wide$tahun == 2025), sum(wide$tipe_wilayah == "Kabupaten") == 18L,
    sum(wide$tipe_wilayah == "Kota") == 9L, all(columns %in% names(wide)),
    all(vapply(wide[columns], function(x) is.numeric(x) && all(is.finite(x) & x >= 0 & x == trunc(x) & x < 2^53), logical(1))))
  checks <- csv("data/metadata/vertical_checks.csv")
  stopifnot(nrow(checks) == 9L, !anyDuplicated(paste(checks$indikator, checks$jenis_kelamin)))
  for (i in seq_len(nrow(checks))) {
    stopifnot(sum(wide[[paste(checks$indikator[i], checks$jenis_kelamin[i], sep = "_")]]) == checks$jumlah_wilayah[i],
      checks$jumlah_wilayah[i] - checks$total_provinsi_cetak[i] == checks$delta[i])
  }
  manifest <- csv("data/metadata/manifest.csv")
  hashes <- csv("data/metadata/checksums.csv")
  # Fail closed if bundled computation/audit input changed without an updated audit.
  for (path in c("data/processed/jabar_labour_2025_wide.csv", "data/metadata/vertical_checks.csv", "data/metadata/manifest.csv")) {
    con <- file(file.path(root, path), "rb")
    actual <- tryCatch(unclass(as.character(openssl::sha256(con))), finally = close(con))
    stopifnot(identical(actual, hashes$sha256[hashes$path == path]))
  }
  list(wide = wide, checks = checks, provenance = list(
    source = "BPS, Provinsi Jawa Barat Dalam Angka 2026, Tabel 3.2.17. Sumber: Disnakertrans Jawa Barat.",
    pages = "Buku 163–165; PDF 219–221", checksum = manifest$sha256[[1]],
    dataset_checksum = hashes$sha256[hashes$path == "data/processed/jabar_labour_2025_wide.csv"][[1]],
    r_version = R.version.string,
    method = "Statistik deskriptif base R/stats; kuartil tipe 7. NA dikecualikan, bukan nol; pencilan tetap dipakai. Presisi internal tidak dibulatkan; tampilan maksimal dua desimal. Tidak ada inferensi individu."))
}

tg_audit <- function(payload, bundle) {
  row <- bundle$checks[bundle$checks$indikator == payload$indicator & bundle$checks$jenis_kelamin == payload$sex, ]
  comparable <- payload$scope == "Semua"
  delta <- if (comparable) row$delta[[1]] else NULL
  active <- if (!comparable) paste("Subset", payload$scope, "tidak dibandingkan dengan total provinsi penuh; cakupan tidak setara.") else if (delta == 0) {
    "Jumlah 27 wilayah cocok dengan total provinsi tercetak (selisih 0). Ini hanya rekonsiliasi aritmetika, bukan kelulusan seluruh audit."
  } else paste0("Jumlah 27 wilayah ", tg_format(row$jumlah_wilayah), "; total provinsi tercetak ",
    tg_format(row$total_provinsi_cetak), "; selisih ", if (delta > 0) "+" else "", tg_format(delta),
    ". Penyebab belum diketahui; angka sumber dipertahankan.")
  list(global = tg_global_audit, active = active, delta = delta, comparable = comparable)
}

tg_table <- function(frame, caption) {
  labels <- c(row = "Baris sumber", label = "Wilayah", value = "Nilai", included = "Dipakai",
    reason = "Keterangan", position = "Urutan", selected = "Posisi tengah", mean = "Rata-rata",
    deviation = "Deviasi", squared_deviation = "Kuadrat deviasi", term = "Substitusi")
  columns <- lapply(names(frame), function(key) list(key = key, label = unname(labels[[key]]), numeric = is.numeric(frame[[key]])))
  display <- lapply(frame, function(x) if (is.numeric(x)) tg_format(x) else if (is.logical(x)) ifelse(x, "Ya", "Tidak") else as.character(x))
  rows <- lapply(seq_len(nrow(frame)), function(i) lapply(display, `[`, i))
  list(caption = caption, columns = columns, rows = rows)
}

tg_chart <- function(x, labels, context) {
  path <- tempfile("talentgage-chart-", fileext = ".png")
  on.exit(unlink(path), add = TRUE)
  grDevices::png(path, width = 1200, height = max(480, length(x) * 32 + 110), res = 120)
  device <- grDevices::dev.cur()
  on.exit(if (device %in% grDevices::dev.list()) grDevices::dev.off(device), add = TRUE)
  graphics::par(mar = c(4, 12, 3, 2), mgp = c(2.5, .6, 0), family = "sans", bg = "#fffefa", col.axis = "#182c35", col.lab = "#182c35")
  order <- order(x)
  graphics::barplot(x[order], names.arg = labels[order], horiz = TRUE, las = 1,
    col = "#176b68", border = NA, cex.names = .8, axes = FALSE,
    main = paste(context$indicator_label, "·", context$sex_label, "· 2025"),
    xlab = "Hitungan administratif (bukan tingkat/rate)")
  ticks <- pretty(c(0, max(x)))
  graphics::axis(1, at = ticks, labels = tg_format(ticks))
  grDevices::dev.off(device)
  bytes <- readBin(path, "raw", n = file.info(path)$size)
  list(src = paste0("data:image/png;base64,", jsonlite::base64_enc(bytes)),
    alt = paste("Grafik batang horizontal:", context$indicator_label, context$sex_label,
      "tahun 2025;", context$scope_label, ". Semua nilai tersedia dalam tabel. Besar angka bukan ukuran keberhasilan daerah."))
}

# All exercises use the same filtered region rows as the source table.
tg_region_lessons <- function(x, type) {
  cutoff <- 10000L
  included <- x > cutoff
  n <- length(x)
  hits <- sum(included)
  stopifnot(n >= 3L, n <= 27L)
  fraction <- function(a, b) if (b == 0L) "Tidak bisa dihitung (tidak ada wilayah yang memenuhi syarat)." else paste0(tg_format(a), " dari ", tg_format(b))
  groups <- lapply(unique(type), function(group) {
    total <- sum(type == group)
    matching <- sum(included & type == group)
    list(label = group, matching = tg_format(matching), total = tg_format(total), fraction = fraction(matching, total), reversed = fraction(matching, hits))
  })
  # ponytail: two fixed widths teach sensitivity without accepting unbounded class inputs.
  distributions <- lapply(c(5000L, 10000L), function(width) {
    classes <- max(x) %/% width + 1
    stopifnot(classes <= 64L)
    breaks <- seq(0, classes * width, by = width)
    frequency <- as.integer(table(cut(x, breaks, right = FALSE)))
    midpoint <- head(breaks, -1L) + width / 2
    rows <- data.frame(interval = paste(tg_format(head(breaks, -1L)), tg_format(tail(breaks, -1L)), sep = " – <"),
      midpoint = tg_format(midpoint), frequency = tg_format(frequency), relative = paste0(tg_format(100 * frequency / n), "%"),
      cumulative = tg_format(cumsum(frequency)))
    keys <- names(rows)
    coords <- seq_len(classes) - 1L
    bars <- paste0("M", coords * 16L, " ", 27L - frequency, "h16v", frequency, "h-16z", collapse = " ")
    list(width = tg_format(width), grouped_mean = tg_format(weighted.mean(midpoint, frequency)),
      histogram = list(width = classes * 16L, bars = bars),
      table = list(caption = "Frekuensi wilayah per kelas", columns = lapply(seq_along(keys), function(i)
        list(key = keys[i], label = c("Rentang nilai", "Titik tengah", "Wilayah", "Persentase", "Kumulatif")[i], numeric = i > 1L)),
        rows = lapply(seq_len(nrow(rows)), function(i) as.list(rows[i, ]))))
  })
  score <- 0:3
  sd <- c(.sd_terms(x, "n")$value, .sd_terms(x, "n-1")$value)
  draws <- data.frame(count = tg_format(score), replacement = paste0(tg_format(100 * dbinom(score, 3, hits / n)), "%"),
    no_replacement = paste0(tg_format(100 * dhyper(score, hits, n - hits, 3)), "%"))
  eligible <- paste0(tg_format(hits), "/", tg_format(n))
  three_draws <- list(replacement = paste0("(", eligible, ")³ ≈ ", draws$replacement[[4L]]),
    no_replacement = if (hits < 3L) "Mustahil mendapat tiga hasil yang memenuhi syarat tanpa pengembalian." else
      paste0(paste(paste0(tg_format(hits - 0:2), "/", tg_format(n - 0:2)), collapse = " × "), " ≈ ", draws$no_replacement[[4L]]))
  # Fixed seed makes the teaching example reproducible; don't change the process RNG state.
  saved <- get0(".Random.seed", envir = .GlobalEnv, inherits = FALSE)
  on.exit(if (is.null(saved)) rm(".Random.seed", envir = .GlobalEnv) else assign(".Random.seed", saved, envir = .GlobalEnv))
  set.seed(487L, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  simulated_with <- rbinom(500L, 3L, hits / n) == 3L
  simulated_without <- rhyper(500L, hits, n - hits, 3L) == 3L
  simulations <- lapply(c(50L, 500L), function(repeats) list(repeats = tg_format(repeats),
    replacement = fraction(sum(head(simulated_with, repeats)), repeats),
    no_replacement = fraction(sum(head(simulated_without, repeats)), repeats)))
  list(included = included, overview = list(cutoff = tg_format(cutoff), matching = tg_format(hits), total = tg_format(n), groups = groups,
    percent = paste0(tg_format(100 * hits / n), "%")), distributions = distributions,
    dispersion = list(n = tg_format(sd[[1L]]), n_minus_one = tg_format(sd[[2L]])), three_draws = three_draws, simulations = simulations,
    draws = list(caption = "Hasil yang mungkin dalam tiga undian wilayah", columns = list(
      list(key = "count", label = "Wilayah melewati ambang", numeric = TRUE),
      list(key = "replacement", label = "Dikembalikan", numeric = TRUE),
      list(key = "no_replacement", label = "Tidak dikembalikan", numeric = TRUE)),
      rows = lapply(seq_len(nrow(draws)), function(i) as.list(draws[i, ]))))
}

tg_analysis <- function(payload, bundle, chart = TRUE) {
  data <- bundle$wide
  if (payload$scope != "Semua") data <- data[data$tipe_wilayah == payload$scope, , drop = FALSE]
  x <- data[[paste(payload$indicator, payload$sex, sep = "_")]]
  context <- list(dataset_id = payload$dataset_id, indicator = payload$indicator,
    indicator_label = unname(tg_options$indicator[[payload$indicator]]), sex = payload$sex,
    sex_label = unname(tg_options$sex[[payload$sex]]), scope = payload$scope,
    scope_label = unname(tg_options$scope[[payload$scope]]), year = 2025L,
    statistic = payload$statistic, statistic_label = unname(tg_options$statistic[[payload$statistic]]),
    denominator = payload$denominator, unit = tg_unit)
  audit <- tg_audit(payload, bundle)
  trace <- worked_steps(x, data$wilayah_id, payload$statistic, payload$denominator,
    list(indicator = context$indicator_label, sex = context$sex_label, scope = context$scope_label,
      period = "2025", source = bundle$provenance$source, unit = tg_unit, status = audit$active))
  summary <- describe_values(x, payload$denominator)
  lessons <- tg_region_lessons(x, data$tipe_wilayah)
  result <- attr(trace, "result")
  stopifnot(identical(result, unname(summary[payload$statistic])))
  labels <- c(n_total = "Jumlah wilayah", n_valid = "Wilayah valid", n_missing = "Wilayah tanpa nilai",
    sum = "Jumlah nilai seluruh wilayah terpilih", mean = "Rata-rata per wilayah", median = "Median per wilayah",
    min = "Minimum", max = "Maksimum", range = "Rentang", q1 = "Kuartil 1 (tipe 7)",
    q3 = "Kuartil 3 (tipe 7)", iqr = "Rentang antarkuartil", sd = paste("Simpangan baku, penyebut", payload$denominator))
  n <- summary[["n_valid"]]
  terms <- trace[[4]]$table
  f <- tg_format
  plus <- function(v) paste(f(v), collapse = " + ")
  relation <- function(v) if (anyNA(v) || any(v != round(v, 2))) " ≈ " else " = "
  common <- "n = jumlah wilayah valid; xᵢ = nilai wilayah. Nilai hilang dikecualikan, bukan diisi nol. Pencilan tetap dipakai. Tidak ada asumsi sampel acak."
  if (payload$statistic == "mean") {
    formula <- paste("Rata-rata = Σxᵢ / n. Rata-rata aritmetika tanpa pemangkasan.", common)
    arithmetic <- paste0("Σxᵢ = ", f(summary[["sum"]]), ". Rata-rata = ", f(summary[["sum"]]), " / ", f(n), relation(result), f(result), ". Seluruh nilai penjumlahan tersedia pada tabel.")
    terms$term <- f(terms$value)
    interpretation <- "Rata-rata nilai per wilayah terpilih, bukan rata-rata individu."
  } else if (payload$statistic == "median") {
    formula <- paste("Urutkan x₍₁₎ ≤ … ≤ x₍ₙ₎. Jika n ganjil: median = x₍₍ₙ₊₁₎/₂₎. Jika n genap: median = (x₍ₙ/₂₎ + x₍ₙ/₂₊₁₎) / 2.", common)
    middle <- terms[terms$selected, , drop = FALSE]
    arithmetic <- paste0("n = ", f(n), if (n %% 2) " (ganjil). " else " (genap). ",
      "Posisi tengah: ", paste(f(middle$position), collapse = " dan "), ". Median = ",
      if (nrow(middle) == 1L) f(middle$value) else paste0("(", plus(middle$value), ") / 2"), " = ", f(result), ". Urutan lengkap tersedia pada tabel.")
    terms$term <- paste0("x₍", f(terms$position), "₎ = ", f(terms$value))
    interpretation <- "Nilai tengah urutan wilayah, bukan estimasi median individu."
  } else {
    parts <- .sd_terms(x[!is.na(x)], payload$denominator)
    formula <- paste0("SD = √[Σ(xᵢ − x̄)² / d]; x̄ = Σxᵢ / n; d = ", payload$denominator, ". ", common,
      " Penyebut n − 1 mengikuti stats::sd; penyebut n dihitung eksplisit. SD n − 1 tidak terdefinisi bila n < 2; SD n tidak terdefinisi bila n = 0.")
    arithmetic <- paste0("x̄ = ", f(summary[["sum"]]), " / ", f(n), relation(parts$center), f(parts$center),
      ". Jumlah kuadrat deviasi", relation(parts$sum_squares), f(parts$sum_squares),
      ". d = ", if (payload$denominator == "n-1") paste0(f(n), " − 1 = ") else "", f(parts$divisor),
      ". Varians", relation(parts$sum_squares), f(parts$sum_squares), " / ", f(parts$divisor), relation(c(parts$sum_squares, parts$variance)), f(parts$variance),
      ". SD", relation(parts$variance), "√", f(parts$variance), relation(c(parts$variance, result)), f(result), ". Seluruh deviasi dan kuadratnya tersedia pada tabel.")
    terms$term <- paste0("(", f(terms$value), " − (", f(terms$mean), "))² ≈ (", f(terms$deviation), ")² ≈ ", f(terms$squared_deviation))
    interpretation <- paste0("Sebaran nilai wilayah dalam satuan asal, penyebut ", payload$denominator, "; bukan galat baku dan bukan bukti sampel acak.")
  }
  steps <- lapply(seq_along(trace), function(i) list(id = i, title = sub("^[0-9]+[.] ", "", trace[[i]]$title), text = trace[[i]]$text))
  steps[[2]]$text <- paste0("Jumlah wilayah = ", f(length(x)), "; valid = ", f(n), "; tanpa nilai = ", f(summary[["n_missing"]]), ". Semua baris dan alasan disertakan; tidak ada pencilan dibuang otomatis.")
  steps[[2]]$table <- tg_table(trace[[2]]$table, "Seluruh observasi sesuai konteks aktif")
  steps[[3]]$text <- formula
  steps[[4]]$text <- paste(arithmetic, "Tampilan dibulatkan maksimal dua desimal; hitungan memakai presisi penuh, sehingga penjumlahan angka tampilan dapat berbeda sedikit.")
  steps[[4]]$table <- tg_table(terms, "Seluruh suku perhitungan; angka tampilan maksimal dua desimal")
  steps[[5]]$text <- paste0(context$statistic_label, relation(result), f(result), "; n = ", f(n), ". ", interpretation,
    " Deskriptif terbatas pada cakupan terpilih; tidak membuktikan sebab-akibat, mutu daerah, atau generalisasi individu. ", audit$active)
  steps[[5]]$value <- result
  steps[[5]]$full_precision <- tg_precision(result)
  response <- list(schema_version = 1L, request_id = payload$request_id, context = context,
    summary = lapply(names(summary), function(key) list(key = key, label = unname(labels[[key]]),
      value = unname(summary[[key]]), display = f(summary[[key]]), full_precision = tg_precision(summary[[key]]))),
    steps = steps, audit = audit, provenance = bundle$provenance,
    overview = lessons$overview, distributions = lessons$distributions, draws = lessons$draws,
    dispersion = lessons$dispersion, three_draws = lessons$three_draws, simulations = lessons$simulations,
    values = lapply(seq_along(x), function(i) list(region = data$wilayah_id[[i]], value = unname(x[[i]]), display = f(x[[i]]), above = lessons$included[[i]])))
  if (chart) response$chart <- tg_chart(x, data$wilayah_id, context)
  response
}

tg_meta <- function(bundle) list(schema_version = 1L,
  dataset = list(id = "jabar-2025", label = "Ketenagakerjaan Jawa Barat 2025", year = 2025L, regions = 27L),
  options = lapply(tg_options, function(values) lapply(names(values), function(key) list(value = key, label = unname(values[[key]])))),
  defaults = list(dataset_id = "jabar-2025", indicator = "pencari_kerja", sex = "Total", scope = "Semua", statistic = "mean", denominator = "n-1"),
  audit = list(global = tg_global_audit), provenance = bundle$provenance,
  capabilities = list(analysis = TRUE, chart = TRUE, upload = FALSE, export = FALSE))
