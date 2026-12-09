use std::collections::HashSet;
use std::path::{Component, Path as StdPath, PathBuf};
use std::sync::atomic::Ordering;

use axum::extract::{Path, Query, Request, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, HOST, ORIGIN, REFERER, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::Utc;
use serde::Deserialize;
use url::Url;

use crate::ai;
use crate::auth::{self, extract_cookie_token, extract_guest_client_actor, ApiError};
use crate::chat;
use crate::learning;
use crate::logos;
use crate::models::{
    AppState, CompaniesResponse, CompanyDetailResponse, EnrichedJob, FullProfile,
    JobDetailResponse, JobsListResponse, JobsQuery, SyncStatusResponse,
};
use crate::r_bridge::{
    build_enriched_company_with_metrics, build_enriched_job, compute_company_trends_and_chance,
    compute_match_breakdown, compute_trends_and_chance, edu_rank, estimate_chance_fast_with_context,
    estimate_chance_fast_with_profile, extract_explicit_max_age, ChanceContext,
};
use crate::subscription;
use crate::sync;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CompaniesQuery {
    pub q: Option<String>,
    pub sector: Option<String>,
    pub region_id: Option<String>,
}

fn read_optional_actor_profile(
    state: &AppState,
    headers: &HeaderMap,
) -> (Option<FullProfile>, Vec<crate::models::AffinityEntry>, Vec<String>) {
    let mut user_id: Option<String> = None;
    let mut actor_id: Option<String> = None;

    if let Some(token) = extract_cookie_token(headers) {
        if let Ok(Some(sess)) = state.db.get_session(&token) {
            if let Some(uid) = sess.user_id {
                actor_id = Some(format!("user:{}", uid));
                user_id = Some(uid);
            } else {
                let prefix = &sess.token[..16.min(sess.token.len())];
                actor_id = Some(format!("sess:{}", prefix));
            }
        }
    }

    if actor_id.is_none() {
        actor_id = extract_guest_client_actor(headers);
    }

    let profile = user_id
        .as_deref()
        .and_then(|uid| state.db.get_profile(uid).ok().flatten());

    let (affinity, dismissed) = if let Some(ref aid) = actor_id {
        (
            state.db.get_affinity(aid).unwrap_or_default(),
            state.db.get_dismissed_jobs(aid).unwrap_or_default(),
        )
    } else {
        (Vec::new(), Vec::new())
    };

    (profile, affinity, dismissed)
}

pub async fn jobs_list_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<JobsQuery>,
) -> Result<impl IntoResponse, ApiError> {
    let pairs = state
        .db
        .list_jobs(&query)
        .map_err(|_| ApiError::internal("Daftar lowongan tidak dapat dimuat saat ini."))?;

    let (profile, affinity, dismissed) = read_optional_actor_profile(&state, &headers);
    let dismissed_set: HashSet<&str> = dismissed.iter().map(String::as_str).collect();
    let now_ts = Utc::now().timestamp();

    let exact_edu_mode = query
        .education_mode
        .as_deref()
        .map(str::trim)
        .is_some_and(|m| m.eq_ignore_ascii_case("exact"));
    let filter_edu = query
        .education
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let filter_edu_rank = filter_edu.and_then(edu_rank);
    let query_gender = query
        .gender
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let mut enriched: Vec<EnrichedJob> = pairs
        .into_iter()
        .filter(|(job, _)| !dismissed_set.contains(job.id.as_str()))
        .filter(|(job, _)| {
            if exact_edu_mode {
                return true;
            }
            let Some(user_edu) = filter_edu else {
                return true;
            };
            if user_edu.eq_ignore_ascii_case("semua") {
                return true;
            }
            match (filter_edu_rank, edu_rank(&job.education)) {
                (Some(u_rank), Some(j_rank)) => j_rank <= u_rank,
                (Some(_), None) => true,
                (None, _) => {
                    job.education.trim().is_empty()
                        || job.education.to_lowercase().contains(&user_edu.to_lowercase())
                }
            }
        })
        .filter(|(job, _)| match query.age {
            Some(req_age) => !extract_explicit_max_age(job).is_some_and(|max_age| req_age > max_age),
            None => true,
        })
        .map(|(job, company)| {
            let mut item = build_enriched_job(&job, &company, profile.as_ref(), &state.region_tpt);
            let breakdown = compute_match_breakdown(&job, &company, profile.as_ref(), &state.region_tpt);
            let mut fit_score = item.fit_score;

            if !affinity.is_empty() {
                fit_score = learning::score_job_with_affinity(
                    &job,
                    &company,
                    profile.as_ref(),
                    &affinity,
                    &state.region_tpt,
                    now_ts,
                );
                item.fit_score = fit_score;
            }

            let needs_chance_override = !affinity.is_empty()
                || query.age.is_some()
                || query_gender.is_some()
                || (profile.as_ref().is_none_or(|p| p.education.trim().is_empty())
                    && filter_edu.is_some());

            if needs_chance_override {
                let tpt_pct = state.region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
                let eff_gender = query_gender
                    .or_else(|| profile.as_ref().map(|p| p.gender.as_str()))
                    .unwrap_or("");
                let eff_age = query.age.or_else(|| profile.as_ref().and_then(|p| p.age));
                let eff_edu = profile
                    .as_ref()
                    .map(|p| p.education.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .or(filter_edu)
                    .unwrap_or("");
                let eff_domicile = profile
                    .as_ref()
                    .map(|p| p.domicile_region.as_str())
                    .unwrap_or("");

                let (chance, level, total_app, rate) = estimate_chance_fast_with_context(
                    &job,
                    fit_score,
                    tpt_pct,
                    ChanceContext {
                        major_match: breakdown.major_match,
                        gender: eff_gender,
                        age: eff_age,
                        user_education: eff_edu,
                        domicile_region: eff_domicile,
                        preserve_applicant_count: false,
                    },
                );
                item.acceptance_chance = chance;
                item.competition_level = level;
                item.applicant_total = total_app;
                item.estimated_acceptance_rate = rate;
            }
            item
        })
        .collect();

    match query.sort.as_deref().unwrap_or("default") {
        "fit" => enriched.sort_by(|a, b| {
            b.fit_score
                .cmp(&a.fit_score)
                .then_with(|| b.posted_at.cmp(&a.posted_at))
        }),
        "chance" => enriched.sort_by(|a, b| {
            b.acceptance_chance
                .cmp(&a.acceptance_chance)
                .then_with(|| b.fit_score.cmp(&a.fit_score))
        }),
        "salary-desc" => enriched.sort_by(|a, b| {
            let sa = a.salary.map(|s| s[1]).unwrap_or(0);
            let sb = b.salary.map(|s| s[1]).unwrap_or(0);
            sb.cmp(&sa).then_with(|| b.posted_at.cmp(&a.posted_at))
        }),
        "salary-asc" => enriched.sort_by(|a, b| {
            let sa = a.salary.map(|s| s[0]).unwrap_or(u64::MAX);
            let sb = b.salary.map(|s| s[0]).unwrap_or(u64::MAX);
            sa.cmp(&sb).then_with(|| b.posted_at.cmp(&a.posted_at))
        }),
        "title" => enriched.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase())),
        _ => {
            // Default already ordered by posted_at DESC, updated_at DESC from SQLite.
        }
    }

    let total = enriched.len();
    let limit = query.limit.unwrap_or(24).clamp(1, 100);
    let total_pages = if total == 0 {
        1
    } else {
        (total + limit - 1) / limit
    };
    let page = query.page.unwrap_or(1).clamp(1, total_pages);
    let start = (page - 1) * limit;
    let paged: Vec<EnrichedJob> = enriched.into_iter().skip(start).take(limit).collect();

    let sources = state.db.list_distinct_sources().unwrap_or_default();
    let synced_at = state
        .db
        .get_latest_sync()
        .ok()
        .flatten()
        .and_then(|s| s.finished_at.or(Some(s.started_at)));

    Ok((
        StatusCode::OK,
        Json(JobsListResponse {
            jobs: paged,
            total,
            page,
            limit,
            total_pages,
            synced_at,
            sources,
        }),
    ))
}

