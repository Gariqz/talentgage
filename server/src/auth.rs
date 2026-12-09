use axum::extract::State;
use axum::http::header::{COOKIE, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

use crate::crypto::{hash_password, verify_password};
use crate::db::Database;
use crate::models::{
    AiConnectionSummary, AppState, AuthUser, Capabilities, FullProfile, SessionResponse,
    UserEventInput,
};

const COOKIE_NAME: &str = "talentgage_sid";
const ANON_SESSION_TTL_SECS: i64 = 60 * 60 * 24;
const AUTH_SESSION_TTL_SECS: i64 = 60 * 60 * 24 * 7;

#[derive(Debug, Serialize)]
pub struct ApiErrorBody {
    pub error: String,
    pub message: String,
}

#[derive(Debug)]
pub struct ApiError {
    pub status: StatusCode,
    pub code: &'static str,
    pub message: String,
}

impl ApiError {
    pub fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
        }
    }

    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, "BAD_REQUEST", message)
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "UNAUTHORIZED", message)
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::new(StatusCode::FORBIDDEN, "FORBIDDEN", message)
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::new(StatusCode::CONFLICT, "CONFLICT", message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(StatusCode::NOT_FOUND, "NOT_FOUND", message)
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", message)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let body = ApiErrorBody {
            error: self.code.to_string(),
            message: self.message,
        };
        (self.status, Json(body)).into_response()
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterPayload {
    pub email: String,
    pub password: String,
    #[serde(default)]
    pub name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginPayload {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleSavedPayload {
    #[serde(alias = "job_id")]
    pub job_id: String,
}

fn email_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
            .expect("email regex must compile")
    })
}

fn client_id_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^[A-Za-z0-9_:-]{4,128}$").expect("client id regex must compile")
    })
}

fn session_token_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[a-f0-9]{64}$").expect("session token regex must compile"))
}

pub fn extract_cookie_token(headers: &HeaderMap) -> Option<String> {
    let raw_cookie = headers.get(COOKIE)?.to_str().ok()?;
    for part in raw_cookie.split(';') {
        let trimmed = part.trim();
        if let Some(value) = trimmed.strip_prefix(&format!("{}=", COOKIE_NAME)) {
            let token = value.trim();
            if session_token_regex().is_match(token) {
                return Some(token.to_string());
            }
        }
    }
    None
}

pub fn extract_guest_client_actor(headers: &HeaderMap) -> Option<String> {
    let raw = headers
        .get("x-talentgage-client")
        .and_then(|v| v.to_str().ok())?
        .trim();
    if raw.is_empty() || !client_id_regex().is_match(raw) {
        return None;
    }
    if raw.starts_with("guest:") {
        Some(raw.to_string())
    } else {
        Some(format!("guest:{}", raw))
    }
}

/// Resolves `(Option<user_id>, actor_id, session_token, csrf)` from `talentgage_sid` cookie or `X-TalentGage-Client` header.
pub fn extract_actor_ids(
    headers: &HeaderMap,
    db: &Database,
) -> Result<(Option<String>, String, String, String), ApiError> {
    let cookie_token = extract_cookie_token(headers);
    let session = db
        .get_or_create_session(cookie_token.as_deref())
        .map_err(|_| ApiError::internal("Sesi belum dapat disiapkan. Silakan muat ulang halaman."))?;

    if let Some(uid) = session.user_id {
        let actor_id = format!("user:{}", uid);
        return Ok((Some(uid), actor_id, session.token, session.csrf));
    }

    let actor_id = extract_guest_client_actor(headers).unwrap_or_else(|| {
        let prefix = &session.token[..16.min(session.token.len())];
        format!("sess:{}", prefix)
    });

    Ok((None, actor_id, session.token, session.csrf))
}

