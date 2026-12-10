use std::net::IpAddr;
use std::time::Instant;

use axum::body::Bytes;
use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::Utc;
use regex::Regex;
use serde::{Deserialize, Serialize};
use url::Url;

use crate::auth::{extract_actor_ids, verify_csrf, ApiError};
use crate::crypto::{decrypt_secret, encrypt_secret, generate_pkce_pair, mask_key};
use crate::models::{
    AiConnectionRecord, AiConnectionSummary, AiCvResponse, AiMatchResponse, AiPreset, AppState,
    CompanyRecord, FullProfile, JobRecord, MatchBreakdown, PkceStateRecord,
};
use crate::r_bridge::compute_match_breakdown;

#[derive(Debug, Clone)]
pub struct ResolvedAiCreds {
    pub provider: String,
    pub base_url: String,
    pub model: String,
    pub api_key: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfigGetResponse {
    pub presets: Vec<AiPreset>,
    pub connection: Option<AiConnectionSummary>,
    pub env_configured: bool,
    pub ai_configured: bool,
    #[serde(rename = "openrouterOAuth")]
    pub openrouter_oauth: bool,
    #[serde(rename = "openaiOAuth")]
    pub openai_oauth: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAiConfigPayload {
    pub provider: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub api_key: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAiConfigResponse {
    pub connection: AiConnectionSummary,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteAiConfigResponse {
    pub ok: bool,
    pub connection: Option<AiConnectionSummary>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TestAiPayload {
    pub provider: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub api_key: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestAiResponse {
    pub ok: bool,
    pub message: String,
    pub latency_ms: u64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OpenRouterStartQuery {
    #[serde(alias = "callback_url")]
    pub callback_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenRouterStartResponse {
    pub auth_url: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenRouterExchangePayload {
    pub code: String,
    #[serde(default)]
    pub state: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMatchPayload {
    #[serde(alias = "job_id")]
    pub job_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCvPayload {
    pub text: String,
}

#[derive(Debug, Serialize)]
struct ChatCompletionRequest {
    model: String,
    messages: Vec<ChatMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f32>,
}

#[derive(Debug, Serialize, Deserialize)]
struct ChatMessage {
    role: String,
    content: String,
}

#[derive(Debug, Deserialize)]
struct ChatCompletionResponse {
    #[serde(default)]
    choices: Vec<ChatChoice>,
}

#[derive(Debug, Deserialize)]
struct ChatChoice {
    message: Option<ChatMessageContent>,
}

#[derive(Debug, Deserialize)]
struct ChatMessageContent {
    content: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OpenRouterKeyExchangeResponse {
    key: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmMatchJson {
    #[serde(default)]
    summary: String,
    #[serde(default)]
    strengths: Vec<String>,
    #[serde(default)]
    gaps: Vec<String>,
    #[serde(default)]
    action_items: Vec<String>,
    #[serde(default)]
    cover_letter_draft: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct LlmCvJson {
    summary: String,
    extracted_skills: Vec<String>,
    roles: Vec<String>,
    skills: Vec<String>,
    experience: String,
    experience_years: Option<u32>,
    education: String,
    education_status: String,
    institution: String,
    major: String,
    semester_or_grad_year: String,
    gpa: String,
    certifications: Vec<String>,
    bio: String,
}

pub fn ai_presets() -> Vec<AiPreset> {
    vec![
        AiPreset {
            id: "openrouter".to_string(),
            label: "OpenRouter".to_string(),
            base_url: "https://openrouter.ai/api/v1".to_string(),
            default_model: "google/gemini-2.5-flash".to_string(),
            models: vec![
                "google/gemini-2.5-flash".to_string(),
                "openai/gpt-4o-mini".to_string(),
                "deepseek/deepseek-chat-v3-0324:free".to_string(),
                "meta-llama/llama-3.3-70b-instruct:free".to_string(),
            ],
            requires_key: true,
            docs_url: "https://openrouter.ai/keys".to_string(),
            help_text: "Hubungkan cepat lewat 1-klik OAuth OpenRouter atau masukkan API key secara manual.".to_string(),
        },
        AiPreset {
            id: "openai".to_string(),
            label: "OpenAI".to_string(),
            base_url: "https://api.openai.com/v1".to_string(),
            default_model: "gpt-4o-mini".to_string(),
            models: vec![
                "gpt-4o-mini".to_string(),
                "gpt-4o".to_string(),
                "gpt-4.1-mini".to_string(),
            ],
            requires_key: true,
            docs_url: "https://platform.openai.com/api-keys".to_string(),
            help_text: "Masukkan API key OpenAI dari dashboard OpenAI Platform.".to_string(),
        },
        AiPreset {
            id: "gemini".to_string(),
            label: "Google Gemini".to_string(),
            base_url: "https://generativelanguage.googleapis.com/v1beta/openai".to_string(),
            default_model: "gemini-2.5-flash".to_string(),
            models: vec![
                "gemini-2.5-flash".to_string(),
                "gemini-2.5-pro".to_string(),
                "gemini-2.0-flash".to_string(),
            ],
            requires_key: true,
            docs_url: "https://aistudio.google.com/apikey".to_string(),
            help_text: "Gunakan Gemini API Key dari Google AI Studio (tersedia paket gratis).".to_string(),
        },
        AiPreset {
            id: "groq".to_string(),
            label: "Groq".to_string(),
            base_url: "https://api.groq.com/openai/v1".to_string(),
            default_model: "llama-3.3-70b-versatile".to_string(),
            models: vec![
                "llama-3.3-70b-versatile".to_string(),
                "llama-3.1-8b-instant".to_string(),
            ],
            requires_key: true,
            docs_url: "https://console.groq.com/keys".to_string(),
            help_text: "Gunakan API key Groq untuk inferensi model terbuka berkecepatan tinggi.".to_string(),
        },
        AiPreset {
            id: "deepseek".to_string(),
            label: "DeepSeek".to_string(),
            base_url: "https://api.deepseek.com/v1".to_string(),
            default_model: "deepseek-chat".to_string(),
            models: vec![
                "deepseek-chat".to_string(),
                "deepseek-reasoner".to_string(),
            ],
            requires_key: true,
            docs_url: "https://platform.deepseek.com/api_keys".to_string(),
            help_text: "Masukkan API key DeepSeek dari platform resmi DeepSeek.".to_string(),
        },
        AiPreset {
            id: "ollama".to_string(),
            label: "Ollama (Lokal)".to_string(),
            base_url: "http://127.0.0.1:11434/v1".to_string(),
            default_model: "llama3.2".to_string(),
            models: vec![
                "llama3.2".to_string(),
                "qwen2.5".to_string(),
                "mistral".to_string(),
            ],
            requires_key: false,
            docs_url: "https://ollama.com/".to_string(),
            help_text: "Jalankan model AI secara lokal lewat Ollama tanpa mengirim data keluar perangkat.".to_string(),
        },
        AiPreset {
            id: "custom".to_string(),
            label: "Custom Router / Endpoint".to_string(),
            base_url: String::new(),
            default_model: String::new(),
            models: Vec::new(),
            requires_key: false,
            docs_url: String::new(),
            help_text: "Gunakan endpoint kompatibel OpenAI lain berbasis HTTPS atau layanan lokal di komputer Anda.".to_string(),
        },
    ]
}

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
                || v4.octets()[0] == 100 && (v4.octets()[1] & 0b1100_0000) == 64
        }
        IpAddr::V6(v6) => {
            let seg0 = v6.segments()[0];
            let is_ula = (seg0 & 0xfe00) == 0xfc00;
            let is_link_local = (seg0 & 0xffc0) == 0xfe80;
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || is_ula
                || is_link_local
        }
    }
}

pub fn validate_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Alamat endpoint AI wajib diisi.".to_string());
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err("Alamat endpoint AI mengandung karakter yang tidak valid.".to_string());
    }

    let parsed = Url::parse(trimmed)
        .map_err(|_| "Format alamat endpoint AI tidak valid. Gunakan URL lengkap dengan https://.".to_string())?;

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Alamat endpoint AI tidak boleh menyertakan kredensial di dalam URL.".to_string());
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| "Alamat endpoint AI harus mencantumkan host yang valid.".to_string())?
        .to_lowercase();

    if host == "169.254.169.254" || host == "0.0.0.0" || host == "[::]" || host == "::" {
        return Err("Alamat endpoint AI tersebut tidak diizinkan demi keamanan.".to_string());
    }

    match parsed.scheme() {
        "http" => {
            if host != "127.0.0.1" && host != "localhost" {
                return Err(
                    "Endpoint HTTP hanya diizinkan untuk host lokal 127.0.0.1 atau localhost. Gunakan HTTPS untuk host publik."
                        .to_string(),
                );
            }
        }
        "https" => {
            if host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1" {
                return Err("Gunakan skema http:// untuk endpoint lokal.".to_string());
            }
            if let Ok(ip) = host.trim_matches(['[', ']']).parse::<IpAddr>() {
                if is_disallowed_ip(ip) {
                    return Err("Alamat IP privat atau internal tidak diizinkan sebagai endpoint AI.".to_string());
                }
            }
            if host.ends_with(".local") || host.ends_with(".internal") {
                return Err("Host internal tidak diizinkan sebagai endpoint HTTPS publik.".to_string());
            }
        }
        _ => {
            return Err("Skema alamat endpoint AI harus menggunakan https:// atau http:// untuk lokal.".to_string());
        }
    }

    Ok(trimmed.trim_end_matches('/').to_string())
}

pub fn validate_callback_url_with_tunnel(
    raw: &str,
    allow_tunnel: bool,
    public_hosts: &[String],
) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control()) {
        return Err("Alamat callback OAuth tidak valid.".to_string());
    }
    let parsed = Url::parse(trimmed)
        .map_err(|_| "Format alamat callback OAuth tidak valid.".to_string())?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Alamat callback OAuth tidak boleh mengandung kredensial.".to_string());
    }
    let host = parsed.host_str().unwrap_or("").to_lowercase();
    if host.is_empty() {
        return Err("Alamat callback OAuth harus mencantumkan host yang valid.".to_string());
    }
    if parsed.scheme() == "http" {
        if host != "localhost" && host != "127.0.0.1" {
            return Err("Alamat callback OAuth hanya boleh mengarah ke localhost atau 127.0.0.1.".to_string());
        }
        if parsed.port().is_none() {
            return Err("Alamat callback OAuth harus menyertakan nomor port lokal.".to_string());
        }
        return Ok(parsed.to_string());
    }
    if parsed.scheme() == "https" && allow_tunnel {
        if let Ok(ip) = host.trim_matches(['[', ']']).parse::<IpAddr>() {
            if is_disallowed_ip(ip) {
                return Err("Alamat IP internal tidak diizinkan sebagai callback OAuth.".to_string());
            }
        }
        let trusted_suffix = host.ends_with(".trycloudflare.com")
            || host.ends_with(".ts.net")
            || host.ends_with(".ngrok-free.app")
            || host.ends_with(".ngrok-free.dev");
        let explicit_host = public_hosts
            .iter()
            .any(|allowed| allowed.eq_ignore_ascii_case(&host));
        if trusted_suffix || explicit_host {
            return Ok(parsed.to_string());
        }
    }
    Err("Alamat callback OAuth harus menggunakan http://localhost atau http://127.0.0.1.".to_string())
}

pub fn validate_local_callback_url(raw: &str) -> Result<String, String> {
    let allow_flag = std::env::var("TALENTGAGE_ALLOW_TUNNEL")
        .map(|v| {
            let t = v.trim();
            t == "1" || t.eq_ignore_ascii_case("true")
        })
        .unwrap_or(false);
    let public_hosts: Vec<String> = std::env::var("TALENTGAGE_PUBLIC_HOSTS")
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_lowercase())
        .collect();
    validate_callback_url_with_tunnel(raw, allow_flag || !public_hosts.is_empty(), &public_hosts)
}

pub fn resolve_owner_key(user_id: Option<&str>, actor_id: &str) -> String {
    if let Some(uid) = user_id {
        format!("user:{}", uid)
    } else {
        actor_id.to_string()
    }
}

fn summarize_connection(record: &AiConnectionRecord) -> AiConnectionSummary {
    AiConnectionSummary {
        provider: record.provider.clone(),
        base_url: record.base_url.clone(),
        model: record.model.clone(),
        key_hint: record.key_hint.clone(),
        connected: true,
        auth_mode: record.auth_mode.clone(),
    }
}

pub fn env_ai_configured_with<F>(get_env: F) -> bool
where
    F: Fn(&str) -> Option<String>,
{
    let direct_keys = [
        "OPENROUTER_API_KEY",
        "OPENAI_API_KEY",
        "GEMINI_API_KEY",
        "GROQ_API_KEY",
        "DEEPSEEK_API_KEY",
        "OLLAMA_MODEL",
    ];
    if direct_keys.iter().any(|key| {
        get_env(key)
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
    }) {
        return true;
    }

    let has_custom_base = get_env("AI_BASE_URL")
        .and_then(|u| validate_base_url(&u).ok())
        .is_some();
    let has_custom_model = get_env("AI_MODEL")
        .map(|m| !m.trim().is_empty())
        .unwrap_or(false);
    has_custom_base && has_custom_model
}

pub fn env_ai_configured() -> bool {
    env_ai_configured_with(|k| std::env::var(k).ok())
}

pub fn resolve_ai_credentials_with<F>(
    state: &AppState,
    owner_key: &str,
    get_env: F,
) -> Option<ResolvedAiCreds>
where
    F: Fn(&str) -> Option<String>,
{
    if let Ok(Some(conn)) = state.db.get_ai_connection(owner_key) {
        if conn.encrypted_key.trim().is_empty() {
            return Some(ResolvedAiCreds {
                provider: conn.provider,
                base_url: conn.base_url,
                model: conn.model,
                api_key: String::new(),
            });
        }
        if let Ok(decrypted) = decrypt_secret(&state.master_key, &conn.encrypted_key) {
            return Some(ResolvedAiCreds {
                provider: conn.provider,
                base_url: conn.base_url,
                model: conn.model,
                api_key: decrypted,
            });
        }
    }

    if let Some(trimmed) = get_env("OPENROUTER_API_KEY").map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        let model = get_env("OPENROUTER_MODEL")
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| "google/gemini-2.5-flash".to_string());
        return Some(ResolvedAiCreds {
            provider: "openrouter".to_string(),
            base_url: "https://openrouter.ai/api/v1".to_string(),
            model,
            api_key: trimmed,
        });
    }

    if let Some(trimmed) = get_env("OPENAI_API_KEY").map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        let base_url = get_env("OPENAI_BASE_URL")
            .and_then(|u| validate_base_url(&u).ok())
            .unwrap_or_else(|| "https://api.openai.com/v1".to_string());
        let model = get_env("OPENAI_MODEL")
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| "gpt-4o-mini".to_string());
        return Some(ResolvedAiCreds {
            provider: "openai".to_string(),
            base_url,
            model,
            api_key: trimmed,
        });
    }

    if let Some(trimmed) = get_env("GEMINI_API_KEY").map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        let model = get_env("GEMINI_MODEL")
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| "gemini-2.5-flash".to_string());
        return Some(ResolvedAiCreds {
            provider: "gemini".to_string(),
            base_url: "https://generativelanguage.googleapis.com/v1beta/openai".to_string(),
            model,
            api_key: trimmed,
        });
    }

    if let Some(trimmed) = get_env("GROQ_API_KEY").map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        let model = get_env("GROQ_MODEL")
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| "llama-3.3-70b-versatile".to_string());
        return Some(ResolvedAiCreds {
            provider: "groq".to_string(),
            base_url: "https://api.groq.com/openai/v1".to_string(),
            model,
            api_key: trimmed,
        });
    }

    if let Some(trimmed) = get_env("DEEPSEEK_API_KEY").map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        let model = get_env("DEEPSEEK_MODEL")
            .filter(|m| !m.trim().is_empty())
            .unwrap_or_else(|| "deepseek-chat".to_string());
        return Some(ResolvedAiCreds {
            provider: "deepseek".to_string(),
            base_url: "https://api.deepseek.com/v1".to_string(),
            model,
            api_key: trimmed,
        });
    }

    if let (Some(base_url), Some(model)) = (
        get_env("AI_BASE_URL").and_then(|u| validate_base_url(&u).ok()),
        get_env("AI_MODEL").map(|m| m.trim().to_string()).filter(|m| !m.is_empty()),
    ) {
        let api_key = get_env("AI_API_KEY").map(|k| k.trim().to_string()).unwrap_or_default();
        return Some(ResolvedAiCreds {
            provider: "custom".to_string(),
            base_url,
            model,
            api_key,
        });
    }

    if let Some(model) = get_env("OLLAMA_MODEL").map(|m| m.trim().to_string()).filter(|m| !m.is_empty()) {
        let base_url = get_env("OLLAMA_BASE_URL")
            .and_then(|u| validate_base_url(&u).ok())
            .unwrap_or_else(|| "http://127.0.0.1:11434/v1".to_string());
        return Some(ResolvedAiCreds {
            provider: "ollama".to_string(),
            base_url,
            model,
            api_key: String::new(),
        });
    }

    None
}