pub async fn job_detail_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, ApiError> {
    let job_id = id.trim();
    if job_id.is_empty() || job_id.len() > 128 || job_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Identitas lowongan tidak valid."));
    }

    let Some((job, company)) = state
        .db
        .get_job_and_company(job_id)
        .map_err(|_| ApiError::internal("Detail lowongan tidak dapat dimuat."))?
    else {
        return Err(ApiError::not_found("Lowongan tidak ditemukan."));
    };

    let (profile, affinity, _dismissed) = read_optional_actor_profile(&state, &headers);
    let activity = state.db.get_job_activity_daily(job_id, 30).unwrap_or_default();

    let (trends, match_breakdown, acceptance_chance, competition_level, applicant_total, est_rate) =
        compute_trends_and_chance(
            &state.root,
            state.r_available,
            &job,
            &company,
            profile.as_ref(),
            &activity,
            &state.region_tpt,
        )
        .await;

    let mut enriched_job = build_enriched_job(&job, &company, profile.as_ref(), &state.region_tpt);
    enriched_job.fit_score = match_breakdown.overall;
    enriched_job.acceptance_chance = acceptance_chance;
    enriched_job.competition_level = competition_level;
    enriched_job.applicant_total = applicant_total;
    enriched_job.estimated_acceptance_rate = est_rate;

    let company_jobs = state
        .db
        .get_company_with_jobs(&company.id)
        .ok()
        .flatten()
        .map(|(_, jobs)| jobs)
        .unwrap_or_else(|| vec![job.clone()]);
    let company_activity = state
        .db
        .get_company_activity_daily(&company.id, 30)
        .unwrap_or_default();
    let enriched_company = build_enriched_company_with_metrics(
        &company,
        &company_jobs,
        profile.as_ref(),
        &affinity,
        &company_activity,
        &state.region_tpt,
        false,
    );

    Ok((
        StatusCode::OK,
        Json(JobDetailResponse {
            job: enriched_job,
            company: enriched_company,
            trends,
            match_breakdown,
        }),
    ))
}

