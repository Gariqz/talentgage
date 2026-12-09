use std::collections::HashSet;
use std::net::IpAddr;
use std::time::Duration;

use axum::extract::{Path as AxumPath, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use chrono::Utc;
use scraper::{Html, Selector};
use url::Url;

use crate::models::{AppState, CompanyRecord};

const LOGO_CACHE_TTL_SECS: i64 = 7 * 24 * 60 * 60;
const FALLBACK_LOGO_CACHE_TTL_SECS: i64 = 3600;
const LOGO_FETCH_TIMEOUT_SECS: u64 = 4;
const HTML_ICON_FETCH_TIMEOUT_SECS: u64 = 3;
const MAX_LOGO_BYTES: usize = 512 * 1024;
const MAX_HTML_BYTES: usize = 200 * 1024;
const MAX_TIER2_CANDIDATES: usize = 6;
const LOGO_USER_AGENT: &str = "TalentGageBot/1.0 (+https://talentgage.local)";
const FALLBACK_SVG_MARKER: &[u8] = b"data-tg-monogram=\"1\"";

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

pub fn sanitize_slug(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 128 {
        return None;
    }
    if trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('%')
    {
        return None;
    }
    if trimmed
        .chars()
        .any(|c| c.is_control() || !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
    {
        return None;
    }
    Some(trimmed.to_string())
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
                || (v4.octets()[0] == 100 && (v4.octets()[1] & 0b1100_0000) == 64)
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

fn is_safe_public_http_url(raw: &str) -> Option<Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    let parsed = Url::parse(trimmed).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return None;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return None;
    }
    let host_raw = parsed.host_str()?.trim();
    if host_raw.is_empty() {
        return None;
    }
    let host_lower = host_raw.to_lowercase();
    if host_lower == "localhost"
        || host_lower == "metadata.google.internal"
        || host_lower == "169.254.169.254"
        || host_lower == "0.0.0.0"
        || host_lower == "::"
        || host_lower == "[::]"
        || host_lower == "::1"
        || host_lower == "[::1]"
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
        || host_lower.ends_with(".localhost")
        || host_lower.ends_with(".test")
    {
        return None;
    }

    let ip_candidate = host_lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = ip_candidate.parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return None;
        }
    }

    Some(parsed)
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
            "image/gif" => return Some("image/gif"),
            "application/octet-stream" | "binary/octet-stream" | "" => {}
            _ => return None,
        }
    }

    // Fallback magic-byte sniffing only when server returned generic or empty Content-Type.
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        Some("image/x-icon")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else {
        let head = String::from_utf8_lossy(&bytes[..bytes.len().min(512)])
            .trim_start()
            .to_lowercase();
        if head.starts_with("<svg") || (head.starts_with("<?xml") && head.contains("<svg")) {
            Some("image/svg+xml")
        } else {
            None
        }
    }
}

pub fn is_low_res_placeholder(content_type: &str, bytes: &[u8]) -> bool {
    if bytes.len() < 80 {
        return true;
    }

    let head = String::from_utf8_lossy(&bytes[..bytes.len().min(512)])
        .trim_start()
        .to_lowercase();
    if head.starts_with("<!doctype")
        || head.starts_with("<html")
        || head.starts_with("<head")
        || head.starts_with("<body")
        || head.starts_with("<script")
    {
        return true;
    }
    if content_type != "image/svg+xml" && (head.contains("<html") || head.contains("<!doctype html"))
    {
        return true;
    }
    if content_type == "image/svg+xml" {
        let svg_probe = String::from_utf8_lossy(&bytes[..bytes.len().min(2048)]).to_lowercase();
        if !svg_probe.contains("<svg") {
            return true;
        }
    }

    if content_type == "image/png" || bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        if bytes.len() >= 24
            && bytes.starts_with(b"\x89PNG\r\n\x1a\n")
            && &bytes[12..16] == b"IHDR"
        {
            let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
            let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
            if width == 0 || height == 0 || (width <= 20 && height <= 20) {
                return true;
            }
        }
    }

    false
}

