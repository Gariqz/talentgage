use std::time::Duration;

use axum::extract::{Path as AxumPath, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use chrono::Utc;
use url::Url;

use crate::models::AppState;

const LOGO_CACHE_TTL_SECS: i64 = 7 * 24 * 60 * 60;
const LOGO_FETCH_TIMEOUT_SECS: u64 = 4;
const MAX_LOGO_BYTES: usize = 512 * 1024;
const LOGO_USER_AGENT: &str = "TalentGageBot/1.0 (+https://talentgage.local)";

fn build_image_response(content_type: &str, cache_control: &str, bytes: Vec<u8>) -> Response {
    let ct = HeaderValue::from_str(content_type)
        .unwrap_or_else(|_| HeaderValue::from_static("image/svg+xml"));
    let cc = HeaderValue::from_str(cache_control)
        .unwrap_or_else(|_| HeaderValue::from_static("public, max-age=86400"));

    (
        StatusCode::OK,
        [(header::CONTENT_TYPE, ct), (header::CACHE_CONTROL, cc)],
        bytes,
    )
        .into_response()
}

fn normalize_image_mime(raw_ct: Option<&str>, bytes: &[u8]) -> Option<&'static str> {
    if let Some(ct) = raw_ct {
        let base = ct.split(';').next().unwrap_or("").trim().to_lowercase();
        match base.as_str() {
            "image/png" => return Some("image/png"),
            "image/jpeg" | "image/jpg" => return Some("image/jpeg"),
            "image/webp" => return Some("image/webp"),
            "image/svg+xml" => return Some("image/svg+xml"),
            "image/x-icon" | "image/vnd.microsoft.icon" => return Some("image/x-icon"),
            "application/octet-stream" | "binary/octet-stream" | "" => {}
            _ => return None,
        }
    }

    // Fallback magic-byte sniffing only when server returned generic/empty Content-Type.
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        Some("image/x-icon")
    } else {
        let head = std::str::from_utf8(&bytes[..bytes.len().min(256)])
            .unwrap_or("")
            .trim_start()
            .to_lowercase();
        if head.starts_with("<svg") || (head.starts_with("<?xml") && head.contains("<svg")) {
            Some("image/svg+xml")
        } else {
            None
        }
    }
}

fn resolve_fetch_url(logo_url: &str, website_url: &str) -> Option<String> {
    let trimmed_logo = logo_url.trim();
    if (trimmed_logo.starts_with("https://") || trimmed_logo.starts_with("http://"))
        && !trimmed_logo.contains("/api/companies/")
    {
        return Some(trimmed_logo.to_string());
    }

    let trimmed_site = website_url.trim();
    if let Ok(parsed) = Url::parse(trimmed_site) {
        if let Some(host) = parsed.host_str() {
            if !host.is_empty() {
                return Some(format!(
                    "https://www.google.com/s2/favicons?domain={}&sz=128",
                    host
                ));
            }
        }
    }

    None
}

async fn fetch_remote_logo(http: &reqwest::Client, url: &str) -> Option<(&'static str, Vec<u8>)> {
    let resp = http
        .get(url)
        .header(reqwest::header::USER_AGENT, LOGO_USER_AGENT)
        .timeout(Duration::from_secs(LOGO_FETCH_TIMEOUT_SECS))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    if let Some(len) = resp.content_length() {
        if len as usize > MAX_LOGO_BYTES {
            return None;
        }
    }

    let raw_ct = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    let bytes = resp.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > MAX_LOGO_BYTES {
        return None;
    }

    let mime = normalize_image_mime(raw_ct.as_deref(), &bytes)?;
    Some((mime, bytes.to_vec()))
}

fn stable_hash(input: &str) -> u64 {
    let mut hash: u64 = 14695981039346656037;
    for b in input.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(1099511628211);
    }
    hash
}