pub async fn companies_list_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<CompaniesQuery>,
) -> Result<impl IntoResponse, ApiError> {
    let rows = state
        .db
        .list_companies(
            query.q.as_deref(),
            query.sector.as_deref(),
            query.region_id.as_deref(),
        )
        .map_err(|_| ApiError::internal("Daftar perusahaan tidak dapat dimuat."))?;

    let (profile, affinity, _dismissed) = read_optional_actor_profile(&state, &headers);
    let grouped_jobs = state
        .db
        .list_all_jobs_grouped_by_company()
        .unwrap_or_default();
    let grouped_activity = state
        .db
        .list_company_activity_totals_daily(30)
        .unwrap_or_default();

    let companies: Vec<_> = rows
        .into_iter()
        .map(|(company, _count)| {
            let jobs = grouped_jobs
                .get(&company.id)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let activity = grouped_activity
                .get(&company.id)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            build_enriched_company_with_metrics(
                &company,
                jobs,
                profile.as_ref(),
                &affinity,
                activity,
                &state.region_tpt,
                !jobs.is_empty(),
            )
        })
        .collect();
    let total = companies.len();

    Ok((
        StatusCode::OK,
        Json(CompaniesResponse { companies, total }),
    ))
}

pub async fn company_detail_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, ApiError> {
    let company_id = id.trim();
    if company_id.is_empty() || company_id.len() > 128 || company_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Identitas perusahaan tidak valid."));
    }

    let Some((company, jobs)) = state
        .db
        .get_company_with_jobs(company_id)
        .map_err(|_| ApiError::internal("Profil perusahaan tidak dapat dimuat."))?
    else {
        return Err(ApiError::not_found("Perusahaan tidak ditemukan."));
    };

    let (profile, affinity, _dismissed) = read_optional_actor_profile(&state, &headers);
    let now_ts = Utc::now().timestamp();
    let enriched_jobs: Vec<EnrichedJob> = jobs
        .iter()
        .map(|job| {
            let mut item = build_enriched_job(job, &company, profile.as_ref(), &state.region_tpt);
            if !affinity.is_empty() {
                let breakdown =
                    compute_match_breakdown(job, &company, profile.as_ref(), &state.region_tpt);
                let personalized_fit = learning::score_job_with_affinity(
                    job,
                    &company,
                    profile.as_ref(),
                    &affinity,
                    &state.region_tpt,
                    now_ts,
                );
                let tpt_pct = state.region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
                let (chance, level, total_app, rate) = estimate_chance_fast_with_profile(
                    job,
                    personalized_fit,
                    tpt_pct,
                    breakdown.major_match,
                    profile.as_ref(),
                );
                item.fit_score = personalized_fit;
                item.acceptance_chance = chance;
                item.competition_level = level;
                item.applicant_total = total_app;
                item.estimated_acceptance_rate = rate;
            }
            item
        })
        .collect();

    let activity = state
        .db
        .get_company_activity_daily(company_id, 30)
        .unwrap_or_default();
    let (enriched_company, trends) = compute_company_trends_and_chance(
        &state.root,
        state.r_available,
        &company,
        &jobs,
        profile.as_ref(),
        &affinity,
        &activity,
        &state.region_tpt,
    )
    .await;

    Ok((
        StatusCode::OK,
        Json(CompanyDetailResponse {
            company: enriched_company,
            jobs: enriched_jobs,
            ats_platforms: company.ats_platforms,
            trends,
        }),
    ))
}

pub async fn sync_trigger_handler(
    State(state): State<AppState>,
) -> Result<impl IntoResponse, ApiError> {
    if state.sync_running.load(Ordering::SeqCst) {
        return Err(ApiError::conflict(
            "Sinkronisasi lowongan sedang berlangsung. Tunggu beberapa saat.",
        ));
    }

    let record = sync::run_full_sync(&state)
        .await
        .map_err(|err| ApiError::internal(format!("Sinkronisasi gagal: {}", err)))?;

    Ok((StatusCode::OK, Json(record)))
}

pub async fn sync_status_handler(
    State(state): State<AppState>,
) -> Result<impl IntoResponse, ApiError> {
    let running = state.sync_running.load(Ordering::SeqCst);
    let last_run = state.db.get_latest_sync().ok().flatten();
    let (total_jobs, total_companies) = state.db.count_totals().unwrap_or((0, 0));

    Ok((
        StatusCode::OK,
        Json(SyncStatusResponse {
            running,
            last_run,
            total_jobs,
            total_companies,
        }),
    ))
}

pub async fn health_handler() -> impl IntoResponse {
    (StatusCode::OK, Json(serde_json::json!({ "ok": true })))
}