fn parse_max_icon_size(sizes_attr: Option<&str>) -> u32 {
    let Some(raw) = sizes_attr else {
        return 0;
    };
    let mut best = 0u32;
    for token in raw.split_whitespace() {
        if token.eq_ignore_ascii_case("any") {
            best = best.max(512);
            continue;
        }
        if let Some((w_str, h_str)) = token.split_once('x').or_else(|| token.split_once('X')) {
            if let (Ok(w), Ok(h)) = (w_str.parse::<u32>(), h_str.parse::<u32>()) {
                best = best.max(w.min(h));
            }
        }
    }
    best
}

pub fn extract_html_icon_candidates(html: &str, base_url: &Url) -> Vec<String> {
    let doc = Html::parse_document(html);
    let mut svg_icons: Vec<String> = Vec::new();
    let mut apple_icons: Vec<(u32, String)> = Vec::new();
    let mut regular_icons: Vec<(u32, String)> = Vec::new();
    let mut og_images: Vec<String> = Vec::new();

    if let Ok(link_sel) = Selector::parse("link[href]") {
        for el in doc.select(&link_sel) {
            let Some(raw_href) = el.value().attr("href").map(str::trim) else {
                continue;
            };
            if raw_href.is_empty() || raw_href.starts_with("data:") {
                continue;
            }
            let Ok(resolved) = base_url.join(raw_href) else {
                continue;
            };
            if is_safe_public_http_url(resolved.as_str()).is_none() {
                continue;
            }
            let rel_tokens: Vec<String> = el
                .value()
                .attr("rel")
                .unwrap_or("")
                .split_whitespace()
                .map(|t| t.to_lowercase())
                .collect();
            let link_type = el.value().attr("type").unwrap_or("").to_lowercase();
            let size_score = parse_max_icon_size(el.value().attr("sizes"));

            let is_apple = rel_tokens
                .iter()
                .any(|t| t == "apple-touch-icon" || t == "apple-touch-icon-precomposed");
            let is_icon = rel_tokens.iter().any(|t| t == "icon");

            if is_icon
                && (link_type == "image/svg+xml"
                    || resolved.path().to_lowercase().ends_with(".svg"))
            {
                svg_icons.push(resolved.to_string());
            } else if is_apple {
                apple_icons.push((size_score, resolved.to_string()));
            } else if is_icon {
                regular_icons.push((size_score, resolved.to_string()));
            }
        }
    }

    if let Ok(meta_sel) = Selector::parse("meta[content]") {
        for el in doc.select(&meta_sel) {
            let prop = el.value().attr("property").unwrap_or("").to_lowercase();
            let name = el.value().attr("name").unwrap_or("").to_lowercase();
            if prop != "og:image" && name != "og:image" {
                continue;
            }
            let Some(raw_content) = el.value().attr("content").map(str::trim) else {
                continue;
            };
            if raw_content.is_empty() || raw_content.starts_with("data:") {
                continue;
            }
            let Ok(resolved) = base_url.join(raw_content) else {
                continue;
            };
            if is_safe_public_http_url(resolved.as_str()).is_some() {
                og_images.push(resolved.to_string());
            }
        }
    }

    apple_icons.sort_by(|a, b| b.0.cmp(&a.0));
    regular_icons.sort_by(|a, b| b.0.cmp(&a.0));

    let mut ordered = Vec::new();
    ordered.extend(svg_icons);
    ordered.extend(apple_icons.into_iter().map(|(_, u)| u));
    ordered.extend(regular_icons.into_iter().map(|(_, u)| u));
    ordered.extend(og_images);

    if let Ok(favicon) = base_url.join("/favicon.ico") {
        if is_safe_public_http_url(favicon.as_str()).is_some() {
            ordered.push(favicon.to_string());
        }
    }

    let mut seen = HashSet::new();
    ordered
        .into_iter()
        .filter(|u| seen.insert(u.clone()))
        .collect()
}

