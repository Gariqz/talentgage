# Loopback HTTP adapter. No eval/parse, arbitrary datasets, proxy, or wildcard CORS.
tg_abort <- function(status, code, message, field = NULL) {
  stop(structure(list(message = message, call = NULL, status = as.integer(status), code = code, field = field),
    class = c("tg_api_error", "error", "condition")))
}

tg_validate <- function(payload) {
  required <- c("request_id", "dataset_id", "indicator", "sex", "scope", "statistic", "denominator")
  if (!is.list(payload) || is.null(names(payload)) || anyDuplicated(names(payload)) || !setequal(names(payload), required))
    tg_abort(400, "INVALID_FIELDS", "Struktur permintaan tidak lengkap atau tidak sesuai.")
  for (field in required) {
    value <- payload[[field]]
    if (!is.character(value) || length(value) != 1L || is.na(value) || !nzchar(value))
      tg_abort(400, "INVALID_SCALAR", "Setiap isian harus berupa teks yang tidak kosong.", field)
  }
  if (!grepl("\\A[A-Za-z0-9_-]{1,64}\\z", payload$request_id, perl = TRUE))
    tg_abort(400, "INVALID_REQUEST_ID", "ID permintaan hanya boleh berisi huruf, angka, garis bawah, atau tanda hubung (maksimal 64 karakter).", "request_id")
  if (payload$dataset_id != "jabar-2025") tg_abort(400, "INVALID_DATASET", "Dataset tidak tersedia.", "dataset_id")
  for (field in names(tg_options)) if (!payload[[field]] %in% names(tg_options[[field]]))
    tg_abort(400, "INVALID_OPTION", "Pilihan tidak tersedia; gunakan opsi dari metadata.", field)
  payload
}

tg_decode <- function(body, max_body = 4096L) {
  if (is.raw(body)) {
    if (length(body) > max_body) tg_abort(413, "BODY_TOO_LARGE", "Ukuran permintaan terlalu besar.")
    body <- tryCatch(rawToChar(body), error = function(e) tg_abort(400, "INVALID_JSON", "Format permintaan tidak valid."))
  }
  if (!is.character(body) || length(body) != 1L || is.na(body)) tg_abort(400, "INVALID_JSON", "Format permintaan tidak valid.")
  if (nchar(body, type = "bytes") > max_body) tg_abort(413, "BODY_TOO_LARGE", "Ukuran permintaan terlalu besar.")
  # simplifyVector=FALSE preserves arrays and duplicate object keys for rejection.
  payload <- tryCatch({
    if (!isTRUE(jsonlite::validate(body))) stop("invalid")
    jsonlite::fromJSON(body, simplifyVector = FALSE)
  }, error = function(e) tg_abort(400, "INVALID_JSON", "Format permintaan tidak valid."))
  tg_validate(payload)
}

tg_json <- function(value) as.character(jsonlite::toJSON(value, auto_unbox = TRUE, null = "null", na = "null", digits = NA))