pub fn verify_csrf(headers: &HeaderMap, expected_csrf: &str) -> Result<(), ApiError> {
    let supplied = headers
        .get("x-csrf-token")
        .or_else(|| headers.get("x-talentgage-csrf"))
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .unwrap_or("");

    if supplied.is_empty() || !constant_time_eq(supplied.as_bytes(), expected_csrf.as_bytes()) {
        return Err(ApiError::forbidden(
            "Token keamanan sesi tidak cocok. Muat ulang halaman lalu coba lagi.",
        ));
    }
    Ok(())
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn build_session_cookie(token: &str, max_age_secs: i64) -> String {
    format!(
        "{}={}; HttpOnly; SameSite=Lax; Path=/; Max-Age={}",
        COOKIE_NAME, token, max_age_secs
    )
}

fn attach_session_cookie(headers: &mut HeaderMap, token: &str, max_age_secs: i64) {
    if let Ok(val) = HeaderValue::from_str(&build_session_cookie(token, max_age_secs)) {
        headers.insert(SET_COOKIE, val);
    }
}

pub fn compute_capabilities(db: &Database, owner_key: Option<&str>) -> Capabilities {
    let openai_oauth = std::env::var("OPENAI_OAUTH_CLIENT_ID")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);

    let env_ai = ["OPENAI_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY"]
        .iter()
        .any(|key| {
            std::env::var(key)
                .map(|v| !v.trim().is_empty())
                .unwrap_or(false)
        });

    let user_ai = owner_key
        .and_then(|key| db.get_ai_connection(key).ok().flatten())
        .is_some();

    Capabilities {
        accounts: true,
        openrouter_oauth: true,
        openai_oauth,
        ai_configured: env_ai || user_ai,
    }
}

pub fn build_session_response(
    db: &Database,
    user_id: Option<&str>,
    actor_id: &str,
    csrf: &str,
) -> Result<SessionResponse, ApiError> {
    let auth_user = if let Some(uid) = user_id {
        match db.get_user_by_id(uid).map_err(|_| {
            ApiError::internal("Data akun tidak dapat dimuat saat ini.")
        })? {
            Some(user) => {
                let profile = db.get_profile(&user.id).map_err(|_| {
                    ApiError::internal("Profil akun tidak dapat dimuat saat ini.")
                })?;
                let saved_jobs = db.list_saved_jobs(&user.id).map_err(|_| {
                    ApiError::internal("Daftar lowongan tersimpan tidak dapat dimuat.")
                })?;
                let owner_key = format!("user:{}", user.id);
                let ai_connection = db
                    .get_ai_connection(&owner_key)
                    .ok()
                    .flatten()
                    .map(|c| AiConnectionSummary {
                        provider: c.provider,
                        base_url: c.base_url,
                        model: c.model,
                        key_hint: c.key_hint,
                        connected: true,
                        auth_mode: c.auth_mode,
                    });

                let subscription = db.get_subscription(&user.id).unwrap_or_default();

                Some(AuthUser {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    verified: user.verified,
                    profile,
                    saved_jobs,
                    ai_connection,
                    subscription,
                })
            }
            None => None,
        }
    } else {
        None
    };

    let owner_key = if let Some(ref u) = auth_user {
        format!("user:{}", u.id)
    } else {
        actor_id.to_string()
    };
    let capabilities = compute_capabilities(db, Some(&owner_key));

    Ok(SessionResponse {
        user: auth_user,
        csrf: csrf.to_string(),
        capabilities,
    })
}

fn validate_email(raw: &str) -> Result<String, ApiError> {
    let normalized = raw.trim().to_lowercase();
    if normalized.is_empty()
        || normalized.len() > 254
        || normalized.chars().any(|c| c.is_control() || c.is_whitespace())
        || !email_regex().is_match(&normalized)
    {
        return Err(ApiError::bad_request(
            "Alamat email tidak valid. Gunakan format seperti nama@domain.com.",
        ));
    }
    Ok(normalized)
}

fn validate_password(raw: &str) -> Result<String, ApiError> {
    if raw.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request(
            "Kata sandi mengandung karakter yang tidak didukung.",
        ));
    }
    if raw.trim().is_empty() {
        return Err(ApiError::bad_request("Kata sandi wajib diisi."));
    }
    let byte_len = raw.len();
    if byte_len < 8 || byte_len > 72 {
        return Err(ApiError::bad_request(
            "Kata sandi harus terdiri dari 8 hingga 72 karakter.",
        ));
    }
    Ok(raw.to_string())
}

fn validate_optional_name(raw: &str, email: &str) -> Result<String, ApiError> {
    let trimmed = raw.trim();
    if trimmed.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request(
            "Nama mengandung karakter yang tidak didukung.",
        ));
    }
    if trimmed.chars().count() > 100 {
        return Err(ApiError::bad_request(
            "Nama terlalu panjang. Gunakan maksimal 100 karakter.",
        ));
    }
    if trimmed.is_empty() {
        let fallback = email.split('@').next().unwrap_or("Pengguna");
        return Ok(fallback.to_string());
    }
    Ok(trimmed.to_string())
}