async fn discover_website_icon_candidates(http: &reqwest::Client, website_url: &Url) -> Vec<String> {
    let mut fallback_only = Vec::new();
    if let Ok(favicon) = website_url.join("/favicon.ico") {
        if is_safe_public_http_url(favicon.as_str()).is_some() {
            fallback_only.push(favicon.to_string());
        }
    }

    let Ok(mut resp) = http
        .get(website_url.as_str())
        .header(reqwest::header::USER_AGENT, LOGO_USER_AGENT)
        .header(
            reqwest::header::ACCEPT,
            "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        )
        .timeout(Duration::from_secs(HTML_ICON_FETCH_TIMEOUT_SECS))
        .send()
        .await
    else {
        return fallback_only;
    };

    if !resp.status().is_success() {
        return fallback_only;
    }

    let final_url = resp.url().clone();
    if is_safe_public_http_url(final_url.as_str()).is_none() {
        return fallback_only;
    }

    if let Some(ct) = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
    {
        let base_ct = ct.split(';').next().unwrap_or("").trim().to_lowercase();
        if !base_ct.is_empty()
            && !base_ct.contains("text/html")
            && !base_ct.contains("application/xhtml+xml")
        {
            return fallback_only;
        }
    }

    let mut buf: Vec<u8> = Vec::with_capacity(32 * 1024);
    while let Ok(Some(chunk)) = resp.chunk().await {
        let remaining = MAX_HTML_BYTES.saturating_sub(buf.len());
        if remaining == 0 {
            break;
        }
        let take = chunk.len().min(remaining);
        buf.extend_from_slice(&chunk[..take]);
        if buf.len() >= MAX_HTML_BYTES {
            break;
        }
    }

    if buf.is_empty() {
        return fallback_only;
    }

    let html = String::from_utf8_lossy(&buf);
    extract_html_icon_candidates(&html, &final_url)
}

async fn fetch_remote_logo(http: &reqwest::Client, url: &str) -> Option<(&'static str, Vec<u8>)> {
    let parsed = is_safe_public_http_url(url)?;
    let resp = http
        .get(parsed.as_str())
        .header(reqwest::header::USER_AGENT, LOGO_USER_AGENT)
        .timeout(Duration::from_secs(LOGO_FETCH_TIMEOUT_SECS))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }
    is_safe_public_http_url(resp.url().as_str())?;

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
    if is_low_res_placeholder(mime, &bytes) {
        return None;
    }

    Some((mime, bytes.to_vec()))
}

async fn resolve_and_fetch_company_logo(
    http: &reqwest::Client,
    company: &CompanyRecord,
) -> Option<(&'static str, Vec<u8>)> {
    // Tier 1: Explicit non-Google-S2 company.logo_url.
    let trimmed_logo = company.logo_url.trim();
    if !trimmed_logo.is_empty()
        && !trimmed_logo.contains("/api/companies/")
        && !trimmed_logo.to_lowercase().contains("google.com/s2/favicons")
    {
        if let Some(found) = fetch_remote_logo(http, trimmed_logo).await {
            return Some(found);
        }
    }

    let website_url = is_safe_public_http_url(&company.website_url)?;
    let host = website_url.host_str()?.to_lowercase();
    if host.is_empty() {
        return None;
    }

    // Tier 2: Discover icon links from company.website_url HTML (+ /favicon.ico).
    let html_candidates = discover_website_icon_candidates(http, &website_url).await;
    for candidate in html_candidates.into_iter().take(MAX_TIER2_CANDIDATES) {
        if let Some(found) = fetch_remote_logo(http, &candidate).await {
            return Some(found);
        }
    }

    // Tier 3: Clearbit Logo API.
    let clearbit_url = format!("https://logo.clearbit.com/{}?size=128", host);
    if let Some(found) = fetch_remote_logo(http, &clearbit_url).await {
        return Some(found);
    }

    // Tier 4: DuckDuckGo icon service.
    let ddg_url = format!("https://icons.duckduckgo.com/ip3/{}.ico", host);
    if let Some(found) = fetch_remote_logo(http, &ddg_url).await {
        return Some(found);
    }

    // Tier 5: Google S2 favicon (rejects generic 16x16 globe via is_low_res_placeholder).
    let google_s2_url = format!("https://www.google.com/s2/favicons?domain={}&sz=128", host);
    fetch_remote_logo(http, &google_s2_url).await
}

fn stable_hash(input: &str) -> u64 {
    let mut hash: u64 = 14695981039346656037;
    for b in input.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(1099511628211);
    }
    hash
}