tg_app <- function(root, port = 8765L, chart = TRUE, account = NULL) {
  stopifnot(length(port) == 1L, is.numeric(port), is.finite(port), port == trunc(port), port >= 1024, port <= 65535)
  root <- normalizePath(root, mustWork = TRUE)
  bundle <- tg_load_data(root)
  allowed_hosts <- c(paste0("127.0.0.1:", port), paste0("localhost:", port))
  # CSPRNG secret lives only in this closure and an HttpOnly session cookie.
  secret <- paste(sprintf("%02x", as.integer(openssl::rand_bytes(32))), collapse = "")
  cookie_name <- paste0("talentgage_session_", port)
  dist <- file.path(root, "frontend", "dist")
  max_body <- 4096L
  headers <- list("Content-Type" = "application/json; charset=utf-8", "Cache-Control" = "no-store",
    "X-Content-Type-Options" = "nosniff", "Referrer-Policy" = "no-referrer", "X-Frame-Options" = "DENY",
    "Content-Security-Policy" = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
    "Cross-Origin-Resource-Policy" = "same-origin", "Permissions-Policy" = "camera=(), microphone=(), geolocation=()")
  response <- function(status, value, extra = list(), raw = FALSE) {
    list(status = as.integer(status), headers = utils::modifyList(headers, extra), body = if (raw) value else tg_json(value))
  }
  protect <- function(fn) function(req) tryCatch(fn(req),
    tg_api_error = function(e) response(e$status, list(schema_version = 1L,
      code = e$code, message = e$message, field = e$field,
      recovery = if (e$status == 401L) "Buka ulang halaman utama untuk memulai sesi." else "Periksa pilihan lalu coba lagi dari halaman utama.")),
    error = function(e) response(500, list(schema_version = 1L,
      code = "INTERNAL_ERROR", message = "Analisis tidak dapat diselesaikan.", field = NULL,
      recovery = "Coba lagi. Jika tetap gagal, mulai ulang layanan lokal.")))
  header <- function(req, key) {
    value <- req[[key]]
    if (is.null(value)) return("")
    if (!is.character(value) || length(value) != 1L || is.na(value) || nchar(value, type = "bytes") > 8192L)
      tg_abort(400, "INVALID_HEADER", "Permintaan tidak valid.")
    value
  }
  authenticated <- function(req) {
    cookies <- trimws(strsplit(header(req, "HTTP_COOKIE"), ";", fixed = TRUE)[[1]])
    matches <- cookies[startsWith(cookies, paste0(cookie_name, "="))]
    if (length(matches) != 1L) return(FALSE)
    value <- substring(matches, nchar(cookie_name) + 2L)
    if (nchar(value, type = "bytes") != 64L) return(FALSE)
    # Fixed work for same-length tokens; never log cookie/header contents.
    sum(bitwXor(as.integer(charToRaw(value)), as.integer(charToRaw(secret)))) == 0L
  }
  check_headers <- function(req) {
    req_host <- header(req, "HTTP_HOST")
    if (!req_host %in% allowed_hosts) tg_abort(403, "INVALID_HOST", "Alamat host tidak diizinkan.")
    req_origin <- paste0("http://", req_host)
    supplied_origin <- header(req, "HTTP_ORIGIN")
    if (nzchar(supplied_origin) && supplied_origin != req_origin) tg_abort(403, "INVALID_ORIGIN", "Asal permintaan tidak diizinkan.")
    site <- header(req, "HTTP_SEC_FETCH_SITE")
    if (nzchar(site) && !site %in% c("same-origin", "none")) tg_abort(403, "CROSS_SITE", "Permintaan lintas situs ditolak.")
    referer <- header(req, "HTTP_REFERER")
    if (nzchar(referer) && !startsWith(referer, paste0(req_origin, "/"))) tg_abort(403, "INVALID_ORIGIN", "Asal halaman tidak diizinkan.")
    if (nzchar(header(req, "HTTP_UPGRADE"))) tg_abort(400, "UPGRADE_REJECTED", "Jenis permintaan ini tidak didukung.")
    if (nzchar(header(req, "HTTP_TRANSFER_ENCODING"))) tg_abort(400, "TRANSFER_ENCODING_REJECTED", "Pengiriman bertahap tidak didukung.")
    length_header <- header(req, "CONTENT_LENGTH")
    if (nzchar(length_header) && (!grepl("^[0-9]{1,10}$", length_header) || as.numeric(length_header) > max_body))
      tg_abort(413, "BODY_TOO_LARGE", "Ukuran permintaan terlalu besar.")
    method <- header(req, "REQUEST_METHOD")
    path <- header(req, "PATH_INFO")
    # No URL credentials, query parameters, percent encodings, dot segments, or backslashes.
    uri <- header(req, "REQUEST_URI")
    if (nzchar(header(req, "QUERY_STRING")) || grepl("[?%\\\\]", uri) ||
        !grepl("^/[A-Za-z0-9_./-]*$", path) || grepl("(^|/)[.]+(/|$)", path) || grepl("//", path, fixed = TRUE))
      tg_abort(400, "INVALID_PATH", "Jalur atau parameter tautan tidak diizinkan.")
    api <- startsWith(path, "/api/") || path == "/api"
    if (api && !authenticated(req)) tg_abort(401, "SESSION_REQUIRED", "Sesi belum aktif atau telah berakhir.")
    if (method == "POST") {
      if (supplied_origin != req_origin) tg_abort(403, "ORIGIN_REQUIRED", "Permintaan harus berasal dari halaman aplikasi lokal.")
      if (header(req, "HTTP_X_TALENTGAGE_REQUEST") != "1") tg_abort(403, "REQUEST_HEADER_REQUIRED", "Permintaan harus dikirim dari aplikasi.")
      if (!grepl("^application/json([[:space:]]*;[[:space:]]*charset=utf-8)?$", tolower(header(req, "CONTENT_TYPE"))))
        tg_abort(415, "JSON_REQUIRED", "Format isi permintaan tidak didukung.")
      if (!nzchar(length_header)) tg_abort(411, "LENGTH_REQUIRED", "Panjang permintaan wajib disertakan.")
    } else if (nzchar(length_header) && as.numeric(length_header) > 0) {
      tg_abort(400, "UNEXPECTED_BODY", "Metode ini tidak menerima isi permintaan.")
    }
    NULL
  }
  call <- function(req) {
    check_headers(req)
    method <- header(req, "REQUEST_METHOD")
    path <- header(req, "PATH_INFO")
    if (startsWith(path, "/account/")) {
      action <- substring(path, 10L)
      if (!action %in% c("status", "session", "register", "login", "verify", "forgot", "reset", "logout", "profile", "saved", "delete", "cv"))
        tg_abort(404, "NOT_FOUND", "Jalur akun tidak ditemukan.")
      if (method != if (action %in% c("status", "session")) "GET" else "POST")
        tg_abort(405, "METHOD_NOT_ALLOWED", "Metode permintaan tidak diizinkan untuk jalur ini.")
      if (action == "status" && is.null(account)) {
        return(response(200, list(accountsEnabled = FALSE, cvEnabled = FALSE)))
      }
      if (is.null(account)) tg_abort(503, "ACCOUNT_DISABLED", "Akun lokal belum diaktifkan.")
      payload <- NULL
      if (method == "POST") {
        body <- req$rook.input$read(max_body + 1L)
        if (is.raw(body)) body <- tryCatch(rawToChar(body), error = function(e) "")
        if (length(body) != 1L || is.na(body) || nchar(body, type = "bytes") != as.numeric(header(req, "CONTENT_LENGTH")))
          tg_abort(400, "INVALID_LENGTH", "Panjang isi permintaan tidak cocok.")
        payload <- tryCatch({
          if (!validUTF8(body) || !startsWith(trimws(body), "{") || !isTRUE(jsonlite::validate(body))) stop("invalid")
          jsonlite::fromJSON(body, simplifyVector = FALSE)
        }, error = function(e) tg_abort(400, "INVALID_JSON", "Format permintaan tidak valid."))
      }
      result <- account(action, payload, header(req, "HTTP_COOKIE"), header(req, "HTTP_X_TALENTGAGE_CSRF"))
      return(response(200, result$value, result$headers))
    }
    if (path %in% c("/api/health", "/api/meta", "/api/analysis")) {
      expected <- if (path == "/api/analysis") "POST" else "GET"
      if (method != expected) tg_abort(405, "METHOD_NOT_ALLOWED", "Metode permintaan tidak diizinkan untuk jalur ini.")
      if (path == "/api/health") return(response(200, list(schema_version = 1L, status = "ready", service = "TalentGage")))
      if (path == "/api/meta") return(response(200, tg_meta(bundle)))
      body <- req$rook.input$read(max_body + 1L)
      size <- if (is.raw(body)) length(body) else nchar(body, type = "bytes")
      if (length(size) != 1L || is.na(size)) tg_abort(400, "INVALID_BODY", "Isi permintaan tidak valid.")
      if (size > max_body) tg_abort(413, "BODY_TOO_LARGE", "Ukuran permintaan terlalu besar.")
      if (size != as.numeric(header(req, "CONTENT_LENGTH"))) tg_abort(400, "INVALID_LENGTH", "Panjang isi permintaan tidak cocok.")
      return(response(200, tg_analysis(tg_decode(body), bundle, chart = chart)))
    }
    if (startsWith(path, "/api/") || path == "/api") tg_abort(404, "NOT_FOUND", "Jalur API tidak ditemukan.")
    if (method != "GET") tg_abort(405, "METHOD_NOT_ALLOWED", "Metode permintaan tidak diizinkan untuk berkas ini.")
    file <- if (path == "/") "index.html" else substring(path, 2L)
    mime <- c(html = "text/html; charset=utf-8", js = "text/javascript; charset=utf-8", css = "text/css; charset=utf-8",
      svg = "image/svg+xml", png = "image/png", ico = "image/x-icon", woff2 = "font/woff2", jpg = "image/jpeg", webp = "image/webp")
    extension <- tolower(tools::file_ext(file))
    if (file %in% c("data/worker-map.json", "data/worker-map-employed.json", "data/portal-catalog.json")) mime <- c(mime, json = "application/json; charset=utf-8")
    if (!extension %in% names(mime)) tg_abort(404, "NOT_FOUND", "Berkas tidak ditemukan.")
    target <- file.path(dist, file)
    if (!file.exists(target) || dir.exists(target)) tg_abort(404, "NOT_FOUND", "Halaman aplikasi belum tersedia.")
    base <- normalizePath(dist, mustWork = TRUE)
    target <- normalizePath(target, mustWork = TRUE)
    if (!startsWith(target, paste0(base, .Platform$file.sep))) tg_abort(403, "INVALID_PATH", "Jalur berkas tidak diizinkan.")
    size <- file.info(target)$size
    if (!is.finite(size) || size > 10 * 1024^2) tg_abort(413, "ASSET_TOO_LARGE", "Ukuran berkas melebihi batas.")
    extra <- list("Content-Type" = unname(mime[[extension]]))
    if (startsWith(file, "assets/")) {
      extra[["Cache-Control"]] <- "public, max-age=31536000, immutable"
    }
    if (path == "/") {
      # ponytail: HTTP-only loopback development, so no Secure attribute. HTTPS/desktop
      # launcher must add Secure + a __Host- cookie; this is not protection from local malware.
      extra[["Set-Cookie"]] <- paste0(cookie_name, "=", secret, "; Path=/; HttpOnly; SameSite=Strict")
    }
    response(200, readBin(target, "raw", n = size), extra, raw = TRUE)
  }
  # onHeaders rejects oversize Content-Length and chunked input before body buffering.
  list(onHeaders = protect(check_headers), call = protect(call))
}