pub fn resolve_ai_credentials(state: &AppState, owner_key: &str) -> Option<ResolvedAiCreds> {
    resolve_ai_credentials_with(state, owner_key, |k| std::env::var(k).ok())
}

async fn call_chat_completion(
    state: &AppState,
    creds: &ResolvedAiCreds,
    messages: Vec<ChatMessage>,
    max_tokens: u32,
    temperature: f32,
) -> Result<String, String> {
    let endpoint = format!("{}/chat/completions", creds.base_url.trim_end_matches('/'));
    let payload = ChatCompletionRequest {
        model: creds.model.clone(),
        messages,
        max_tokens: Some(max_tokens),
        temperature: Some(temperature),
    };

    let mut req = state
        .http
        .post(&endpoint)
        .timeout(std::time::Duration::from_secs(20))
        .json(&payload);

    if !creds.api_key.trim().is_empty() {
        req = req.bearer_auth(creds.api_key.trim());
    }
    if creds.provider == "openrouter" {
        req = req
            .header("HTTP-Referer", format!("http://127.0.0.1:{}", state.port))
            .header("X-Title", "TalentGage");
    }

    let resp = req
        .send()
        .await
        .map_err(|_| "Gagal menghubungi layanan AI.".to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Layanan AI mengembalikan status {}.", resp.status().as_u16()));
    }

    let body: ChatCompletionResponse = resp
        .json()
        .await
        .map_err(|_| "Respons layanan AI tidak dapat dibaca.".to_string())?;

    body.choices
        .into_iter()
        .filter_map(|c| c.message.and_then(|m| m.content))
        .find(|s| !s.trim().is_empty())
        .ok_or_else(|| "Respons layanan AI kosong.".to_string())
}

