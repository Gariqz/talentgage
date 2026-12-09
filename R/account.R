# ponytail: local synthetic-account preview only. Use managed auth, verified email delivery,
# and private DB storage before accepting real accounts on a public host.
tg_account <- function(directory, port, cv = NULL, notify = FALSE) {
  if (!nzchar(directory)) return(NULL)
  if (!dir.exists(directory) && !dir.create(directory, mode = "0700", recursive = TRUE)) stop("Direktori akun lokal tidak dapat dibuat.")
  directory <- normalizePath(directory, mustWork = TRUE)
  if (bitwAnd(as.integer(file.info(directory)$mode), 63L) != 0L) stop("Direktori akun lokal harus privat (chmod 700).")
  lock <- file.path(directory, ".running")
  if (!dir.create(lock, mode = "0700", showWarnings = FALSE)) {
    pid_file <- file.path(lock, "pid")
    stale <- FALSE
    if (file.exists(pid_file)) {
      pid_raw <- suppressWarnings(readLines(pid_file, n = 1L, warn = FALSE))
      pid <- if (length(pid_raw) == 1L && grepl("^[0-9]+$", trimws(pid_raw))) suppressWarnings(as.integer(trimws(pid_raw))) else NA_integer_
      if (!is.na(pid) && pid > 0L) {
        alive <- suppressWarnings(system2("kill", c("-0", as.character(pid)), stdout = FALSE, stderr = FALSE)) == 0L
        if (!alive) stale <- TRUE
      }
    }
    if (!stale || (unlink(lock, recursive = TRUE) != 0L) || !dir.create(lock, mode = "0700", showWarnings = FALSE)) {
      stop("Direktori akun sedang dipakai. Periksa .running sebelum memulai ulang.")
    }
  }
  lock_owner <- new.env(parent = emptyenv())
  lock_owner$path <- lock
  reg.finalizer(lock_owner, function(owner) if (!is.null(owner$path)) unlink(owner$path, recursive = TRUE), onexit = TRUE)
  ready <- FALSE
  on.exit(if (!ready) { unlink(lock, recursive = TRUE); lock_owner$path <- NULL }, add = TRUE)
  lock_pid <- file.path(lock, "pid")
  if (!file.create(lock_pid) || !Sys.chmod(lock_pid, "0600")) stop("Berkas kunci akun tidak dapat dibuat.")
  writeLines(as.character(Sys.getpid()), lock_pid)
  db <- file.path(directory, "accounts.rds")
  outbox <- file.path(directory, "email-lokal.txt")
  state <- if (file.exists(db)) readRDS(db) else list(users = list(), challenges = list())
  sessions <- new.env(parent = emptyenv())
  limits <- new.env(parent = emptyenv())
  cookie <- paste0("talentgage_account_", port)
  now <- function() as.numeric(Sys.time())
  secret <- function(n = 32L) paste(sprintf("%02x", as.integer(openssl::rand_bytes(n))), collapse = "")
  fixed_equal <- function(a, b) length(a) == length(b) && sum(bitwXor(as.integer(a), as.integer(b))) == 0L
  hash <- function(value) openssl::sha256(charToRaw(value))
  derive <- function(password, salt) openssl::bcrypt_pbkdf(password, salt, rounds = 60L, size = 32L)
  dummy_salt <- openssl::rand_bytes(16)
  fail <- function(status, message) tg_abort(status, "ACCOUNT_REQUEST", message)
  invalid <- function() fail(400, "Isian tidak valid. Periksa format dan panjangnya.")
  atomic <- function(path, writer) {
    tmp <- tempfile(tmpdir = directory)
    on.exit(unlink(tmp))
    if (!file.create(tmp) || !Sys.chmod(tmp, "0600")) stop("Berkas akun privat tidak dapat dibuat.")
    writer(tmp)
    if (!file.rename(tmp, path)) stop("Berkas akun tidak dapat disimpan.")
  }
  save <- function(next_state) {
    atomic(db, function(path) saveRDS(next_state, path))
    state <<- next_state
  }
  fieldset <- function(body, fields) {
    if (!is.list(body) || anyDuplicated(names(body)) || !setequal(names(body), fields)) invalid()
  }
  string <- function(value, length_max, empty = FALSE) {
    if (!is.character(value) || length(value) != 1L || is.na(value) || !validUTF8(value) ||
        nchar(value) > length_max || (!empty && !nzchar(trimws(value))) || grepl("[[:cntrl:]]", value)) invalid()
    value
  }
  email_from <- function(value) {
    email <- tolower(trimws(string(value, 254L)))
    if (!grepl("^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@[A-Za-z0-9-]+([.][A-Za-z0-9-]+)+$", email) ||
        grepl("[.][.]|^[.]|[.]@|@-|[.]-|-[.]|-$", email)) invalid()
    # Preview must not invite real inboxes or CVs from real applicants.
    if (!endsWith(email, ".test")) fail(400, "Pratinjau lokal hanya menerima alamat contoh berakhiran .test.")
    email
  }
  password_from <- function(value) {
    password <- string(value, 72L)
    if (nchar(password) < 12L || nchar(password, type = "bytes") > 72L) fail(400, "Kata sandi harus 12 karakter atau lebih, maksimal 72 karakter.")
    password
  }
  list_field <- function(value, cap, pattern = NULL) {
    if (!is.list(value) || !is.null(names(value)) || length(value) > cap) invalid()
    values <- vapply(value, function(item) trimws(string(item, 64L)), character(1))
    if (anyDuplicated(tolower(values)) || (!is.null(pattern) && any(!grepl(pattern, values)))) invalid()
    as.list(unname(values))
  }
  profile_from <- function(body) {
    fieldset(body, c("roles", "regions", "skills", "experience", "education", "salary"))
    salary <- body$salary
    if (!is.null(salary) && (!is.numeric(salary) || length(salary) != 1L || !is.finite(salary) || salary != trunc(salary) || salary < 0 || salary > 1e9)) invalid()
    list(roles = list_field(body$roles, 5L), regions = list_field(body$regions, 5L, "^(32(0[1-9]|1[0-8])|327[1-9])$"),
      skills = list_field(body$skills, 20L), experience = trimws(string(body$experience, 64L, TRUE)),
      education = trimws(string(body$education, 64L, TRUE)), salary = salary)
  }
  read_session <- function(header) {
    parts <- trimws(strsplit(header, ";", fixed = TRUE)[[1]])
    matches <- parts[startsWith(parts, paste0(cookie, "="))]
    if (length(matches) != 1L) return(NULL)
    token <- substring(matches, nchar(cookie) + 2L)
    if (!grepl("^[a-f0-9]{64}$", token)) return(NULL)
    session <- sessions[[token]]
    if (!is.null(session) && session$expiry > now()) session else NULL
  }
  new_session <- function(previous = NULL, email = NULL) {
    if (!is.null(previous)) rm(list = previous$token, envir = sessions)
    tokens <- ls(sessions)
    expired <- tokens[vapply(tokens, function(token) sessions[[token]]$expiry <= now(), logical(1))]
    if (length(expired)) rm(list = expired, envir = sessions)
    if (length(tokens) - length(expired) >= 200L) fail(429, "Terlalu banyak sesi lokal. Coba lagi nanti.")
    session <- list(token = secret(), csrf = secret(), email = email, expiry = now() + if (is.null(email)) 1800 else 28800)
    sessions[[session$token]] <- session
    session
  }
  end_sessions <- function(email, except = NULL) {
    tokens <- setdiff(ls(sessions), except)
    drop <- tokens[vapply(tokens, function(token) identical(sessions[[token]]$email, email), logical(1))]
    if (length(drop)) rm(list = drop, envir = sessions)
  }
  limited <- function(key, cap, seconds) {
    t <- now()
    if (length(limits) > 500L) {
      keys <- ls(limits)
      rm(list = keys[vapply(keys, function(k) limits[[k]]$until <= t, logical(1))], envir = limits)
      if (length(limits) > 500L && is.null(limits[[key]])) fail(429, "Terlalu banyak percobaan. Coba lagi nanti.")
    }
    old <- limits[[key]]
    if (is.null(old) || old$until <= t) old <- list(count = 0L, until = t + seconds)
    if (old$count >= cap) fail(429, "Terlalu banyak percobaan. Coba lagi nanti.")
    old$count <- old$count + 1L
    limits[[key]] <- old
  }
  is_cv_ready <- function() {
    !is.null(cv) && (if (exists("tg_account_cv_ready", mode = "function")) isTRUE(tg_account_cv_ready()) else TRUE)
  }
  user_out <- function(session, set_cookie = FALSE) {
    user <- if (is.null(session$email)) NULL else state$users[[session$email]]
    public <- if (is.null(user)) NULL else list(
      email = session$email,
      verified = user$verified,
      profile = user$profile,
      savedJobs = if (is.null(user$savedJobs)) list() else as.list(unname(user$savedJobs))
    )
    list(
      value = list(user = public, csrf = session$csrf, capabilities = list(accounts = TRUE, cv = is_cv_ready())),
      headers = if (set_cookie) {
        list("Set-Cookie" = paste0(cookie, "=", session$token, "; Path=/account; HttpOnly; SameSite=Strict"))
      } else list()
    )
  }
  code_for <- function(next_state, email, use) {
    code <- sprintf("%08d", as.integer(openssl::rand_num(1) * 1e8))
    key <- paste(use, email)
    # Persist a slow hash, not the short numeric code (outbox is for synthetic tests only).
    salt <- openssl::rand_bytes(16)
    next_state$challenges[[key]] <- list(salt = salt, hash = derive(code, salt), expiry = now() + 900)
    recent <- if (file.exists(outbox)) tail(readLines(outbox, warn = FALSE), 99L) else character()
    atomic(outbox, function(path) writeLines(c(recent, paste(use, email, code, sep = "\t")), path))
    save(next_state)
    if (isTRUE(notify)) cat(sprintf("[TalentGage] Kode %s untuk %s: %s (kotak keluar: %s)\n", use, email, code, outbox))
  }
  check_code <- function(email, use, value) {
    key <- paste(use, email)
    code <- string(value, 8L)
    if (!grepl("^[0-9]{8}$", code)) invalid()
    limited(paste0("check:", key), 6L, 900)
    challenge <- state$challenges[[key]]
    matched <- fixed_equal(derive(code, if (is.null(challenge)) dummy_salt else challenge$salt),
      if (is.null(challenge)) raw(32) else challenge$hash)
    if (is.null(challenge) || challenge$expiry <= now() || !matched) fail(400, "Kode tidak cocok atau sudah kedaluwarsa.")
    key
  }
  ready <- TRUE
  function(action, body, cookie_header, csrf) {
    if (action == "status") return(list(value = list(accountsEnabled = TRUE, cvEnabled = is_cv_ready()), headers = list()))
    session <- read_session(cookie_header)
    if (action == "session") return(if (is.null(session)) user_out(new_session(), TRUE) else user_out(session))
    if (is.null(session) || !grepl("^[a-f0-9]{64}$", csrf) || !fixed_equal(hash(csrf), hash(session$csrf)))
      fail(403, "Sesi formulir berakhir. Muat ulang halaman lalu coba lagi.")
    email <- session$email
    user <- if (is.null(email)) NULL else state$users[[email]]
    if (action %in% c("register", "login", "verify", "forgot", "reset")) limited("auth:all", 100L, 600)
    switch(action,
      register = {
        fieldset(body, c("email", "password"))
        email <- email_from(body$email)
        password <- password_from(body$password)
        limited(paste0("register:", email), 4L, 900)
        existing <- state$users[[email]]
        if (!is.null(existing) && existing$verified) return(user_out(new_session(session), TRUE))
        if (is.null(existing) && length(state$users) >= 100L) fail(429, "Kapasitas akun pratinjau penuh.")
        salt <- openssl::rand_bytes(16)
        next_state <- state
        next_state$users[[email]] <- list(salt = salt, password = derive(password, salt), verified = FALSE, profile = NULL)
        code_for(next_state, email, "verifikasi")
        end_sessions(email, session$token)
        user_out(new_session(session, email), TRUE)
      },
      login = {
        fieldset(body, c("email", "password"))
        email <- email_from(body$email)
        password <- password_from(body$password)
        limited(paste0("login:", email), 8L, 900)
        user <- state$users[[email]]
        attempt <- derive(password, if (is.null(user)) dummy_salt else user$salt)
        if (!fixed_equal(attempt, if (is.null(user)) raw(32) else user$password) || is.null(user))
          fail(401, "Email atau kata sandi tidak cocok.")
        user_out(new_session(session, email), TRUE)
      },
      verify = {
        fieldset(body, c("email", "code"))
        if (is.null(user) || user$verified || !identical(email, email_from(body$email))) fail(403, "Masuk dengan akun yang akan diverifikasi.")
        key <- check_code(email, "verifikasi", body$code)
        next_state <- state
        next_state$users[[email]]$verified <- TRUE
        next_state$challenges[[key]] <- NULL
        save(next_state)
        end_sessions(email, session$token)
        user_out(new_session(session, email), TRUE)
      },
      forgot = {
        fieldset(body, "email")
        target <- email_from(body$email)
        limited(paste0("forgot:", target), 3L, 900)
        if (isTRUE(state$users[[target]]$verified)) code_for(state, target, "reset")
        user_out(session)
      },
      reset = {
        fieldset(body, c("email", "code", "password"))
        target <- email_from(body$email)
        password <- password_from(body$password)
        key <- check_code(target, "reset", body$code)
        if (!isTRUE(state$users[[target]]$verified)) fail(400, "Kode tidak cocok atau sudah kedaluwarsa.")
        salt <- openssl::rand_bytes(16)
        next_state <- state
        next_state$users[[target]]$salt <- salt
        next_state$users[[target]]$password <- derive(password, salt)
        next_state$challenges[[key]] <- NULL
        save(next_state)
        end_sessions(target, session$token)
        user_out(new_session(session), TRUE)
      },
      logout = {
        fieldset(body, character())
        user_out(new_session(session), TRUE)
      },
      profile = {
        if (!isTRUE(user$verified)) fail(403, "Verifikasi email sebelum menyimpan profil.")
        limited(paste0("profile:", email), 30L, 60)
        next_state <- state
        next_state$users[[email]]$profile <- profile_from(body)
        save(next_state)
        user_out(session)
      },
      saved = {
        if (!isTRUE(user$verified)) fail(403, "Verifikasi email sebelum menyimpan lowongan.")
        limited(paste0("saved:", email), 60L, 60)
        fieldset(body, "jobId")
        job_id <- trimws(string(body$jobId, 80L))
        if (!grepl("^[a-z0-9-]+$", job_id)) invalid()
        current <- if (is.null(user$savedJobs)) character() else as.character(user$savedJobs)
        if (job_id %in% current) {
          updated <- current[current != job_id]
        } else {
          if (length(current) >= 50L) fail(400, "Maksimal 50 lowongan tersimpan.")
          updated <- c(current, job_id)
        }
        next_state <- state
        next_state$users[[email]]$savedJobs <- updated
        save(next_state)
        user_out(session)
      },
      delete = {
        fieldset(body, "password")
        if (is.null(user)) fail(401, "Masuk sebelum menghapus akun.")
        limited(paste0("delete:", email), 5L, 900)
        if (!fixed_equal(derive(password_from(body$password), user$salt), user$password)) fail(401, "Kata sandi tidak cocok.")
        next_state <- state
        next_state$users[[email]] <- NULL
        next_state$challenges[paste(c("verifikasi", "reset"), email)] <- NULL
        if (file.exists(outbox)) atomic(outbox, function(path) {
          lines <- readLines(outbox, warn = FALSE)
          writeLines(lines[!grepl(paste0("\t", email, "\t"), lines, fixed = TRUE)], path)
        })
        save(next_state)
        end_sessions(email, session$token)
        user_out(new_session(session), TRUE)
      },
      cv = {
        if (!isTRUE(user$verified)) fail(403, "Verifikasi email sebelum memakai impor CV.")
        if (is.null(cv)) fail(503, "Analisis CV belum dikonfigurasi.")
        limited(paste0("cv:", email), 4L, 3600)
        limited("cv:all", 20L, 3600)
        result <- cv(body)
        result$skills <- as.list(result$skills)
        list(value = result, headers = list())
      },
      fail(404, "Jalur akun tidak ditemukan.")
    )
  }
}
