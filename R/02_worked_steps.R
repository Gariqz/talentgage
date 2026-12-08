# Source R/01_descriptive.R first. Text is plain text, never trusted HTML.
worked_steps <- function(x, labels, statistic = c("mean", "median", "sd"),
                         denominator = "n-1", context = list()) {
  statistic <- match.arg(statistic)
  denominator <- match.arg(denominator, c("n-1", "n"))
  summary <- describe_values(x, denominator)
  if (!is.character(labels) || !is.null(dim(labels)) || length(labels) != length(x) ||
      anyNA(labels) || any(!nzchar(trimws(labels))))
    stop("labels must be nonmissing, nonempty character labels, one per x value.", call. = FALSE)
  if (!is.list(context) || is.object(context) ||
      (length(context) && (is.null(names(context)) || anyNA(names(context)) ||
                           any(!nzchar(names(context))) || anyDuplicated(names(context)))))
    stop("context must be a named list with unique, nonempty names.", call. = FALSE)
  defaults <- list(indicator = "Indikator belum diberikan", sex = "Dimensi belum diberikan",
                   scope = "Observasi yang dipilih", source = "Sumber belum diberikan",
                   unit = "satuan belum dikonfirmasi", status = "BELUM DIVERIFIKASI",
                   period = "Periode belum diberikan")
  for (key in names(defaults)) {
    value <- context[[key]]
    if (is.null(value)) next
    if (!is.character(value) || length(value) != 1L || is.na(value) || !nzchar(trimws(value)))
      stop(paste0("context$", key, " must be one nonempty character string."), call. = FALSE)
    defaults[[key]] <- value
  }
  ctx <- defaults
  fmt <- function(value) ifelse(is.na(value), "tidak terdefinisi", sprintf("%.17g", value))
  plus <- function(values) paste0("(", fmt(values), ")", collapse = " + ")
  valid <- !is.na(x)
  v <- x[valid]
  n <- length(v)
  result <- unname(summary[statistic])
  rows <- data.frame(row = seq_along(x), label = labels, value = as.numeric(x),
                     included = valid, reason = ifelse(valid, "Dipakai", "NA: nilai hilang; dikecualikan"),
                     stringsAsFactors = FALSE)
  terms <- rows[valid, c("row", "label", "value"), drop = FALSE]
  rownames(terms) <- NULL
  common <- paste("n = jumlah observasi valid; x_i = nilai valid. NA dikecualikan, bukan diisi nol.",
                  "Nilai ekstrem tetap dipakai. Tidak ada asumsi sampel acak.",
                  paste0("Runtime: ", R.version.string, "."))
  if (statistic == "mean") {
    formula <- paste("Mean = sum(x_i) / n; mean aritmetika tanpa trimming.", common,
                     "R Core Team, mean, Usage/Arguments/Value:",
                     "https://stat.ethz.ch/R-manual/R-devel/library/base/html/mean.html")
    terms$term <- fmt(v)
    arithmetic <- if (n) paste0("Mean = (", plus(v), ") / ", n, " = ",
                                fmt(summary["sum"]), " / ", n, " = ", fmt(result), ".") else
      "Tidak ada nilai valid; mean tidak terdefinisi. Identitas jumlah kosong = 0, bukan mean nol."
    interpretation <- "Rata-rata nilai per observasi/wilayah terpilih, bukan rata-rata individu."
  } else if (statistic == "median") {
    formula <- paste("Urutkan x_(1) <= ... <= x_(n). Jika n ganjil: median = x_((n+1)/2).",
                     "Jika n genap: median = (x_(n/2) + x_(n/2+1)) / 2.", common,
                     "R Core Team, median, Details/Value:",
                     "https://stat.ethz.ch/R-manual/R-devel/library/stats/html/median.html")
    terms <- terms[order(v), , drop = FALSE]
    rownames(terms) <- NULL
    terms$position <- seq_len(n)
    middle <- if (!n) integer() else if (n %% 2) (n + 1) / 2 else c(n / 2, n / 2 + 1)
    terms$selected <- terms$position %in% middle
    terms$term <- if (n) paste0("x_(", terms$position, ") = ", fmt(terms$value)) else character()
    arithmetic <- if (!n) "Tidak ada nilai valid; median tidak terdefinisi." else {
      selection <- if (length(middle) == 1L)
        paste0("x_(", middle, ") = ", fmt(terms$value[middle])) else
        paste0("(x_(", middle[1], ") + x_(", middle[2], ")) / 2 = (",
               plus(terms$value[middle]), ") / 2")
      paste0("Urutan lengkap: ", paste(fmt(terms$value), collapse = ", "),
             ". n = ", n, "; median = ", selection, " = ", fmt(result), ".")
    }
    interpretation <- "Nilai tengah urutan observasi/wilayah; bukan estimasi median individu."
  } else {
    parts <- .sd_terms(v, denominator)
    formula <- paste0("SD dengan penyebut ", denominator,
                      ": sqrt(sum((x_i - mean)^2) / d); mean = sum(x_i) / n; d = ",
                      denominator, ". ", common,
                      " SD n-1 tidak terdefinisi bila n < 2; SD n tidak terdefinisi bila n = 0,",
                      " dan bernilai 0 bila n = 1. R Core Team, sd, Details (penyebut n-1): ",
                      "https://stat.ethz.ch/R-manual/R-devel/library/stats/html/sd.html",
                      " Pilihan penyebut n dihitung eksplisit, bukan default sd() R.")
    terms$mean <- rep(parts$center, n)
    terms$deviation <- parts$deviation
    terms$squared_deviation <- parts$squared
    terms$term <- if (n) paste0("(", fmt(v), " - (", fmt(parts$center), "))^2 = (",
                               fmt(parts$deviation), ")^2 = ", fmt(parts$squared)) else character()
    arithmetic <- if (!n) "Tidak ada nilai valid; SD tidak terdefinisi." else
      paste0("Mean = (", plus(v), ") / ", n, " = ", fmt(summary["sum"]), " / ", n,
             " = ", fmt(parts$center), ". Semua deviasi dan kuadrat tercantum di tabel. ",
             "Jumlah kuadrat = ", plus(parts$squared), " = ", fmt(parts$sum_squares),
             "; d = ", if (denominator == "n-1") paste0(n, " - 1") else n,
             " = ", parts$divisor, ". ",
             if (parts$divisor <= 0) "Penyebut nol; SD tidak terdefinisi (n < 2)." else
               paste0("Varians = ", fmt(parts$sum_squares), " / ", parts$divisor, " = ",
                      fmt(parts$variance), "; SD = sqrt(", fmt(parts$variance), ") = ", fmt(result), "."))
    interpretation <- paste0("Sebaran nilai wilayah dalam satuan asal, penyebut ", denominator,
                             "; bukan galat baku dan bukan bukti sampel acak.")
  }
  out <- list(
    list(title = "1. Variabel dan definisi",
         text = paste0("Indikator: ", ctx$indicator, "; dimensi: ", ctx$sex,
                       "; periode: ", ctx$period, "; satuan: ", ctx$unit,
                       "; cakupan: ", ctx$scope, "; sumber: ", ctx$source, "; status: ", ctx$status, ".")),
    list(title = "2. Observasi yang dipakai",
         text = paste0("Total = ", length(x), "; valid = ", n, "; missing = ", sum(!valid),
                       ". Semua baris dan alasan disertakan. Tidak ada pencilan dibuang otomatis."), table = rows),
    list(title = "3. Rumus dan konvensi", text = formula),
    list(title = "4. Substitusi dan langkah antara", text = arithmetic, table = terms),
    list(title = "5. Hasil dan interpretasi",
         text = paste0(if (statistic == "sd") paste0("SD dengan penyebut ", denominator) else statistic,
                       " = ", fmt(result), " ", ctx$unit, "; n valid = ", n, ". ",
                       if (is.na(result)) "Observasi valid tidak cukup untuk statistik ini. " else interpretation,
                       " Presisi internal tidak dibulatkan; teks memakai hingga 17 digit signifikan.",
                       " Deskriptif terbatas pada cakupan terpilih; tidak membuktikan sebab-akibat,",
                       " mutu daerah, atau generalisasi individu. Status: ", ctx$status, ".")))
  attr(out, "result") <- result
  out
}