pub async fn get_config_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);

    let connection = state
        .db
        .get_ai_connection(&owner_key)
        .map_err(|_| ApiError::internal("Konfigurasi AI belum dapat dimuat."))?
        .as_ref()
        .map(summarize_connection);

    let openai_oauth = std::env::var("OPENAI_OAUTH_CLIENT_ID")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);

    let env_configured = env_ai_configured();
    let ai_configured = env_configured || connection.is_some();

    Ok((
        StatusCode::OK,
        Json(AiConfigGetResponse {
            presets: ai_presets(),
            connection,
            env_configured,
            ai_configured,
            openrouter_oauth: true,
            openai_oauth,
        }),
    ))
}

pub async fn save_config_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<SaveAiConfigPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    verify_csrf(&headers, &csrf)?;

    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);
    let provider_id = payload.provider.trim().to_lowercase();
    if provider_id.is_empty() || provider_id.len() > 40 || provider_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Penyedia AI tidak valid."));
    }

    let presets = ai_presets();
    let preset = presets.iter().find(|p| p.id == provider_id);

    let raw_base = if payload.base_url.trim().is_empty() {
        preset.map(|p| p.base_url.clone()).unwrap_or_default()
    } else {
        payload.base_url.clone()
    };
    let base_url = validate_base_url(&raw_base).map_err(ApiError::bad_request)?;

    let model = if payload.model.trim().is_empty() {
        preset.map(|p| p.default_model.clone()).unwrap_or_default()
    } else {
        payload.model.trim().to_string()
    };
    if model.is_empty() || model.len() > 160 || model.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Nama model AI wajib diisi dengan format yang benar."));
    }

    let api_key_clean = payload.api_key.trim();
    if api_key_clean.chars().any(|c| c.is_control()) || api_key_clean.len() > 512 {
        return Err(ApiError::bad_request("Format API key tidak valid."));
    }

    let existing = state
        .db
        .get_ai_connection(&owner_key)
        .map_err(|_| ApiError::internal("Gagal membaca konfigurasi AI sebelumnya."))?;

    let requires_key = preset.map(|p| p.requires_key).unwrap_or(false);

    let (encrypted_key, key_hint, auth_mode) = if !api_key_clean.is_empty() {
        let encrypted = encrypt_secret(&state.master_key, api_key_clean)
            .map_err(|_| ApiError::internal("Gagal mengenkripsi API key."))?;
        (encrypted, mask_key(api_key_clean), "api_key".to_string())
    } else if let Some(prev) = existing.as_ref().filter(|p| !p.encrypted_key.is_empty()) {
        (
            prev.encrypted_key.clone(),
            prev.key_hint.clone(),
            prev.auth_mode.clone(),
        )
    } else if !requires_key {
        (String::new(), "Lokal".to_string(), "local".to_string())
    } else {
        return Err(ApiError::bad_request(
            "API key wajib diisi untuk penyedia AI yang dipilih.",
        ));
    };

    let record = AiConnectionRecord {
        owner_key,
        provider: provider_id,
        base_url,
        model,
        encrypted_key,
        key_hint,
        auth_mode,
        updated_at: Utc::now().to_rfc3339(),
    };

    state
        .db
        .save_ai_connection(&record)
        .map_err(|_| ApiError::internal("Gagal menyimpan konfigurasi AI."))?;

    Ok((
        StatusCode::OK,
        Json(SaveAiConfigResponse {
            connection: summarize_connection(&record),
        }),
    ))
}

pub async fn delete_config_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    verify_csrf(&headers, &csrf)?;

    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);
    state
        .db
        .delete_ai_connection(&owner_key)
        .map_err(|_| ApiError::internal("Gagal menghapus konfigurasi AI."))?;

    Ok((
        StatusCode::OK,
        Json(DeleteAiConfigResponse {
            ok: true,
            connection: None,
        }),
    ))
}