fn extract_initials(display_name: &str) -> String {
    let source = display_name.trim().replace(['-', '_'], " ");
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

fn select_sector_palette(display_name: &str, sector: &str) -> (&'static str, &'static str, &'static str) {
    let s = sector.trim().to_lowercase();
    if s.contains("keuangan") || s.contains("bank") || s.contains("fintech") || s.contains("asuransi") {
        return ("#166534", "#14532D", "#F0FDF4");
    }
    if s.contains("kesehatan") || s.contains("farmasi") || s.contains("medis") || s.contains("rumah sakit") {
        return ("#0D9488", "#115E59", "#CCFBF1");
    }
    if s.contains("manufaktur")
        || s.contains("otomotif")
        || s.contains("industri")
        || s.contains("energi")
        || s.contains("logistik")
    {
        return ("#B45309", "#78350F", "#FEF3C7");
    }
    if s.contains("ritel") || s.contains("konsumer") || s.contains("fmcg") || s.contains("edukasi") {
        return ("#9A3412", "#7C2D12", "#FFEDD5");
    }
    if s.contains("teknologi") || s.contains("digital") || s.contains("remote") || s.contains("software") {
        return ("#0F766E", "#134E4A", "#F0FDFA");
    }

    let palette: [(&str, &str, &str); 5] = [
        ("#176B68", "#0F4C4A", "#F0FDFA"),
        ("#166534", "#14532D", "#F0FDF4"),
        ("#0F766E", "#115E59", "#CCFBF1"),
        ("#B45309", "#92400E", "#FEF3C7"),
        ("#1D4E4E", "#133A3A", "#E6F4F1"),
    ];
    let idx = (stable_hash(display_name) as usize) % palette.len();
    palette[idx]
}

fn generate_monogram_svg(display_name: &str, sector: &str) -> Vec<u8> {
    let initials = escape_xml(&extract_initials(display_name));
    let (bg_start, bg_end, text_color) = select_sector_palette(display_name, sector);
    let font_size = if initials.len() >= 3 { "40" } else { "48" };

    let svg = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="{initials}" data-tg-monogram="1">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{bg_start}"/>
      <stop offset="100%" stop-color="{bg_end}"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <rect x="3" y="3" width="122" height="122" rx="25" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>
  <text x="64" y="66" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="{font_size}" font-weight="700" letter-spacing="1" fill="{text_color}">{initials}</text>
</svg>"##
    );
    svg.into_bytes()
}

fn is_fallback_monogram_bytes(content_type: &str, bytes: &[u8]) -> bool {
    content_type == "image/svg+xml"
        && bytes
            .windows(FALLBACK_SVG_MARKER.len())
            .any(|w| w == FALLBACK_SVG_MARKER)
}