fn env_bool_flag(name: &str) -> Option<bool> {
    std::env::var(name).ok().and_then(|val| {
        let lower = val.trim().to_ascii_lowercase();
        match lower.as_str() {
            "1" | "true" | "yes" => Some(true),
            "0" | "false" | "no" => Some(false),
            _ => None,
        }
    })
}

fn tunnel_config_from_env() -> (bool, Vec<String>) {
    let explicit_flag = env_bool_flag("TALENTGAGE_ALLOW_TUNNEL");
    if explicit_flag == Some(false) {
        return (false, Vec::new());
    }
    let allow_tunnel = explicit_flag.unwrap_or(false);
    let public_hosts: Vec<String> = std::env::var("TALENTGAGE_PUBLIC_HOSTS")
        .ok()
        .map(|raw| {
            raw.split(',')
                .map(|item| item.trim().to_ascii_lowercase())
                .filter(|item| !item.is_empty())
                .collect()
        })
        .unwrap_or_default();
    (allow_tunnel, public_hosts)
}

fn parse_host_header(host: &str) -> Option<(String, Option<u16>)> {
    let lower = host.trim().to_ascii_lowercase();
    if lower.is_empty()
        || lower.chars().any(|c| {
            c.is_whitespace() || matches!(c, '@' | '/' | '\\' | '?' | '#' | ',')
        })
    {
        return None;
    }

    if lower.starts_with('[') {
        let end_bracket = lower.find(']')?;
        let host_part = &lower[..=end_bracket];
        let rest = &lower[end_bracket + 1..];
        let port = if rest.is_empty() {
            None
        } else if let Some(port_str) = rest.strip_prefix(':') {
            let parsed = port_str.parse::<u16>().ok()?;
            if parsed == 0 {
                return None;
            }
            Some(parsed)
        } else {
            return None;
        };
        return Some((host_part.to_string(), port));
    }

    let (hostname, port) = match lower.split_once(':') {
        Some((h, p)) => {
            if p.contains(':') || p.is_empty() {
                return None;
            }
            let parsed = p.parse::<u16>().ok()?;
            if parsed == 0 {
                return None;
            }
            (h, Some(parsed))
        }
        None => (lower.as_str(), None),
    };

    if hostname.is_empty()
        || hostname.starts_with('.')
        || hostname.ends_with('.')
        || hostname.starts_with('-')
        || hostname.ends_with('-')
        || hostname.contains("..")
        || !hostname
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
    {
        return None;
    }

    Some((hostname.to_string(), port))
}

fn is_allowed_local_host(host: &str, port: u16) -> bool {
    let lower = host.trim().to_ascii_lowercase();
    let expected_ip = format!("127.0.0.1:{}", port);
    let expected_name = format!("localhost:{}", port);
    let expected_ipv6 = format!("[::1]:{}", port);
    if lower == expected_ip || lower == expected_name || lower == expected_ipv6 {
        return true;
    }
    if port == 80 && (lower == "127.0.0.1" || lower == "localhost" || lower == "[::1]") {
        return true;
    }
    false
}

pub fn is_allowed_request_host_with_config(
    host_header: &str,
    expected_port: u16,
    allow_tunnel: bool,
    public_hosts: &[String],
) -> bool {
    if is_allowed_local_host(host_header, expected_port) {
        return true;
    }
    if !allow_tunnel && public_hosts.is_empty() {
        return false;
    }

    let Some((hostname, opt_port)) = parse_host_header(host_header) else {
        return false;
    };

    if hostname == "localhost" || hostname == "127.0.0.1" || hostname == "[::1]" {
        return false;
    }

    let port_ok_for_tunnel =
        opt_port.is_none() || opt_port == Some(443) || opt_port == Some(expected_port);

    if !public_hosts.is_empty() {
        for entry in public_hosts {
            let Some((allowed_host, allowed_port)) = parse_host_header(entry) else {
                continue;
            };
            if allowed_host == hostname {
                let port_matches = match allowed_port {
                    Some(ap) => opt_port == Some(ap) || (ap == 443 && opt_port.is_none()),
                    None => port_ok_for_tunnel,
                };
                if port_matches {
                    return true;
                }
            }
        }
    }

    if !allow_tunnel || !port_ok_for_tunnel {
        return false;
    }

    const TRUSTED_TUNNEL_SUFFIXES: &[&str] = &[
        ".trycloudflare.com",
        ".ts.net",
        ".ngrok-free.app",
        ".ngrok-free.dev",
    ];
    TRUSTED_TUNNEL_SUFFIXES
        .iter()
        .any(|suffix| hostname.ends_with(suffix) && hostname.len() > suffix.len())
}