pub async fn test_config_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    verify_csrf(&headers, &csrf)?;

    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);
    let payload: TestAiPayload = if body.is_empty() {
        TestAiPayload::default()
    } else {
        serde_json::from_slice(&body)
            .map_err(|_| ApiError::bad_request("Format permintaan uji koneksi AI tidak valid."))?
    };

    let creds = if payload.base_url.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false)
        || payload.api_key.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false)
    {
        let fallback = resolve_ai_credentials(&state, &owner_key);
        let provider = payload
            .provider
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase)
            .or_else(|| fallback.as_ref().map(|f| f.provider.clone()))
            .unwrap_or_else(|| "custom".to_string());
        let raw_base = payload
            .base_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| {
                ai_presets()
                    .into_iter()
                    .find(|p| p.id == provider)
                    .map(|p| p.base_url)
                    .filter(|u| !u.is_empty())
            })
            .or_else(|| fallback.as_ref().map(|f| f.base_url.clone()))
            .unwrap_or_default();
        let base_url = validate_base_url(&raw_base).map_err(ApiError::bad_request)?;
        let model = payload
            .model
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| {
                ai_presets()
                    .into_iter()
                    .find(|p| p.id == provider)
                    .map(|p| p.default_model)
                    .filter(|m| !m.is_empty())
            })
            .or_else(|| fallback.as_ref().map(|f| f.model.clone()))
            .unwrap_or_else(|| "gpt-4o-mini".to_string());
        let api_key = payload
            .api_key
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| fallback.map(|f| f.api_key))
            .unwrap_or_default();

        ResolvedAiCreds {
            provider,
            base_url,
            model,
            api_key,
        }
    } else if let Some(resolved) = resolve_ai_credentials(&state, &owner_key) {
        resolved
    } else {
        return Ok((
            StatusCode::OK,
            Json(TestAiResponse {
                ok: false,
                message: "Belum ada koneksi AI yang terpasang. Simpan pengaturan terlebih dahulu.".to_string(),
                latency_ms: 0,
            }),
        ));
    };

    let started = Instant::now();
    let result = call_chat_completion(
        &state,
        &creds,
        vec![ChatMessage {
            role: "user".to_string(),
            content: "Balas OK".to_string(),
        }],
        8,
        0.0,
    )
    .await;
    let latency_ms = started.elapsed().as_millis() as u64;

    let resp = match result {
        Ok(_) => TestAiResponse {
            ok: true,
            message: format!("Koneksi {} dengan model {} aktif dan merespons.", creds.provider, creds.model),
            latency_ms,
        },
        Err(_) => TestAiResponse {
            ok: false,
            message: "Koneksi AI belum merespons. Periksa kembali API key, nama model, atau endpoint.".to_string(),
            latency_ms,
        },
    };

    Ok((StatusCode::OK, Json(resp)))
}

pub fn build_openrouter_auth_url(callback_url: &str, code_challenge: &str) -> Result<String, String> {
    let valid_cb = validate_local_callback_url(callback_url)?;
    let mut url = Url::parse("https://openrouter.ai/auth")
        .map_err(|_| "Gagal menyusun alamat otorisasi OpenRouter.".to_string())?;
    url.query_pairs_mut()
        .append_pair("callback_url", &valid_cb)
        .append_pair("code_challenge", code_challenge)
        .append_pair("code_challenge_method", "S256");
    Ok(url.to_string())
}

pub async fn openrouter_start_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<OpenRouterStartQuery>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);

    let default_cb = format!("http://localhost:{}/", state.port);
    let raw_cb = query
        .callback_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&default_cb);

    let callback_url = validate_local_callback_url(raw_cb).map_err(ApiError::bad_request)?;
    let (code_verifier, code_challenge) = generate_pkce_pair();
    let auth_url =
        build_openrouter_auth_url(&callback_url, &code_challenge).map_err(ApiError::bad_request)?;

    let pkce = PkceStateRecord {
        state_key: format!("openrouter:{}", owner_key),
        owner_key,
        code_verifier,
        callback_url,
        expires_at: Utc::now().timestamp() + 600,
    };

    state
        .db
        .save_pkce_state(&pkce)
        .map_err(|_| ApiError::internal("Gagal menyiapkan sesi otorisasi OpenRouter."))?;

    Ok((StatusCode::OK, Json(OpenRouterStartResponse { auth_url })))
}

pub async fn openrouter_exchange_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<OpenRouterExchangePayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    verify_csrf(&headers, &csrf)?;

    let code = payload.code.trim();
    if code.is_empty() || code.len() > 512 || code.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Kode otorisasi OpenRouter tidak valid."));
    }

    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);
    let state_key = payload
        .state
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("openrouter:{}", owner_key));

    let pkce = state
        .db
        .take_pkce_state(&state_key)
        .map_err(|_| ApiError::internal("Gagal memverifikasi sesi otorisasi OpenRouter."))?
        .ok_or_else(|| {
            ApiError::bad_request(
                "Sesi otorisasi OpenRouter telah kedaluwarsa. Mulai ulang koneksi OpenRouter.",
            )
        })?;

    if pkce.owner_key != owner_key {
        return Err(ApiError::forbidden(
            "Sesi otorisasi OpenRouter tidak cocok dengan akun aktif.",
        ));
    }

    let exchange_body = serde_json::json!({
        "code": code,
        "code_verifier": pkce.code_verifier,
        "code_challenge_method": "S256"
    });

    let resp = state
        .http
        .post("https://openrouter.ai/api/v1/auth/keys")
        .timeout(std::time::Duration::from_secs(15))
        .json(&exchange_body)
        .send()
        .await
        .map_err(|_| {
            ApiError::new(
                StatusCode::BAD_GATEWAY,
                "OPENROUTER_UNREACHABLE",
                "Gagal menghubungi OpenRouter untuk menukar kode otorisasi.",
            )
        })?;

    if !resp.status().is_success() {
        return Err(ApiError::bad_request(
            "OpenRouter menolak kode otorisasi. Silakan ulangi proses koneksi.",
        ));
    }

    let parsed: OpenRouterKeyExchangeResponse = resp.json().await.map_err(|_| {
        ApiError::new(
            StatusCode::BAD_GATEWAY,
            "OPENROUTER_INVALID_RESPONSE",
            "Respons kunci dari OpenRouter tidak dapat dibaca.",
        )
    })?;

    let api_key = parsed
        .key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            ApiError::bad_request("OpenRouter tidak mengembalikan API key yang valid.")
        })?;

    let encrypted_key = encrypt_secret(&state.master_key, api_key)
        .map_err(|_| ApiError::internal("Gagal mengenkripsi kredensial OpenRouter."))?;

    let record = AiConnectionRecord {
        owner_key,
        provider: "openrouter".to_string(),
        base_url: "https://openrouter.ai/api/v1".to_string(),
        model: "google/gemini-2.5-flash".to_string(),
        encrypted_key,
        key_hint: mask_key(api_key),
        auth_mode: "openrouter_oauth".to_string(),
        updated_at: Utc::now().to_rfc3339(),
    };

    state
        .db
        .save_ai_connection(&record)
        .map_err(|_| ApiError::internal("Gagal menyimpan koneksi OpenRouter."))?;

    Ok((
        StatusCode::OK,
        Json(SaveAiConfigResponse {
            connection: summarize_connection(&record),
        }),
    ))
}

fn strip_json_fence(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("```json") {
        rest.trim().strip_suffix("```").unwrap_or(rest).trim()
    } else if let Some(rest) = trimmed.strip_prefix("```") {
        rest.trim().strip_suffix("```").unwrap_or(rest).trim()
    } else {
        trimmed
    }
}

fn sanitize_ai_text(raw: &str) -> String {
    raw.replace('\u{2014}', ": ").trim().to_string()
}