/// Serves a cached or freshly fetched company logo across multiple discovery tiers,
/// falling back cleanly to a sector-calibrated SVG monogram when no valid logo is available.
pub async fn logo_handler(State(state): State<AppState>, AxumPath(slug): AxumPath<String>) -> Response {
    let Some(clean_slug) = sanitize_slug(&slug) else {
        return (StatusCode::BAD_REQUEST, "Slug perusahaan tidak valid.").into_response();
    };
    let now_ts = Utc::now().timestamp();

    if let Ok(Some(cached)) = state.db.get_logo(&clean_slug) {
        let is_fallback = is_fallback_monogram_bytes(&cached.content_type, &cached.bytes);
        let ttl = if is_fallback {
            FALLBACK_LOGO_CACHE_TTL_SECS
        } else {
            LOGO_CACHE_TTL_SECS
        };
        let valid_payload = !cached.bytes.is_empty()
            && !is_low_res_placeholder(&cached.content_type, &cached.bytes);
        if valid_payload && (now_ts - cached.fetched_at) < ttl {
            let cc = if is_fallback {
                "public, max-age=3600"
            } else {
                "public, max-age=86400"
            };
            return build_image_response(&cached.content_type, cc, cached.bytes);
        }
    }

    let company_opt = state
        .db
        .get_company_with_jobs(&clean_slug)
        .ok()
        .flatten()
        .map(|(c, _)| c);

    if let Some(ref company) = company_opt {
        if let Some((mime, bytes)) = resolve_and_fetch_company_logo(&state.http, company).await {
            let _ = state.db.put_logo(&clean_slug, mime, &bytes);
            return build_image_response(mime, "public, max-age=86400", bytes);
        }
    }

    let (display_name, sector) = company_opt
        .as_ref()
        .map(|c| {
            let name = if c.name.trim().is_empty() {
                clean_slug.as_str()
            } else {
                c.name.as_str()
            };
            (name, c.sector.as_str())
        })
        .unwrap_or((clean_slug.as_str(), ""));

    let svg_bytes = generate_monogram_svg(display_name, sector);
    if company_opt.is_some() {
        let _ = state.db.put_logo(&clean_slug, "image/svg+xml", &svg_bytes);
    }
    build_image_response("image/svg+xml", "public, max-age=3600", svg_bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_png_with_ihdr(width: u32, height: u32, total_len: usize) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(total_len.max(24));
        bytes.extend_from_slice(b"\x89PNG\r\n\x1a\n");
        bytes.extend_from_slice(&13u32.to_be_bytes());
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&width.to_be_bytes());
        bytes.extend_from_slice(&height.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0]);
        while bytes.len() < total_len {
            bytes.push(0);
        }
        bytes
    }

    #[test]
    fn low_res_placeholder_rejects_16x16_png_and_accepts_128x128_png() {
        let small_png = make_png_with_ihdr(16, 16, 128);
        assert!(is_low_res_placeholder("image/png", &small_png));

        let large_png = make_png_with_ihdr(128, 128, 256);
        assert!(!is_low_res_placeholder("image/png", &large_png));

        let tiny_bytes = make_png_with_ihdr(128, 128, 40);
        assert!(is_low_res_placeholder("image/png", &tiny_bytes));

        let html_disguised = b"<!DOCTYPE html><html><head><title>404 Not Found</title></head><body>Missing image page</body></html>";
        assert!(is_low_res_placeholder("image/png", html_disguised));
    }

    #[test]
    fn html_icon_extraction_prioritizes_crisp_icons_and_resolves_relative_urls() {
        let html = r#"
        <html>
          <head>
            <meta property="og:image" content="https://cdn.example.com/social-banner.png" />
            <link rel="icon" sizes="16x16" href="/favicon-16.png" />
            <link rel="icon" sizes="192x192" href="/icons/icon-192.png" />
            <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
            <link rel="icon" type="image/svg+xml" href="/brand/logo.svg" />
            <link rel="icon" href="http://127.0.0.1/evil.png" />
          </head>
          <body></body>
        </html>
        "#;
        let base = Url::parse("https://acme.co.id/karir").unwrap();
        let candidates = extract_html_icon_candidates(html, &base);

        assert_eq!(
            candidates,
            vec![
                "https://acme.co.id/brand/logo.svg",
                "https://acme.co.id/apple-touch-icon.png",
                "https://acme.co.id/icons/icon-192.png",
                "https://acme.co.id/favicon-16.png",
                "https://cdn.example.com/social-banner.png",
                "https://acme.co.id/favicon.ico",
            ]
        );
    }

    #[test]
    fn sanitize_slug_blocks_traversal_and_control_chars() {
        assert_eq!(sanitize_slug("telkom-indonesia"), Some("telkom-indonesia".to_string()));
        assert_eq!(sanitize_slug("pt_pindad-1"), Some("pt_pindad-1".to_string()));
        assert_eq!(sanitize_slug("../etc/passwd"), None);
        assert_eq!(sanitize_slug("acme/logo"), None);
        assert_eq!(sanitize_slug("acme\x00"), None);
        assert_eq!(sanitize_slug("   "), None);
    }

    #[test]
    fn normalize_image_mime_supports_gif_and_ico_variants() {
        assert_eq!(normalize_image_mime(Some("image/gif; charset=binary"), b""), Some("image/gif"));
        assert_eq!(normalize_image_mime(Some("image/vnd.microsoft.icon"), b""), Some("image/x-icon"));
        assert_eq!(normalize_image_mime(None, b"GIF89a......"), Some("image/gif"));
    }
}