fn matches_https_same_host(raw_url: &str, expected_hostname: &str) -> bool {
    let Ok(parsed) = Url::parse(raw_url.trim()) else {
        return false;
    };
    if parsed.scheme() != "https" {
        return false;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    if parsed.port().is_some_and(|p| p != 443) {
        return false;
    }
    parsed
        .host_str()
        .is_some_and(|h| h.eq_ignore_ascii_case(expected_hostname))
}

pub fn is_allowed_tunnel_mutating_headers(
    host_header: &str,
    origin: Option<&str>,
    referer: Option<&str>,
    sec_fetch_site: Option<&str>,
) -> bool {
    if let Some(site) = sec_fetch_site.map(str::trim).filter(|s| !s.is_empty()) {
        let lower = site.to_ascii_lowercase();
        if lower == "cross-site" || (lower != "same-origin" && lower != "none") {
            return false;
        }
    }

    let Some((req_hostname, _)) = parse_host_header(host_header) else {
        return false;
    };

    if let Some(raw_origin) = origin.map(str::trim).filter(|o| !o.is_empty()) {
        if !raw_origin.eq_ignore_ascii_case("null") {
            return matches_https_same_host(raw_origin, &req_hostname);
        }
    }

    if let Some(raw_referer) = referer.map(str::trim).filter(|r| !r.is_empty()) {
        return matches_https_same_host(raw_referer, &req_hostname);
    }

    false
}

fn is_allowed_local_origin(origin: &str, port: u16) -> bool {
    let lower = origin.trim().to_ascii_lowercase();
    let expected_ip = format!("http://127.0.0.1:{}", port);
    let expected_name = format!("http://localhost:{}", port);
    let expected_ipv6 = format!("http://[::1]:{}", port);
    if lower == expected_ip
        || lower == expected_name
        || lower == expected_ipv6
        || lower == "http://localhost:5173"
        || lower == "http://127.0.0.1:5173"
        || lower == "http://[::1]:5173"
    {
        return true;
    }
    if port == 80
        && (lower == "http://127.0.0.1"
            || lower == "http://localhost"
            || lower == "http://[::1]")
    {
        return true;
    }
    false
}

fn is_allowed_mutating_headers(
    origin: Option<&str>,
    referer: Option<&str>,
    sec_fetch_site: Option<&str>,
    custom_req_header: Option<&str>,
    port: u16,
) -> bool {
    if let Some(site) = sec_fetch_site.map(str::trim).filter(|s| !s.is_empty()) {
        let lower = site.to_ascii_lowercase();
        if lower != "same-origin" && lower != "none" {
            return false;
        }
    }

    if let Some(raw_origin) = origin.map(str::trim).filter(|o| !o.is_empty()) {
        if !raw_origin.eq_ignore_ascii_case("null") {
            return is_allowed_local_origin(raw_origin, port);
        }
    }

    if let Some(raw_referer) = referer.map(str::trim).filter(|r| !r.is_empty()) {
        let Some(parsed) = Url::parse(raw_referer).ok() else {
            return false;
        };
        let ref_origin = parsed.origin().ascii_serialization();
        if !is_allowed_local_origin(&ref_origin, port) {
            return false;
        }
    }

    let sec_same_origin = sec_fetch_site
        .map(|s| s.trim().eq_ignore_ascii_case("same-origin"))
        .unwrap_or(false);
    let has_custom_header = custom_req_header
        .map(|v| v.trim() == "1")
        .unwrap_or(false);

    sec_same_origin || has_custom_header
}

pub async fn host_and_origin_guard(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let (allow_tunnel, public_hosts) = tunnel_config_from_env();
    let host_val = req
        .headers()
        .get(HOST)
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .map(str::to_string);

    let Some(host_str) = host_val.as_deref() else {
        return ApiError::forbidden("Host permintaan tidak diizinkan oleh server lokal.")
            .into_response();
    };

    if !is_allowed_request_host_with_config(host_str, state.port, allow_tunnel, &public_hosts) {
        return ApiError::forbidden("Host permintaan tidak diizinkan oleh server lokal.")
            .into_response();
    }

    let is_local = is_allowed_local_host(host_str, state.port);
    let method = req.method();
    if *method == Method::POST
        || *method == Method::PUT
        || *method == Method::PATCH
        || *method == Method::DELETE
    {
        let origin_val = req.headers().get(ORIGIN).and_then(|v| v.to_str().ok());
        let referer_val = req.headers().get(REFERER).and_then(|v| v.to_str().ok());
        let sec_fetch_site = req
            .headers()
            .get("sec-fetch-site")
            .and_then(|v| v.to_str().ok());
        let custom_req = req
            .headers()
            .get("x-talentgage-request")
            .and_then(|v| v.to_str().ok());

        let allowed = if is_local {
            is_allowed_mutating_headers(
                origin_val,
                referer_val,
                sec_fetch_site,
                custom_req,
                state.port,
            )
        } else {
            is_allowed_tunnel_mutating_headers(host_str, origin_val, referer_val, sec_fetch_site)
        };

        if !allowed {
            return ApiError::forbidden(
                "Asal permintaan tidak sesuai dengan alamat server.",
            )
            .into_response();
        }
    }

    next.run(req).await
}

fn is_https_forwarded_request(headers: &HeaderMap) -> bool {
    headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.to_ascii_lowercase().contains("https"))
}