fn clean_text_field(raw: &str, max_chars: usize, label: &str) -> Result<String, ApiError> {
    let trimmed = raw.trim();
    if trimmed.chars().any(|c| c.is_control() && c != '\n') {
        return Err(ApiError::bad_request(format!(
            "Isian {} mengandung karakter yang tidak didukung.",
            label
        )));
    }
    if trimmed.chars().count() > max_chars {
        return Err(ApiError::bad_request(format!(
            "Isian {} melebihi batas {} karakter.",
            label, max_chars
        )));
    }
    Ok(trimmed.to_string())
}

fn clean_list_field(
    items: &[String],
    max_items: usize,
    max_chars: usize,
    label: &str,
) -> Result<Vec<String>, ApiError> {
    if items.len() > max_items {
        return Err(ApiError::bad_request(format!(
            "Jumlah {} maksimal {} item.",
            label, max_items
        )));
    }
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for item in items {
        let cleaned = clean_text_field(item, max_chars, label)?;
        if cleaned.is_empty() {
            continue;
        }
        let key = cleaned.to_lowercase();
        if seen.insert(key) {
            out.push(cleaned);
        }
    }
    Ok(out)
}

fn is_valid_west_java_region(code: &str) -> bool {
    matches!(
        code,
        "3201"
            | "3202"
            | "3203"
            | "3204"
            | "3205"
            | "3206"
            | "3207"
            | "3208"
            | "3209"
            | "3210"
            | "3211"
            | "3212"
            | "3213"
            | "3214"
            | "3215"
            | "3216"
            | "3217"
            | "3218"
            | "3271"
            | "3272"
            | "3273"
            | "3274"
            | "3275"
            | "3276"
            | "3277"
            | "3278"
            | "3279"
    )
}

fn clean_cv_text(raw: &str, max_chars: usize) -> Result<String, ApiError> {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let trimmed = normalized.trim();
    if trimmed
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err(ApiError::bad_request(
            "Isian teks CV mengandung karakter yang tidak didukung.",
        ));
    }
    if trimmed.chars().count() > max_chars {
        return Err(ApiError::bad_request(format!(
            "Isian teks CV melebihi batas {} karakter.",
            max_chars
        )));
    }
    Ok(trimmed.to_string())
}

fn sanitize_profile(input: FullProfile) -> Result<FullProfile, ApiError> {
    if let Some(sal) = input.salary {
        if sal > 1_000_000_000 {
            return Err(ApiError::bad_request(
                "Target gaji tidak valid. Periksa kembali nominalnya.",
            ));
        }
    }
    if let Some(age) = input.age {
        if !(15..=70).contains(&age) {
            return Err(ApiError::bad_request(
                "Usia harus berada di rentang 15 hingga 70 tahun.",
            ));
        }
    }
    let gender = {
        let cleaned = clean_text_field(&input.gender, 40, "jenis kelamin")?;
        match cleaned.to_lowercase().as_str() {
            "" => String::new(),
            "laki-laki" => "Laki-laki".to_string(),
            "perempuan" => "Perempuan".to_string(),
            "memilih tidak menyebutkan" => "Memilih tidak menyebutkan".to_string(),
            _ => {
                return Err(ApiError::bad_request(
                    "Pilihan jenis kelamin tidak valid.",
                ))
            }
        }
    };
    let domicile_region = clean_text_field(&input.domicile_region, 16, "domisili")?;
    if !domicile_region.is_empty() && !is_valid_west_java_region(&domicile_region) {
        return Err(ApiError::bad_request(
            "Kode wilayah domisili Jawa Barat tidak valid.",
        ));
    }
    Ok(FullProfile {
        roles: clean_list_field(&input.roles, 10, 80, "minat peran")?,
        regions: clean_list_field(&input.regions, 27, 16, "wilayah")?,
        skills: clean_list_field(&input.skills, 30, 80, "keterampilan")?,
        experience: clean_text_field(&input.experience, 64, "pengalaman")?,
        experience_years: input.experience_years.map(|y| y.min(60)),
        education: clean_text_field(&input.education, 64, "pendidikan")?,
        education_status: clean_text_field(&input.education_status, 64, "status pendidikan")?,
        institution: clean_text_field(&input.institution, 120, "institusi")?,
        major: clean_text_field(&input.major, 120, "jurusan")?,
        semester_or_grad_year: clean_text_field(
            &input.semester_or_grad_year,
            32,
            "semester atau tahun lulus",
        )?,
        gpa: clean_text_field(&input.gpa, 16, "IPK atau nilai")?,
        work_modes: clean_list_field(&input.work_modes, 5, 40, "mode kerja")?,
        employment_types: clean_list_field(&input.employment_types, 5, 40, "jenis kerja")?,
        certifications: clean_list_field(&input.certifications, 15, 120, "sertifikasi")?,
        portfolio_url: clean_text_field(&input.portfolio_url, 250, "tautan portofolio")?,
        bio: clean_text_field(&input.bio, 1200, "ringkasan profil")?,
        salary: input.salary,
        age: input.age,
        gender,
        domicile_region,
        phone: clean_text_field(&input.phone, 32, "nomor kontak")?,
        cv_text: clean_cv_text(&input.cv_text, 10_000)?,
    })
}