fn build_local_match_response(
    job: &JobRecord,
    company: &CompanyRecord,
    profile: Option<&FullProfile>,
    breakdown: &MatchBreakdown,
) -> AiMatchResponse {
    let mut strengths = Vec::new();
    if !breakdown.matched_skills.is_empty() {
        strengths.push(format!(
            "Menguasai keterampilan utama posisi ini: {}.",
            breakdown
                .matched_skills
                .iter()
                .take(5)
                .cloned()
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    if breakdown.education_score >= 90 {
        strengths.push(format!(
            "Kualifikasi pendidikan memenuhi syarat minimum {} untuk posisi {}.",
            if job.education.is_empty() {
                "yang diminta"
            } else {
                &job.education
            },
            job.title
        ));
    }
    if breakdown.experience_score >= 85 {
        strengths.push(format!(
            "Rentang pengalaman Anda selaras dengan kebutuhan {}.",
            if job.experience.is_empty() {
                "posisi ini"
            } else {
                &job.experience
            }
        ));
    }
    if breakdown.location_score >= 95 {
        strengths.push(format!(
            "Lokasi kerja di {} atau mode kerja {} cocok dengan preferensi Anda.",
            job.city,
            if job.work_mode.is_empty() {
                "yang tersedia"
            } else {
                &job.work_mode
            }
        ));
    }
    if breakdown.major_match {
        strengths.push(format!(
            "Latar belakang jurusan relevan dengan bidang {} di {}.",
            company.sector, company.name
        ));
    }
    if strengths.is_empty() {
        strengths.push(format!(
            "Posisi {} di {} terbuka untuk kandidat dengan kesiapan belajar cepat pada sektor {}.",
            job.title, company.name, company.sector
        ));
    }

    let mut gaps = Vec::new();
    if !breakdown.missing_skills.is_empty() {
        gaps.push(format!(
            "Keterampilan yang perlu diperkuat atau ditonjolkan: {}.",
            breakdown
                .missing_skills
                .iter()
                .take(5)
                .cloned()
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    if breakdown.education_score < 75 {
        gaps.push(format!(
            "Periksa syarat pendidikan posisi ({}) dan tunjukkan pengalaman praktis atau sertifikasi pendukung.",
            job.education
        ));
    }
    if breakdown.experience_score < 76 {
        gaps.push(format!(
            "Pengalaman kerja masih di bawah ekspektasi {}. Tonjolkan proyek relevan atau magang.",
            job.experience
        ));
    }
    if breakdown.location_score < 70 {
        gaps.push(format!(
            "Lokasi kerja berada di {} sementara preferensi wilayah profil berbeda.",
            job.city
        ));
    }
    if gaps.is_empty() {
        gaps.push("Tidak ada kesenjangan krusial yang terdeteksi; pastikan portofolio terbaru siap ditinjau.".to_string());
    }

    let mut action_items = Vec::new();
    if let Some(first_missing) = breakdown.missing_skills.first() {
        action_items.push(format!(
            "Siapkan contoh nyata atau proyek singkat yang menunjukkan pemahaman tentang {}.",
            first_missing
        ));
    }
    action_items.push(format!(
        "Sesuaikan ringkasan CV dengan tugas utama {} di {}.",
        job.title, company.name
    ));
    if !job.skills_required.is_empty() {
        action_items.push(format!(
            "Cantumkan hasil terukur terkait {} pada bagian pengalaman atau proyek di CV.",
            job.skills_required
                .iter()
                .take(3)
                .cloned()
                .collect::<Vec<_>>()
                .join(", ")
        ));
    } else {
        action_items.push("Pelajari profil perusahaan dan produk utama sebelum mengirim lamaran.".to_string());
    }

    let summary = if profile.is_some() {
        format!(
            "Kecocokan Anda untuk posisi {} di {} berada di angka {}%. {}",
            job.title,
            company.name,
            breakdown.overall,
            breakdown
                .reasons
                .first()
                .cloned()
                .unwrap_or_else(|| "Profil Anda memiliki dasar yang baik untuk melamar.".to_string())
        )
    } else {
        format!(
            "Analisis awal untuk posisi {} di {} ({}). Lengkapi profil keterampilan dan wilayah Anda agar penilaian kecocokan semakin akurat.",
            job.title, company.name, job.city
        )
    };

    let skill_phrase = if !breakdown.matched_skills.is_empty() {
        breakdown
            .matched_skills
            .iter()
            .take(3)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ")
    } else if let Some(prof) = profile.filter(|p| !p.skills.is_empty()) {
        prof.skills
            .iter()
            .take(3)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ")
    } else {
        "kemampuan analisis dan eksekusi tugas".to_string()
    };

    let cover_letter_draft = format!(
        "Yth. Tim Rekrutmen {},\n\nSaya tertarik melamar posisi {} di {}. Dengan latar belakang dan penguasaan pada {}, saya siap berkontribusi untuk mendukung target tim secara terstruktur dan bertanggung jawab.\n\nSaya berharap dapat berdiskusi lebih lanjut mengenai bagaimana pengalaman saya dapat membantu operasional di {}. Terima kasih atas waktu dan pertimbangan Bapak/Ibu.",
        company.name, job.title, company.name, skill_phrase, company.name
    );

    AiMatchResponse {
        summary,
        strengths,
        gaps,
        action_items,
        cover_letter_draft: Some(cover_letter_draft),
        provider: "local-engine".to_string(),
        model: "talentgage-hybrid".to_string(),
    }
}

pub async fn ai_match_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<AiMatchPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let job_id = payload.job_id.trim();
    if job_id.is_empty() || job_id.len() > 128 || job_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Identitas lowongan tidak valid."));
    }

    let (user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);

    let Some((job, company)) = state
        .db
        .get_job_and_company(job_id)
        .map_err(|_| ApiError::internal("Gagal memuat detail lowongan."))?
    else {
        return Err(ApiError::not_found("Lowongan tidak ditemukan."));
    };

    let profile = user_id
        .as_deref()
        .and_then(|uid| state.db.get_profile(uid).ok().flatten());
    let breakdown =
        compute_match_breakdown(&job, &company, profile.as_ref(), &state.region_tpt);
    let fallback = build_local_match_response(&job, &company, profile.as_ref(), &breakdown);

    if let Some(creds) = resolve_ai_credentials(&state, &owner_key) {
        let profile_json = profile
            .as_ref()
            .and_then(|p| serde_json::to_string(p).ok())
            .unwrap_or_else(|| "null".to_string());
        let prompt = format!(
            "Analisis kecocokan kandidat dengan lowongan berikut dan balas HANYA JSON valid berbahasa Indonesia tanpa markdown fence atau karakter em-dash:\n\
            Format JSON: {{\"summary\":\"...\",\"strengths\":[\"...\"],\"gaps\":[\"...\"],\"actionItems\":[\"...\"],\"coverLetterDraft\":\"...\"}}\n\n\
            Lowongan: {} di {} ({}, sektor {})\n\
            Syarat pendidikan: {}, pengalaman: {}, mode: {}\n\
            Keterampilan dibutuhkan: {}\n\
            Deskripsi ringkas: {}\n\
            Skor kecocokan sistem: {}%\n\
            Profil kandidat: {}",
            job.title,
            company.name,
            job.city,
            company.sector,
            job.education,
            job.experience,
            job.work_mode,
            job.skills_required.join(", "),
            job.description.chars().take(600).collect::<String>(),
            breakdown.overall,
            profile_json.chars().take(1000).collect::<String>()
        );

        if let Ok(raw) = call_chat_completion(
            &state,
            &creds,
            vec![
                ChatMessage {
                    role: "system".to_string(),
                    content: "Kamu adalah penasihat karier praktis di Jawa Barat. Jawab ringkas, konkret, berbahasa Indonesia natural, hanya JSON valid.".to_string(),
                },
                ChatMessage {
                    role: "user".to_string(),
                    content: prompt,
                },
            ],
            700,
            0.3,
        )
        .await
        {
            if let Ok(parsed) = serde_json::from_str::<LlmMatchJson>(strip_json_fence(&raw)) {
                let summary = sanitize_ai_text(&parsed.summary);
                if !summary.is_empty() {
                    let strengths: Vec<String> = parsed
                        .strengths
                        .into_iter()
                        .map(|s| sanitize_ai_text(&s))
                        .filter(|s| !s.is_empty())
                        .take(5)
                        .collect();
                    let gaps: Vec<String> = parsed
                        .gaps
                        .into_iter()
                        .map(|s| sanitize_ai_text(&s))
                        .filter(|s| !s.is_empty())
                        .take(5)
                        .collect();
                    let action_items: Vec<String> = parsed
                        .action_items
                        .into_iter()
                        .map(|s| sanitize_ai_text(&s))
                        .filter(|s| !s.is_empty())
                        .take(5)
                        .collect();
                    let cover_letter_draft = parsed
                        .cover_letter_draft
                        .map(|s| sanitize_ai_text(&s))
                        .filter(|s| !s.is_empty())
                        .or(fallback.cover_letter_draft);

                    return Ok((
                        StatusCode::OK,
                        Json(AiMatchResponse {
                            summary,
                            strengths: if strengths.is_empty() {
                                fallback.strengths
                            } else {
                                strengths
                            },
                            gaps: if gaps.is_empty() { fallback.gaps } else { gaps },
                            action_items: if action_items.is_empty() {
                                fallback.action_items
                            } else {
                                action_items
                            },
                            cover_letter_draft,
                            provider: creds.provider,
                            model: creds.model,
                        }),
                    ));
                }
            }
        }
    }

    Ok((StatusCode::OK, Json(fallback)))
}

const SKILL_LEXICON: &[(&str, &str)] = &[
    ("microsoft excel", "Microsoft Excel"),
    ("excel", "Excel"),
    ("google sheets", "Google Sheets"),
    ("spreadsheet", "Spreadsheet"),
    ("sql", "SQL"),
    ("postgresql", "PostgreSQL"),
    ("mysql", "MySQL"),
    ("python", "Python"),
    ("r programming", "R"),
    ("power bi", "Power BI"),
    ("tableau", "Tableau"),
    ("looker", "Looker"),
    ("javascript", "JavaScript"),
    ("typescript", "TypeScript"),
    ("react", "React"),
    ("next.js", "Next.js"),
    ("node.js", "Node.js"),
    ("vue", "Vue.js"),
    ("rust", "Rust"),
    ("golang", "Go"),
    ("java", "Java"),
    ("spring boot", "Spring Boot"),
    ("php", "PHP"),
    ("laravel", "Laravel"),
    ("flutter", "Flutter"),
    ("kotlin", "Kotlin"),
    ("docker", "Docker"),
    ("kubernetes", "Kubernetes"),
    ("aws", "AWS"),
    ("gcp", "Google Cloud"),
    ("git", "Git"),
    ("figma", "Figma"),
    ("canva", "Canva"),
    ("photoshop", "Adobe Photoshop"),
    ("illustrator", "Adobe Illustrator"),
    ("coreldraw", "CorelDRAW"),
    ("ui/ux", "UI/UX Design"),
    ("autocad", "AutoCAD"),
    ("solidworks", "SolidWorks"),
    ("sap", "SAP"),
    ("erp", "ERP"),
    ("akuntansi", "Akuntansi"),
    ("accounting", "Akuntansi"),
    ("brevet", "Perpajakan"),
    ("perpajakan", "Perpajakan"),
    ("entri data", "Entri Data"),
    ("data entry", "Entri Data"),
    ("administrasi", "Administrasi"),
    ("pengarsipan", "Pengarsipan"),
    ("inventaris", "Manajemen Inventaris"),
    ("stok opname", "Stok Opname"),
    ("pergudangan", "Pergudangan"),
    ("supply chain", "Supply Chain"),
    ("logistik", "Logistik"),
    ("quality control", "Quality Control"),
    ("kontrol kualitas", "Kontrol Kualitas"),
    ("iso 9001", "ISO 9001"),
    ("k3", "Keselamatan Kerja (K3)"),
    ("digital marketing", "Digital Marketing"),
    ("seo", "SEO"),
    ("social media", "Media Sosial"),
    ("copywriting", "Copywriting"),
    ("crm", "CRM"),
    ("negosiasi", "Negosiasi"),
    ("penjualan", "Penjualan"),
    ("sales", "Penjualan"),
    ("layanan pelanggan", "Layanan Pelanggan"),
    ("customer service", "Layanan Pelanggan"),
    ("komunikasi", "Komunikasi"),
    ("manajemen proyek", "Manajemen Proyek"),
    ("project management", "Manajemen Proyek"),
    ("scrum", "Scrum"),
    ("analisis data", "Analisis Data"),
    ("data analysis", "Analisis Data"),
    ("machine learning", "Machine Learning"),
    ("bahasa inggris", "Bahasa Inggris"),
    ("english", "Bahasa Inggris"),
];

const CERT_KEYWORDS: &[(&str, &str)] = &[
    ("bnsp", "Sertifikasi Kompetensi BNSP"),
    ("brevet a", "Brevet Pajak A & B"),
    ("brevet", "Sertifikasi Brevet Pajak"),
    ("toefl", "TOEFL"),
    ("ielts", "IELTS"),
    ("toeic", "TOEIC"),
    ("ahli k3", "Sertifikasi Ahli K3 Umum"),
    ("iso 9001", "ISO 9001"),
    ("ccna", "Cisco CCNA"),
    ("aws certified", "AWS Certified"),
    ("google analytics", "Google Analytics"),
    ("scrum master", "Scrum Master"),
    ("pmp", "PMP"),
    ("microsoft office specialist", "Microsoft Office Specialist"),
];

pub fn extract_cv_deterministic(text: &str) -> AiCvResponse {
    let lower = text.to_lowercase();

    let mut skills = Vec::new();
    let mut seen_skills = std::collections::HashSet::new();
    for (needle, label) in SKILL_LEXICON {
        let matched = if needle.len() <= 3 && needle.chars().all(|c| c.is_ascii_alphabetic()) {
            let pattern = format!(r"(?i)\b{}\b", regex::escape(needle));
            Regex::new(&pattern)
                .map(|re| re.is_match(text))
                .unwrap_or(false)
        } else {
            lower.contains(needle)
        };
        if matched && seen_skills.insert((*label).to_lowercase()) {
            skills.push((*label).to_string());
            if skills.len() >= 20 {
                break;
            }
        }
    }

    let education = if lower.contains("s3") || lower.contains("doktor") || lower.contains("ph.d") {
        "S3"
    } else if lower.contains("s2") || lower.contains("magister") || lower.contains("master") {
        "S2"
    } else if lower.contains("s1")
        || lower.contains("d4")
        || lower.contains("sarjana")
        || lower.contains("bachelor")
        || lower.contains("universitas")
        || lower.contains("institut teknologi")
    {
        "D4/S1"
    } else if lower.contains("d3") || lower.contains("diploma 3") || lower.contains("ahli madya") {
        "D3"
    } else if lower.contains("d1") || lower.contains("d2") {
        "D1/D2"
    } else if lower.contains("smk") || lower.contains("sma") || lower.contains("slta") || lower.contains("madrasah aliyah") {
        "SMA/SMK"
    } else if lower.contains("smp") {
        "SMP"
    } else {
        ""
    }
    .to_string();

    let education_status = if lower.contains("mahasiswa")
        || lower.contains("semester")
        || lower.contains("sedang menempuh")
        || lower.contains("expected")
        || lower.contains("on going")
    {
        "Mahasiswa aktif"
    } else if lower.contains("lulus") || lower.contains("ipk") || lower.contains("gpa") || !education.is_empty() {
        "Lulus"
    } else {
        ""
    }
    .to_string();

    let years_re = Regex::new(r"(?i)(\d{1,2})\s*\+?\s*(?:tahun|thn|years|yrs)").ok();
    let extracted_years = years_re
        .as_ref()
        .and_then(|re| re.captures(text))
        .and_then(|caps| caps.get(1))
        .and_then(|m| m.as_str().parse::<u32>().ok())
        .map(|y| y.min(40));

    let (experience, experience_years) = if let Some(yrs) = extracted_years {
        let bucket = if yrs == 0 {
            "Kurang dari 1 tahun"
        } else if yrs <= 3 {
            "1\u{2013}3 tahun"
        } else if yrs <= 5 {
            "3\u{2013}5 tahun"
        } else {
            "Lebih dari 5 tahun"
        };
        (bucket.to_string(), Some(yrs))
    } else if lower.contains("fresh graduate") || lower.contains("lulusan baru") || lower.contains("tanpa pengalaman") {
        ("Tanpa pengalaman".to_string(), Some(0))
    } else if lower.contains("magang") || lower.contains("internship") {
        ("Kurang dari 1 tahun".to_string(), Some(0))
    } else {
        (String::new(), None)
    };

    let inst_re = Regex::new(
        r"(?im)\b((?:Universitas|Institut|Politeknik|Sekolah Tinggi|SMK|SMA)\s+[A-Za-z0-9.\s&-]{3,55})",
    )
    .ok();
    let institution = inst_re
        .as_ref()
        .and_then(|re| re.find(text))
        .map(|m| {
            m.as_str()
                .split(['\n', ',', '|', ';'])
                .next()
                .unwrap_or("")
                .trim()
                .to_string()
        })
        .unwrap_or_default();

    let major_candidates = [
        ("teknik informatika", "Teknik Informatika"),
        ("ilmu komputer", "Ilmu Komputer"),
        ("sistem informasi", "Sistem Informasi"),
        ("teknik industri", "Teknik Industri"),
        ("teknik elektro", "Teknik Elektro"),
        ("teknik mesin", "Teknik Mesin"),
        ("teknik sipil", "Teknik Sipil"),
        ("manajemen", "Manajemen"),
        ("akuntansi", "Akuntansi"),
        ("ekonomi", "Ilmu Ekonomi"),
        ("ilmu komunikasi", "Ilmu Komunikasi"),
        ("desain komunikasi visual", "Desain Komunikasi Visual"),
        ("dkv", "Desain Komunikasi Visual"),
        ("psikologi", "Psikologi"),
        ("statistika", "Statistika"),
        ("matematika", "Matematika"),
        ("administrasi bisnis", "Administrasi Bisnis"),
        ("farmasi", "Farmasi"),
        ("hukum", "Ilmu Hukum"),
    ];
    let major = major_candidates
        .iter()
        .find(|(needle, _)| lower.contains(needle))
        .map(|(_, label)| (*label).to_string())
        .unwrap_or_default();

    let gpa_re = Regex::new(r"(?i)(?:ipk|gpa)\s*[:=]?\s*([0-4][.,]\d{1,2})").ok();
    let gpa = gpa_re
        .as_ref()
        .and_then(|re| re.captures(text))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().replace(',', "."))
        .unwrap_or_default();

    let mut certifications = Vec::new();
    let mut seen_certs = std::collections::HashSet::new();
    for (needle, label) in CERT_KEYWORDS {
        if lower.contains(needle) && seen_certs.insert(*label) {
            certifications.push((*label).to_string());
        }
    }

    let summary = if skills.is_empty() && education.is_empty() && experience.is_empty() {
        "Teks CV telah dipindai. Lengkapi keterampilan atau riwayat pendidikan bila ada bagian yang masih kosong.".to_string()
    } else {
        format!(
            "Terdeteksi {} keterampilan{} dari teks CV Anda.",
            skills.len(),
            if education.is_empty() {
                String::new()
            } else {
                format!(", pendidikan {}", education)
            }
        )
    };

    let profile = FullProfile {
        skills: skills.clone(),
        experience,
        experience_years,
        education,
        education_status,
        institution,
        major,
        gpa,
        certifications,
        ..Default::default()
    };

    AiCvResponse {
        profile,
        summary,
        extracted_skills: skills,
        provider: "local-engine".to_string(),
        model: "talentgage-cv-parser".to_string(),
    }
}

pub async fn ai_cv_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<AiCvPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let text = payload.text.trim();
    if text.is_empty() {
        return Err(ApiError::bad_request("Tempelkan teks CV terlebih dahulu."));
    }
    if text.chars().count() > 20_000 {
        return Err(ApiError::bad_request(
            "Teks CV terlalu panjang. Gunakan maksimal 20.000 karakter.",
        ));
    }
    if text.chars().any(|c| c.is_control() && c != '\n' && c != '\r' && c != '\t') {
        return Err(ApiError::bad_request(
            "Teks CV mengandung karakter yang tidak didukung.",
        ));
    }

    let (user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let owner_key = resolve_owner_key(user_id.as_deref(), &actor_id);
    let fallback = extract_cv_deterministic(text);

    if let Some(creds) = resolve_ai_credentials(&state, &owner_key) {
        let prompt = format!(
            "Ekstrak informasi profil karier dari teks CV berikut dan balas HANYA JSON valid tanpa markdown fence:\n\
            {{\"summary\":\"...\",\"extractedSkills\":[\"...\"],\"roles\":[\"...\"],\"skills\":[\"...\"],\"experience\":\"Tanpa pengalaman|Kurang dari 1 tahun|1\\u20133 tahun|3\\u20135 tahun|Lebih dari 5 tahun\",\"experienceYears\":0,\"education\":\"SD|SMP|SMA/SMK|D1/D2|D3|D4/S1|S2|S3\",\"educationStatus\":\"Lulus|Mahasiswa aktif\",\"institution\":\"...\",\"major\":\"...\",\"semesterOrGradYear\":\"...\",\"gpa\":\"...\",\"certifications\":[\"...\"],\"bio\":\"...\"}}\n\n\
            Teks CV:\n{}",
            text.chars().take(6000).collect::<String>()
        );

        if let Ok(raw) = call_chat_completion(
            &state,
            &creds,
            vec![
                ChatMessage {
                    role: "system".to_string(),
                    content: "Ekstrak data CV menjadi JSON terstruktur berbahasa Indonesia tanpa em-dash.".to_string(),
                },
                ChatMessage {
                    role: "user".to_string(),
                    content: prompt,
                },
            ],
            650,
            0.1,
        )
        .await
        {
            if let Ok(parsed) = serde_json::from_str::<LlmCvJson>(strip_json_fence(&raw)) {
                let mut skills = parsed
                    .skills
                    .into_iter()
                    .chain(parsed.extracted_skills.clone())
                    .map(|s| sanitize_ai_text(&s))
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>();
                let mut seen = std::collections::HashSet::new();
                skills.retain(|s| seen.insert(s.to_lowercase()));
                skills.truncate(25);

                if skills.is_empty() {
                    skills = fallback.profile.skills.clone();
                }

                let profile = FullProfile {
                    roles: parsed
                        .roles
                        .into_iter()
                        .map(|s| sanitize_ai_text(&s))
                        .filter(|s| !s.is_empty())
                        .take(5)
                        .collect(),
                    skills: skills.clone(),
                    experience: if parsed.experience.trim().is_empty() {
                        fallback.profile.experience.clone()
                    } else {
                        sanitize_ai_text(&parsed.experience)
                    },
                    experience_years: parsed.experience_years.or(fallback.profile.experience_years),
                    education: if parsed.education.trim().is_empty() {
                        fallback.profile.education.clone()
                    } else {
                        sanitize_ai_text(&parsed.education)
                    },
                    education_status: if parsed.education_status.trim().is_empty() {
                        fallback.profile.education_status.clone()
                    } else {
                        sanitize_ai_text(&parsed.education_status)
                    },
                    institution: if parsed.institution.trim().is_empty() {
                        fallback.profile.institution.clone()
                    } else {
                        sanitize_ai_text(&parsed.institution)
                    },
                    major: if parsed.major.trim().is_empty() {
                        fallback.profile.major.clone()
                    } else {
                        sanitize_ai_text(&parsed.major)
                    },
                    semester_or_grad_year: sanitize_ai_text(&parsed.semester_or_grad_year),
                    gpa: if parsed.gpa.trim().is_empty() {
                        fallback.profile.gpa.clone()
                    } else {
                        sanitize_ai_text(&parsed.gpa)
                    },
                    certifications: if parsed.certifications.is_empty() {
                        fallback.profile.certifications.clone()
                    } else {
                        parsed
                            .certifications
                            .into_iter()
                            .map(|s| sanitize_ai_text(&s))
                            .filter(|s| !s.is_empty())
                            .take(15)
                            .collect()
                    },
                    bio: sanitize_ai_text(&parsed.bio),
                    ..Default::default()
                };

                let summary = if parsed.summary.trim().is_empty() {
                    fallback.summary
                } else {
                    sanitize_ai_text(&parsed.summary)
                };

                return Ok((
                    StatusCode::OK,
                    Json(AiCvResponse {
                        profile,
                        summary,
                        extracted_skills: skills,
                        provider: creds.provider,
                        model: creds.model,
                    }),
                ));
            }
        }
    }

    Ok((StatusCode::OK, Json(fallback)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto::{decrypt_secret, encrypt_secret, generate_pkce_pair};

    #[test]
    fn aes_gcm_key_roundtrip_works() {
        let key = [42u8; 32];
        let secret = "sk-or-v1-test-secret-key-123456";
        let encrypted = encrypt_secret(&key, secret).expect("encryption should succeed");
        assert_ne!(encrypted, secret);
        let decrypted = decrypt_secret(&key, &encrypted).expect("decryption should succeed");
        assert_eq!(decrypted, secret);
    }

    #[test]
    fn base_url_validation_allows_safe_and_blocks_ssrf() {
        assert_eq!(
            validate_base_url("https://openrouter.ai/api/v1/").unwrap(),
            "https://openrouter.ai/api/v1"
        );
        assert_eq!(
            validate_base_url("https://generativelanguage.googleapis.com/v1beta/openai").unwrap(),
            "https://generativelanguage.googleapis.com/v1beta/openai"
        );
        assert_eq!(
            validate_base_url("http://127.0.0.1:11434/v1").unwrap(),
            "http://127.0.0.1:11434/v1"
        );
        assert_eq!(
            validate_base_url("http://localhost:11434/v1").unwrap(),
            "http://localhost:11434/v1"
        );

        assert!(validate_base_url("http://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_base_url("https://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_base_url("http://0.0.0.0:8080/v1").is_err());
        assert!(validate_base_url("https://0.0.0.0/v1").is_err());
        assert!(validate_base_url("http://api.openai.com/v1").is_err());
        assert!(validate_base_url("file:///etc/passwd").is_err());
        assert!(validate_base_url("ftp://example.com/v1").is_err());
    }

    #[test]
    fn pkce_url_generation_includes_s256_challenge_and_validates_callback() {
        let (_verifier, challenge) = generate_pkce_pair();
        let url = build_openrouter_auth_url("http://localhost:8765/", &challenge)
            .expect("local callback url should succeed");
        assert!(url.starts_with("https://openrouter.ai/auth?"));
        assert!(url.contains("code_challenge="));
        assert!(url.contains("code_challenge_method=S256"));
        assert!(url.contains("callback_url=http%3A%2F%2Flocalhost%3A8765%2F"));

        assert!(build_openrouter_auth_url("https://evil.example.com/cb", &challenge).is_err());
        assert!(build_openrouter_auth_url("http://169.254.169.254:80/cb", &challenge).is_err());
        assert!(validate_callback_url_with_tunnel("https://demo-app.trycloudflare.com/", true, &[]).is_ok());
        assert!(validate_callback_url_with_tunnel("https://demo-app.trycloudflare.com/", false, &[]).is_err());
        assert!(validate_callback_url_with_tunnel("https://evil.example.com/", true, &[]).is_err());
        assert!(validate_callback_url_with_tunnel("https://169.254.169.254/", true, &[]).is_err());
    }

    #[test]
    fn deterministic_cv_extraction_parses_skills_edu_and_exp() {
        let sample = "Lulusan S1 Teknik Informatika Universitas Padjadjaran, IPK 3.65. \
            Pengalaman 2 tahun menggunakan Python, SQL, React, dan Microsoft Excel. \
            Memiliki sertifikasi BNSP.";
        let res = extract_cv_deterministic(sample);
        assert_eq!(res.profile.education, "D4/S1");
        assert_eq!(res.profile.experience, "1\u{2013}3 tahun");
        assert_eq!(res.profile.experience_years, Some(2));
        assert_eq!(res.profile.major, "Teknik Informatika");
        assert_eq!(res.profile.gpa, "3.65");
        assert!(res.extracted_skills.iter().any(|s| s == "Python"));
        assert!(res.extracted_skills.iter().any(|s| s == "SQL"));
        assert!(res.extracted_skills.iter().any(|s| s == "React"));
        assert!(!res.profile.certifications.is_empty());
    }

    #[test]
    fn env_resolution_supports_ollama_groq_and_deepseek() {
        let dir = std::env::temp_dir().join(format!("tg_ai_res_test_{}", uuid::Uuid::new_v4()));
        let db = std::sync::Arc::new(crate::db::Database::open(&dir).expect("open db"));
        let state = AppState {
            db,
            http: reqwest::Client::new(),
            root: dir.clone(),
            data_dir: dir.clone(),
            master_key: [3u8; 32],
            region_tpt: std::collections::HashMap::new(),
            r_available: false,
            sync_running: std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
            port: 8765,
        };

        let get_ollama = |k: &str| match k {
            "OLLAMA_MODEL" => Some("qwen2.5:1.5b".to_string()),
            "OLLAMA_BASE_URL" => Some("http://127.0.0.1:11434/v1".to_string()),
            _ => None,
        };
        assert!(env_ai_configured_with(get_ollama));
        let creds = resolve_ai_credentials_with(&state, "user:missing", get_ollama)
            .expect("ollama env creds must resolve");
        assert_eq!(creds.provider, "ollama");
        assert_eq!(creds.model, "qwen2.5:1.5b");
        assert_eq!(creds.base_url, "http://127.0.0.1:11434/v1");
        assert!(creds.api_key.is_empty());

        let get_groq = |k: &str| match k {
            "GROQ_API_KEY" => Some("gsk_demo_key_12345".to_string()),
            _ => None,
        };
        assert!(env_ai_configured_with(get_groq));
        let groq_creds = resolve_ai_credentials_with(&state, "user:missing", get_groq)
            .expect("groq env creds must resolve");
        assert_eq!(groq_creds.provider, "groq");
        assert_eq!(groq_creds.model, "llama-3.3-70b-versatile");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