fn apply_security_headers(headers: &mut HeaderMap, is_https_forwarded: bool) {
    if is_https_forwarded {
        let updated_cookies: Vec<HeaderValue> = headers
            .get_all(SET_COOKIE)
            .iter()
            .filter_map(|val| val.to_str().ok())
            .filter_map(|raw| {
                let has_secure = raw
                    .split(';')
                    .any(|part| part.trim().eq_ignore_ascii_case("secure"));
                let next_val = if has_secure {
                    raw.to_string()
                } else {
                    format!("{}; Secure", raw)
                };
                HeaderValue::from_str(&next_val).ok()
            })
            .collect();
        if !updated_cookies.is_empty() {
            headers.remove(SET_COOKIE);
            for val in updated_cookies {
                headers.append(SET_COOKIE, val);
            }
        }
    }

    headers.insert(
        "X-Content-Type-Options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("X-Frame-Options", HeaderValue::from_static("DENY"));
    headers.insert("Referrer-Policy", HeaderValue::from_static("same-origin"));
    headers.insert(
        "Content-Security-Policy",
        HeaderValue::from_static(
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        ),
    );
}

pub async fn security_headers_middleware(req: Request, next: Next) -> Response {
    let is_https_forwarded = is_https_forwarded_request(req.headers());
    let mut resp = next.run(req).await;
    apply_security_headers(resp.headers_mut(), is_https_forwarded);
    resp
}

fn sanitize_rel_path(req_path: &str) -> Option<PathBuf> {
    let trimmed = req_path.trim_start_matches('/');
    if trimmed.contains('\\') || trimmed.contains('\0') {
        return None;
    }
    let mut rel = PathBuf::new();
    for comp in StdPath::new(trimmed).components() {
        match comp {
            Component::Normal(seg) => rel.push(seg),
            Component::CurDir => {}
            _ => return None,
        }
    }
    Some(rel)
}

fn content_type_for_path(path: &StdPath) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("html") => "text/html; charset=utf-8",
        Some("js") | Some("mjs") => "application/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

async fn serve_file_response(path: &StdPath, cache_header: &'static str) -> Option<Response> {
    let bytes = tokio::fs::read(path).await.ok()?;
    let ctype = content_type_for_path(path);
    let mut resp = (StatusCode::OK, bytes).into_response();
    resp.headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static(ctype));
    resp.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static(cache_header));
    Some(resp)
}

pub async fn static_fallback_handler(State(state): State<AppState>, req: Request) -> Response {
    let req_path = req.uri().path().to_string();

    if req_path.starts_with("/api/") || req_path == "/api" {
        return ApiError::not_found("Endpoint API tidak ditemukan.").into_response();
    }

    if req.method() != Method::GET && req.method() != Method::HEAD {
        return ApiError::new(
            StatusCode::METHOD_NOT_ALLOWED,
            "METHOD_NOT_ALLOWED",
            "Metode permintaan tidak didukung pada rute ini.",
        )
        .into_response();
    }

    let Some(rel) = sanitize_rel_path(&req_path) else {
        return ApiError::bad_request("Jalur berkas tidak valid.").into_response();
    };

    let dist_dir = state.root.join("frontend/dist");
    let public_dir = state.root.join("frontend/public");

    if !rel.as_os_str().is_empty() {
        let dist_candidate = dist_dir.join(&rel);
        if dist_candidate.is_file() {
            let cache = if req_path.starts_with("/assets/") {
                "public, max-age=31536000, immutable"
            } else if req_path.starts_with("/data/") {
                "public, max-age=300"
            } else {
                "no-cache"
            };
            if let Some(resp) = serve_file_response(&dist_candidate, cache).await {
                return resp;
            }
        }

        if req_path.starts_with("/data/") {
            let public_candidate = public_dir.join(&rel);
            if public_candidate.is_file() {
                if let Some(resp) =
                    serve_file_response(&public_candidate, "public, max-age=300").await
                {
                    return resp;
                }
            }
        }
    }

    let is_asset_like = rel.extension().is_some()
        || req_path.starts_with("/assets/")
        || req_path.starts_with("/data/");
    if !is_asset_like {
        let index_path = dist_dir.join("index.html");
        if let Some(resp) = serve_file_response(&index_path, "no-cache").await {
            return resp;
        }
    }

    (
        StatusCode::NOT_FOUND,
        "Berkas antarmuka belum tersedia. Jalankan build frontend terlebih dahulu.",
    )
        .into_response()
}