pub async fn session_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let existing_cookie = extract_cookie_token(&headers);
    let (user_id, actor_id, token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let body = build_session_response(&state.db, user_id.as_deref(), &actor_id, &csrf)?;

    let mut resp_headers = HeaderMap::new();
    if existing_cookie.as_deref() != Some(token.as_str()) {
        let ttl = if user_id.is_some() {
            AUTH_SESSION_TTL_SECS
        } else {
            ANON_SESSION_TTL_SECS
        };
        attach_session_cookie(&mut resp_headers, &token, ttl);
    }

    Ok((StatusCode::OK, resp_headers, Json(body)))
}

pub async fn register_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<RegisterPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let email = validate_email(&payload.email)?;
    let password = validate_password(&payload.password)?;
    let name = validate_optional_name(&payload.name, &email)?;

    if state
        .db
        .get_user_by_email(&email)
        .map_err(|_| ApiError::internal("Gagal memeriksa ketersediaan email."))?
        .is_some()
    {
        return Err(ApiError::conflict(
            "Email ini sudah terdaftar. Silakan masuk dengan akun Anda.",
        ));
    }

    let password_hash = hash_password(password)
        .await
        .map_err(|_| ApiError::internal("Gagal mengamankan kata sandi. Silakan coba lagi."))?;

    let user = state
        .db
        .create_user(&email, &name, &password_hash)
        .map_err(|_| ApiError::internal("Akun belum berhasil dibuat. Silakan coba lagi."))?;

    if let Some(old_token) = extract_cookie_token(&headers) {
        let old_sess_actor = format!("sess:{}", &old_token[..16.min(old_token.len())]);
        let _ = state.db.migrate_guest_actor_to_user(&old_sess_actor, &user.id);
        let _ = state.db.delete_session(&old_token);
    }
    if let Some(guest_actor) = extract_guest_client_actor(&headers) {
        let _ = state.db.migrate_guest_actor_to_user(&guest_actor, &user.id);
    }

    let session = state
        .db
        .create_session(Some(&user.id), AUTH_SESSION_TTL_SECS)
        .map_err(|_| ApiError::internal("Sesi login tidak dapat dibuat. Silakan coba masuk."))?;

    let actor_id = format!("user:{}", user.id);
    let body = build_session_response(&state.db, Some(&user.id), &actor_id, &session.csrf)?;

    let mut resp_headers = HeaderMap::new();
    attach_session_cookie(&mut resp_headers, &session.token, AUTH_SESSION_TTL_SECS);
    Ok((StatusCode::CREATED, resp_headers, Json(body)))
}