fn extract_initials(name: &str, slug: &str) -> String {
    let source = if name.trim().is_empty() {
        slug.replace(['-', '_'], " ")
    } else {
        name.trim().to_string()
    };

    let skip_words = ["pt", "cv", "tbk", "persero", "dr", "rs", "rsud", "rsup"];
    let mut words: Vec<String> = source
        .split(|c: char| !c.is_alphanumeric())
        .map(|w| w.trim().to_string())
        .filter(|w| !w.is_empty())
        .collect();

    let filtered: Vec<String> = words
        .iter()
        .filter(|w| !skip_words.contains(&w.to_lowercase().as_str()))
        .cloned()
        .collect();

    if !filtered.is_empty() {
        words = filtered;
    }

    let mut initials = String::new();
    for w in words.iter().take(3) {
        if let Some(ch) = w.chars().next() {
            initials.push(ch.to_ascii_uppercase());
        }
    }

    if initials.len() < 2 {
        if let Some(first_word) = words.first() {
            initials = first_word
                .chars()
                .take(2)
                .map(|c| c.to_ascii_uppercase())
                .collect();
        }
    }

    if initials.is_empty() {
        "TG".to_string()
    } else {
        initials
    }
}

fn escape_xml(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn generate_monogram_svg(company_name: &str, slug: &str) -> Vec<u8> {
    let initials = escape_xml(&extract_initials(company_name, slug));
    let palette: [(&str, &str, &str); 5] = [
        ("#176B68", "#0F4C4A", "#F0FDFA"), // Brand Teal
        ("#166534", "#14532D", "#F0FDF4"), // Brand Forest
        ("#0F766E", "#115E59", "#CCFBF1"), // Deep Jade
        ("#B45309", "#92400E", "#FEF3C7"), // Warm Amber
        ("#1D4E4E", "#133A3A", "#E6F4F1"), // Slate Pine
    ];
    let idx = (stable_hash(if company_name.is_empty() { slug } else { company_name }) as usize)
        % palette.len();
    let (bg_start, bg_end, text_color) = palette[idx];
    let font_size = if initials.len() >= 3 { "40" } else { "48" };

    let svg = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="{initials}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{bg_start}"/>
      <stop offset="100%" stop-color="{bg_end}"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <text x="64" y="68" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="{font_size}" font-weight="700" letter-spacing="1" fill="{text_color}">{initials}</text>
</svg>"##
    );
    svg.into_bytes()
}

/// Serves a cached or freshly fetched company logo, falling back seamlessly to a deterministic
/// branded SVG monogram so zero broken image icons ever appear in the UI.
pub async fn logo_handler(State(state): State<AppState>, AxumPath(slug): AxumPath<String>) -> Response {
    let clean_slug = slug.trim().to_string();
    let now_ts = Utc::now().timestamp();

    if let Ok(Some(cached)) = state.db.get_logo(&clean_slug) {
        if !cached.bytes.is_empty() && (now_ts - cached.fetched_at) < LOGO_CACHE_TTL_SECS {
            return build_image_response(
                &cached.content_type,
                "public, max-age=86400",
                cached.bytes,
            );
        }
    }

    let company_opt = state
        .db
        .get_company_with_jobs(&clean_slug)
        .ok()
        .flatten()
        .map(|(c, _)| c);

    if let Some(ref company) = company_opt {
        if let Some(target_url) = resolve_fetch_url(&company.logo_url, &company.website_url) {
            if let Some((mime, bytes)) = fetch_remote_logo(&state.http, &target_url).await {
                let _ = state.db.put_logo(&clean_slug, mime, &bytes);
                return build_image_response(mime, "public, max-age=86400", bytes);
            }
        }
    }

    let company_name = company_opt
        .as_ref()
        .map(|c| c.name.as_str())
        .unwrap_or("");
    let svg_bytes = generate_monogram_svg(company_name, &clean_slug);
    build_image_response("image/svg+xml", "public, max-age=3600", svg_bytes)
}