pub fn build_router(state: AppState) -> Router {
    let api_router = Router::new()
        .route("/api/health", get(health_handler))
        .route("/api/auth/session", get(auth::session_handler))
        .route("/api/auth/register", post(auth::register_handler))
        .route("/api/auth/login", post(auth::login_handler))
        .route("/api/auth/logout", post(auth::logout_handler))
        .route("/api/auth/delete", post(auth::delete_account_handler))
        .route("/api/profile", post(auth::save_profile_handler))
        .route("/api/saved", post(auth::toggle_saved_handler))
        .route("/api/jobs", get(jobs_list_handler))
        .route("/api/jobs/{id}", get(job_detail_handler))
        .route("/api/companies", get(companies_list_handler))
        .route("/api/companies/{id}", get(company_detail_handler))
        .route("/api/companies/{slug}/logo", get(logos::logo_handler))
        .route("/api/logos/{slug}", get(logos::logo_handler))
        .route("/api/sync", post(sync_trigger_handler))
        .route("/api/sync/status", get(sync_status_handler))
        .route("/api/events", post(learning::record_events_handler))
        .route("/api/recommendations", get(learning::recommendations_handler))
        .route("/api/search/suggest", get(learning::search_suggest_handler))
        .route(
            "/api/ai/config",
            get(ai::get_config_handler)
                .post(ai::save_config_handler)
                .delete(ai::delete_config_handler),
        )
        .route("/api/ai/test", post(ai::test_config_handler))
        .route("/api/ai/openrouter/start", get(ai::openrouter_start_handler))
        .route(
            "/api/ai/openrouter/exchange",
            post(ai::openrouter_exchange_handler),
        )
        .route("/api/ai/match", post(ai::ai_match_handler))
        .route("/api/ai/cv", post(ai::ai_cv_handler))
        .route("/api/ai/seeker", post(chat::smart_ai_seeker_handler))
        .route("/api/subscription/plans", get(subscription::plans_handler))
        .route("/api/subscription/me", get(subscription::me_handler))
        .route(
            "/api/subscription/checkout",
            post(subscription::checkout_handler),
        )
        .route(
            "/api/subscription/confirm",
            post(subscription::confirm_demo_handler),
        )
        .route(
            "/api/subscription/confirm-demo",
            post(subscription::confirm_demo_handler),
        )
        .route(
            "/api/subscription/cancel",
            post(subscription::cancel_handler),
        )
        .route(
            "/api/chat/messages",
            get(chat::messages_handler)
                .post(chat::send_handler)
                .delete(chat::clear_handler),
        )
        .route("/api/chat/send", post(chat::send_handler))
        .route("/api/chat/pin", post(chat::pin_handler));

    api_router
        .fallback(static_fallback_handler)
        .layer(middleware::from_fn_with_state(
            state.clone(),
            host_and_origin_guard,
        ))
        .layer(middleware::from_fn(security_headers_middleware))
        .with_state(state)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_and_origin_validation_accepts_paired_loopback() {
        assert!(is_allowed_local_host("127.0.0.1:8765", 8765));
        assert!(is_allowed_local_host("localhost:8765", 8765));
        assert!(is_allowed_local_host("LOCALHOST:8765", 8765));
        assert!(!is_allowed_local_host("evil.com:8765", 8765));
        assert!(!is_allowed_local_host("127.0.0.1:9999", 8765));

        assert!(is_allowed_local_origin("http://127.0.0.1:8765", 8765));
        assert!(is_allowed_local_origin("http://localhost:8765", 8765));
        assert!(!is_allowed_local_origin("https://evil.com", 8765));
        assert!(!is_allowed_local_origin("http://127.0.0.1:9999", 8765));
    }

    #[test]
    fn host_and_origin_validation_accepts_ipv6_loopback() {
        assert!(is_allowed_local_host("[::1]:8765", 8765));
        assert!(is_allowed_local_host("[::1]", 80));
        assert!(!is_allowed_local_host("[::1]:9999", 8765));

        assert!(is_allowed_local_origin("http://[::1]:8765", 8765));
        assert!(is_allowed_local_origin("http://[::1]:5173", 8765));
        assert!(is_allowed_local_origin("http://localhost:5173", 8765));
        assert!(is_allowed_local_origin("http://127.0.0.1:5173", 8765));
        assert!(is_allowed_local_origin("http://[::1]", 80));
        assert!(!is_allowed_local_origin("http://[::1]:9999", 8765));
    }

    #[test]
    fn mutating_header_guard_handles_browser_origin_quirks_safely() {
        assert!(is_allowed_mutating_headers(
            Some("http://localhost:8765"),
            None,
            None,
            None,
            8765
        ));
        assert!(!is_allowed_mutating_headers(
            Some("https://evil.example"),
            None,
            None,
            None,
            8765
        ));
        assert!(is_allowed_mutating_headers(
            Some("null"),
            None,
            None,
            Some("1"),
            8765
        ));
        assert!(is_allowed_mutating_headers(
            None,
            None,
            Some("same-origin"),
            None,
            8765
        ));
        assert!(!is_allowed_mutating_headers(
            None,
            None,
            Some("cross-site"),
            Some("1"),
            8765
        ));
        assert!(!is_allowed_mutating_headers(None, None, None, None, 8765));
        assert!(!is_allowed_mutating_headers(
            Some("null"),
            Some("https://evil.example/x"),
            None,
            Some("1"),
            8765
        ));
        assert!(!is_allowed_mutating_headers(
            Some("null"),
            Some("http://localhost:8765@evil.example/x"),
            None,
            Some("1"),
            8765
        ));
    }

    #[test]
    fn sanitize_rel_path_blocks_traversal() {
        assert_eq!(sanitize_rel_path("/"), Some(PathBuf::new()));
        assert_eq!(
            sanitize_rel_path("/assets/app.js"),
            Some(PathBuf::from("assets/app.js"))
        );
        assert!(sanitize_rel_path("/../etc/passwd").is_none());
        assert!(sanitize_rel_path("/assets\\app.js").is_none());
    }

    #[test]
    fn tunnel_host_validation_supports_trusted_suffixes_and_public_hosts() {
        assert!(!is_allowed_request_host_with_config(
            "demo.trycloudflare.com",
            8765,
            false,
            &[]
        ));
        assert!(is_allowed_request_host_with_config(
            "demo.trycloudflare.com",
            8765,
            true,
            &[]
        ));
        assert!(is_allowed_request_host_with_config(
            "laptop.tail123.ts.net:443",
            8765,
            true,
            &[]
        ));
        assert!(is_allowed_request_host_with_config(
            "abc123.ngrok-free.app",
            8765,
            true,
            &[]
        ));
        assert!(is_allowed_request_host_with_config(
            "abc123.ngrok-free.dev",
            8765,
            true,
            &[]
        ));
        assert!(is_allowed_request_host_with_config(
            "demo.talentgage.id",
            8765,
            true,
            &["demo.talentgage.id".to_string()]
        ));
        assert!(is_allowed_request_host_with_config(
            "demo.talentgage.id:443",
            8765,
            true,
            &["demo.talentgage.id".to_string()]
        ));

        assert!(!is_allowed_request_host_with_config(
            "evil.com",
            8765,
            true,
            &[]
        ));
        assert!(!is_allowed_request_host_with_config(
            "eviltrycloudflare.com",
            8765,
            true,
            &[]
        ));
        assert!(!is_allowed_request_host_with_config(
            "localhost:9999",
            8765,
            true,
            &[]
        ));
        assert!(!is_allowed_request_host_with_config(
            "demo.trycloudflare.com@evil.com",
            8765,
            true,
            &[]
        ));
    }

    #[test]
    fn tunnel_mutating_headers_require_https_same_host_and_block_cross_site() {
        assert!(is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com",
            Some("https://DEMO.trycloudflare.com"),
            None,
            Some("same-origin")
        ));
        assert!(is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com:443",
            None,
            Some("https://demo.trycloudflare.com/gagi"),
            Some("same-origin")
        ));
        assert!(!is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com",
            Some("http://demo.trycloudflare.com"),
            None,
            Some("same-origin")
        ));
        assert!(!is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com",
            Some("https://other.trycloudflare.com"),
            None,
            Some("same-origin")
        ));
        assert!(!is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com",
            Some("https://demo.trycloudflare.com"),
            None,
            Some("cross-site")
        ));
        assert!(!is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com",
            Some("https://demo.trycloudflare.com@evil.com"),
            None,
            Some("same-origin")
        ));
        assert!(!is_allowed_tunnel_mutating_headers(
            "demo.trycloudflare.com",
            None,
            None,
            Some("same-origin")
        ));
    }

    #[test]
    fn security_headers_appends_secure_to_set_cookie_when_https_forwarded() {
        let mut req_headers_https = HeaderMap::new();
        req_headers_https.insert("x-forwarded-proto", HeaderValue::from_static("https"));
        assert!(is_https_forwarded_request(&req_headers_https));
        assert!(!is_https_forwarded_request(&HeaderMap::new()));

        let mut resp_headers = HeaderMap::new();
        resp_headers.append(
            SET_COOKIE,
            HeaderValue::from_static("talentgage_sid=abc; HttpOnly; SameSite=Lax"),
        );
        resp_headers.append(
            SET_COOKIE,
            HeaderValue::from_static("already_sec=1; Secure; Path=/"),
        );
        apply_security_headers(&mut resp_headers, true);

        let cookies: Vec<String> = resp_headers
            .get_all(SET_COOKIE)
            .iter()
            .map(|v| v.to_str().unwrap().to_string())
            .collect();
        assert_eq!(cookies.len(), 2);
        assert!(cookies[0].ends_with("; Secure"));
        assert_eq!(cookies[1], "already_sec=1; Secure; Path=/");

        let mut http_headers = HeaderMap::new();
        http_headers.append(
            SET_COOKIE,
            HeaderValue::from_static("talentgage_sid=abc; HttpOnly; SameSite=Lax"),
        );
        apply_security_headers(&mut http_headers, false);
        let http_cookies: Vec<String> = http_headers
            .get_all(SET_COOKIE)
            .iter()
            .map(|v| v.to_str().unwrap().to_string())
            .collect();
        assert_eq!(http_cookies[0], "talentgage_sid=abc; HttpOnly; SameSite=Lax");
    }
}