pub async fn login_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<LoginPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let email = validate_email(&payload.email)?;
    if payload.password.is_empty() || payload.password.len() > 72 {
        return Err(ApiError::unauthorized("Email atau kata sandi tidak sesuai."));
    }

    let Some(user) = state
        .db
        .get_user_by_email(&email)
        .map_err(|_| ApiError::internal("Gagal memeriksa akun. Silakan coba lagi."))?
    else {
        return Err(ApiError::unauthorized("Email atau kata sandi tidak sesuai."));
    };

    let matched = verify_password(payload.password, user.password_hash.clone())
        .await
        .map_err(|_| ApiError::internal("Gagal memverifikasi kata sandi."))?;

    if !matched {
        return Err(ApiError::unauthorized("Email atau kata sandi tidak sesuai."));
    }

    if let Some(old_token) = extract_cookie_token(&headers) {
        let old_sess_actor = format!("sess:{}", &old_token[..16.min(old_token.len())]);
        let _ = state.db.migrate_guest_actor_to_user(&old_sess_actor, &user.id);
        let _ = state.db.delete_session(&old_token);
    }
    if let Some(guest_actor) = extract_guest_client_actor(&headers) {
        let _ = state.db.migrate_guest_actor_to_user(&guest_actor, &user.id);
    }

    let session = state
        .db
        .create_session(Some(&user.id), AUTH_SESSION_TTL_SECS)
        .map_err(|_| ApiError::internal("Sesi masuk tidak dapat dibuat."))?;

    let actor_id = format!("user:{}", user.id);
    let body = build_session_response(&state.db, Some(&user.id), &actor_id, &session.csrf)?;

    let mut resp_headers = HeaderMap::new();
    attach_session_cookie(&mut resp_headers, &session.token, AUTH_SESSION_TTL_SECS);
    Ok((StatusCode::OK, resp_headers, Json(body)))
}

pub async fn logout_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    if let Some(old_token) = extract_cookie_token(&headers) {
        if let Ok(Some(sess)) = state.db.get_session(&old_token) {
            if headers.contains_key("x-csrf-token") || headers.contains_key("x-talentgage-csrf") {
                verify_csrf(&headers, &sess.csrf)?;
            }
            let _ = state.db.delete_session(&old_token);
        }
    }

    let new_sess = state
        .db
        .create_session(None, ANON_SESSION_TTL_SECS)
        .map_err(|_| ApiError::internal("Gagal membuat sesi baru setelah keluar."))?;
    let guest_actor = extract_guest_client_actor(&headers).unwrap_or_else(|| {
        format!(
            "sess:{}",
            &new_sess.token[..16.min(new_sess.token.len())]
        )
    });
    let body = build_session_response(&state.db, None, &guest_actor, &new_sess.csrf)?;

    let mut resp_headers = HeaderMap::new();
    attach_session_cookie(&mut resp_headers, &new_sess.token, ANON_SESSION_TTL_SECS);
    Ok((StatusCode::OK, resp_headers, Json(body)))
}

pub async fn delete_account_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk terlebih dahulu untuk menghapus akun.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let _ = state.db.delete_session(&token);
    state
        .db
        .delete_user(&uid)
        .map_err(|_| ApiError::internal("Gagal menghapus data akun."))?;

    let new_sess = state
        .db
        .create_session(None, ANON_SESSION_TTL_SECS)
        .map_err(|_| ApiError::internal("Gagal mengatur ulang sesi."))?;
    let guest_actor = extract_guest_client_actor(&headers).unwrap_or_else(|| {
        format!(
            "sess:{}",
            &new_sess.token[..16.min(new_sess.token.len())]
        )
    });
    let body = build_session_response(&state.db, None, &guest_actor, &new_sess.csrf)?;

    let mut resp_headers = HeaderMap::new();
    attach_session_cookie(&mut resp_headers, &new_sess.token, ANON_SESSION_TTL_SECS);
    Ok((StatusCode::OK, resp_headers, Json(body)))
}

pub async fn save_profile_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<FullProfile>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk ke akun terlebih dahulu untuk menyimpan profil.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let cleaned = sanitize_profile(payload)?;
    state
        .db
        .save_profile(&uid, &cleaned)
        .map_err(|_| ApiError::internal("Profil belum dapat disimpan. Silakan coba lagi."))?;

    let body = build_session_response(&state.db, Some(&uid), &actor_id, &csrf)?;
    Ok((StatusCode::OK, Json(body)))
}

pub async fn toggle_saved_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ToggleSavedPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk ke akun terlebih dahulu untuk menyimpan lowongan.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let job_id = payload.job_id.trim();
    if job_id.is_empty() || job_id.len() > 128 || job_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Identitas lowongan tidak valid."));
    }

    let (saved, _ids) = state
        .db
        .toggle_saved_job(&uid, job_id)
        .map_err(|_| ApiError::internal("Gagal memperbarui daftar lowongan tersimpan."))?;

    let event = UserEventInput {
        event_type: if saved {
            "save".to_string()
        } else {
            "unsave".to_string()
        },
        job_id: Some(job_id.to_string()),
        ..Default::default()
    };
    let _ = state.db.record_event(&actor_id, &event);

    let body = build_session_response(&state.db, Some(&uid), &actor_id, &csrf)?;
    Ok((StatusCode::OK, Json(body)))
}
