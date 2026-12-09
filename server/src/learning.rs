use std::collections::{HashMap, HashSet};

use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};

use crate::auth::{extract_actor_ids, ApiError};
use crate::models::{
    AffinityEntry, AppState, CompanyRecord, EnrichedJob, FullProfile, JobRecord, JobsQuery,
    RecommendationResponse, SearchSuggestResponse, SuggestedChip, UserEventInput,
};
use crate::r_bridge::{
    build_enriched_job, compute_match_breakdown, estimate_chance_fast_with_profile,
};

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum EventsRequestBody {
    Batch { events: Vec<UserEventInput> },
    Single(UserEventInput),
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordEventsResponse {
    pub ok: bool,
    pub recorded: usize,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SuggestQuery {
    pub q: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RecommendQuery {
    pub limit: Option<usize>,
}

pub fn event_weight_and_canonical(raw_type: &str) -> Option<(&'static str, f64)> {
    match raw_type.trim().to_lowercase().as_str() {
        "apply_click" | "apply" | "click_apply" => Some(("apply", 5.0)),
        "save_job" | "save" => Some(("save", 4.0)),
        "view_job" | "view" => Some(("view", 2.0)),
        "search" => Some(("search", 1.5)),
        "filter" => Some(("filter", 1.2)),
        "dismiss_job" | "dismiss" => Some(("dismiss", -6.0)),
        "unsave" => Some(("unsave", -2.0)),
        _ => None,
    }
}

pub fn time_decay_factor(age_days: f64) -> f64 {
    0.5_f64.powf(age_days.max(0.0) / 14.0)
}

fn job_age_days(posted_at: &str, now_ts: i64) -> Option<f64> {
    let parsed_dt = DateTime::parse_from_rfc3339(posted_at)
        .map(|dt| dt.with_timezone(&Utc))
        .ok()
        .or_else(|| {
            NaiveDate::parse_from_str(posted_at.get(..10).unwrap_or(posted_at), "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(12, 0, 0))
                .map(|ndt| DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc))
        })?;
    let age_secs = (now_ts - parsed_dt.timestamp()).max(0) as f64;
    Some(age_secs / 86400.0)
}

fn extract_role_tokens(title: &str) -> Vec<String> {
    const STOPWORDS: &[&str] = &[
        "dan", "di", "untuk", "yang", "atau", "the", "and", "of", "in", "for", "senior",
        "junior", "intern", "magang", "staff", "staf", "pt", "cv",
    ];
    let mut out = Vec::new();
    let full = title.trim().to_lowercase();
    if full.len() >= 3 {
        out.push(full);
    }
    for word in title.split(|c: char| !c.is_alphanumeric()) {
        let w = word.trim().to_lowercase();
        if w.len() >= 4 && !STOPWORDS.contains(&w.as_str()) {
            out.push(w);
        }
    }
    out.truncate(5);
    out
}

pub fn score_job_with_affinity(
    job: &JobRecord,
    company: &CompanyRecord,
    profile: Option<&FullProfile>,
    affinity: &[AffinityEntry],
    region_tpt: &HashMap<String, f64>,
    now_ts: i64,
) -> u8 {
    let base = compute_match_breakdown(job, company, profile, region_tpt).overall as f64;

    let mut profile_context_boost = 0.0_f64;
    if let Some(prof) = profile {
        let dom = prof.domicile_region.trim();
        if !dom.is_empty() && dom.eq_ignore_ascii_case(job.region_id.trim()) {
            profile_context_boost += 3.0;
        }
        let cv_lower = prof.cv_text.trim().to_lowercase();
        if !cv_lower.is_empty() {
            let cv_skill_hits = job
                .skills_required
                .iter()
                .filter(|s| {
                    let sn = s.trim().to_lowercase();
                    !sn.is_empty() && cv_lower.contains(&sn)
                })
                .count();
            if cv_skill_hits > 0 {
                profile_context_boost += (cv_skill_hits as f64 * 1.0).min(3.0);
            }
        }
    }

    let title_lower = job.title.to_lowercase();
    let desc_lower = job.description.to_lowercase();
    let company_lower = company.name.to_lowercase();
    let sector_lower = company.sector.to_lowercase();
    let region_lower = job.region_id.to_lowercase();
    let work_mode_lower = job.work_mode.to_lowercase();
    let skills_lower: Vec<String> = job
        .skills_required
        .iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let mut affinity_raw = 0.0_f64;
    for entry in affinity {
        let age_days = ((now_ts - entry.updated_at).max(0) as f64) / 86400.0;
        let decayed = entry.weight * time_decay_factor(age_days);
        let key = entry.item_key.trim().to_lowercase();
        if key.is_empty() {
            continue;
        }

        let matched = match entry.dimension.as_str() {
            "role" => title_lower.contains(&key) || key.contains(&title_lower),
            "keyword" => {
                title_lower.contains(&key)
                    || company_lower.contains(&key)
                    || desc_lower.contains(&key)
                    || skills_lower.iter().any(|s| s.contains(&key))
            }
            "region" => region_lower == key,
            "sector" => !sector_lower.is_empty() && (sector_lower == key || sector_lower.contains(&key)),
            "work_mode" => !work_mode_lower.is_empty() && work_mode_lower == key,
            "skill" => skills_lower
                .iter()
                .any(|s| s == &key || s.contains(&key) || key.contains(s.as_str())),
            _ => false,
        };

        if matched {
            let dim_weight = match entry.dimension.as_str() {
                "role" => 1.0,
                "skill" => 0.85,
                "keyword" => 0.85,
                "region" => 0.75,
                "sector" => 0.65,
                "work_mode" => 0.60,
                _ => 0.5,
            };
            affinity_raw += decayed * dim_weight;
        }
    }

    let affinity_boost = affinity_raw.clamp(-25.0, 25.0);

    let freshness_boost = match job_age_days(&job.posted_at, now_ts) {
        Some(days) if days <= 7.0 => 8.0,
        Some(days) if days <= 30.0 => 4.0,
        _ => 0.0,
    };

    (base + profile_context_boost + affinity_boost + freshness_boost)
        .round()
        .clamp(0.0, 100.0) as u8
}

fn clean_optional(val: Option<&str>, max_chars: usize) -> Option<String> {
    val.map(str::trim)
        .filter(|s| !s.is_empty() && !s.chars().any(|c| c.is_control()))
        .map(|s| s.chars().take(max_chars).collect())
}

pub async fn record_events_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<EventsRequestBody>,
) -> Result<impl IntoResponse, ApiError> {
    let raw_events = match body {
        EventsRequestBody::Batch { events } => events,
        EventsRequestBody::Single(ev) => vec![ev],
    };

    if raw_events.is_empty() || raw_events.len() > 25 {
        return Err(ApiError::bad_request(
            "Daftar peristiwa aktivitas harus berisi 1 hingga 25 item.",
        ));
    }

    let (_user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let daily_decay = Some(0.5_f64.powf(1.0 / 14.0));
    let mut recorded = 0usize;

    for raw in raw_events {
        let Some((canonical_type, weight)) = event_weight_and_canonical(&raw.event_type) else {
            continue;
        };

        let job_id = clean_optional(raw.job_id.as_deref(), 128);
        let query = clean_optional(raw.query.as_deref(), 160);
        let region_id = clean_optional(raw.region_id.as_deref(), 16);
        let sector = clean_optional(raw.sector.as_deref(), 80);
        let work_mode = clean_optional(raw.work_mode.as_deref(), 40);
        let skills: Vec<String> = raw
            .skills
            .iter()
            .filter_map(|s| clean_optional(Some(s), 64))
            .take(15)
            .collect();

        let normalized = UserEventInput {
            event_type: canonical_type.to_string(),
            job_id: job_id.clone(),
            query: query.clone(),
            region_id: region_id.clone(),
            sector: sector.clone(),
            work_mode: work_mode.clone(),
            skills: skills.clone(),
        };

        state
            .db
            .record_event(&actor_id, &normalized)
            .map_err(|_| ApiError::internal("Gagal mencatat aktivitas pencarian."))?;

        if let Some(ref jid) = job_id {
            if let Ok(Some((job, company))) = state.db.get_job_and_company(jid) {
                for role_tok in extract_role_tokens(&job.title) {
                    let _ = state.db.upsert_affinity(
                        &actor_id,
                        "role",
                        &role_tok,
                        weight * 0.7,
                        daily_decay,
                    );
                }
                if !job.region_id.trim().is_empty() {
                    let _ = state.db.upsert_affinity(
                        &actor_id,
                        "region",
                        &job.region_id,
                        weight * 0.6,
                        daily_decay,
                    );
                }
                if !company.sector.trim().is_empty() {
                    let _ = state.db.upsert_affinity(
                        &actor_id,
                        "sector",
                        &company.sector,
                        weight * 0.6,
                        daily_decay,
                    );
                }
                if !job.work_mode.trim().is_empty() {
                    let _ = state.db.upsert_affinity(
                        &actor_id,
                        "work_mode",
                        &job.work_mode,
                        weight * 0.5,
                        daily_decay,
                    );
                }
                for skill in job.skills_required.iter().take(10) {
                    let _ = state.db.upsert_affinity(
                        &actor_id,
                        "skill",
                        skill,
                        weight * 0.55,
                        daily_decay,
                    );
                }
            }
        }

        if let Some(ref q) = query {
            if q.chars().count() >= 2 {
                let _ = state.db.upsert_affinity(
                    &actor_id,
                    "keyword",
                    q,
                    weight,
                    daily_decay,
                );
            }
            for token in q.split_whitespace().take(6) {
                if token.chars().count() >= 3 {
                    let _ = state.db.upsert_affinity(
                        &actor_id,
                        "keyword",
                        token,
                        weight * 0.6,
                        daily_decay,
                    );
                }
            }
        }

        if let Some(ref reg) = region_id {
            let _ = state
                .db
                .upsert_affinity(&actor_id, "region", reg, weight, daily_decay);
        }
        if let Some(ref sec) = sector {
            let _ = state
                .db
                .upsert_affinity(&actor_id, "sector", sec, weight, daily_decay);
        }
        if let Some(ref wm) = work_mode {
            let _ = state
                .db
                .upsert_affinity(&actor_id, "work_mode", wm, weight, daily_decay);
        }
        for skill in &skills {
            let _ = state
                .db
                .upsert_affinity(&actor_id, "skill", skill, weight, daily_decay);
        }

        recorded += 1;
    }

    Ok((
        StatusCode::OK,
        Json(RecordEventsResponse { ok: true, recorded }),
    ))
}

fn region_display_label(region_id: &str) -> String {
    match region_id {
        "3201" => "Kab. Bogor",
        "3202" => "Kab. Sukabumi",
        "3203" => "Kab. Cianjur",
        "3204" => "Kab. Bandung",
        "3205" => "Kab. Garut",
        "3206" => "Kab. Tasikmalaya",
        "3207" => "Kab. Ciamis",
        "3208" => "Kab. Kuningan",
        "3209" => "Kab. Cirebon",
        "3210" => "Kab. Majalengka",
        "3211" => "Kab. Sumedang",
        "3212" => "Kab. Indramayu",
        "3213" => "Kab. Subang",
        "3214" => "Kab. Purwakarta",
        "3215" => "Kab. Karawang",
        "3216" => "Kab. Bekasi",
        "3217" => "Kab. Bandung Barat",
        "3218" => "Kab. Pangandaran",
        "3271" => "Kota Bogor",
        "3272" => "Kota Sukabumi",
        "3273" => "Kota Bandung",
        "3274" => "Kota Cirebon",
        "3275" => "Kota Bekasi",
        "3276" => "Kota Depok",
        "3277" => "Kota Cimahi",
        "3278" => "Kota Tasikmalaya",
        "3279" => "Kota Banjar",
        other => other,
    }
    .to_string()
}

fn title_case(input: &str) -> String {
    input
        .split_whitespace()
        .map(|w| {
            let mut chars = w.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => {
                    let upper: String = first.to_uppercase().collect();
                    format!("{}{}", upper, chars.as_str())
                }
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn rank_recommendations(
    pairs: Vec<(JobRecord, CompanyRecord)>,
    profile: Option<&FullProfile>,
    affinity: &[AffinityEntry],
    dismissed: &[String],
    region_tpt: &HashMap<String, f64>,
    now_ts: i64,
    limit: usize,
) -> Vec<EnrichedJob> {
    let dismissed_set: HashSet<&str> = dismissed.iter().map(String::as_str).collect();

    let mut scored: Vec<(u8, String, EnrichedJob)> = pairs
        .into_iter()
        .filter(|(job, _)| !dismissed_set.contains(job.id.as_str()))
        .map(|(job, company)| {
            let breakdown = compute_match_breakdown(&job, &company, profile, region_tpt);
            let personalized_fit =
                score_job_with_affinity(&job, &company, profile, affinity, region_tpt, now_ts);
            let tpt_pct = region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
            let (acceptance_chance, competition_level, applicant_total, estimated_acceptance_rate) =
                estimate_chance_fast_with_profile(
                    &job,
                    personalized_fit,
                    tpt_pct,
                    breakdown.major_match,
                    profile,
                );
            let posted_key = job.posted_at.clone();
            let mut enriched = build_enriched_job(&job, &company, profile, region_tpt);
            enriched.fit_score = personalized_fit;
            enriched.acceptance_chance = acceptance_chance;
            enriched.competition_level = competition_level;
            enriched.applicant_total = applicant_total;
            enriched.estimated_acceptance_rate = estimated_acceptance_rate;
            (personalized_fit, posted_key, enriched)
        })
        .collect();

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    scored
        .into_iter()
        .take(limit)
        .map(|(_, _, job)| job)
        .collect()
}

fn build_adaptive_chips(
    profile: Option<&FullProfile>,
    affinity: &[AffinityEntry],
    now_ts: i64,
) -> Vec<SuggestedChip> {
    let mut chips: Vec<SuggestedChip> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for entry in affinity {
        let age_days = ((now_ts - entry.updated_at).max(0) as f64) / 86400.0;
        let score = entry.weight * time_decay_factor(age_days);
        if score <= 0.5 {
            continue;
        }
        let dedup_key = format!("{}:{}", entry.dimension, entry.item_key.to_lowercase());
        if !seen.insert(dedup_key) {
            continue;
        }
        let (label, reason) = match entry.dimension.as_str() {
            "region" => (
                region_display_label(&entry.item_key),
                "Wilayah sering Anda telusuri".to_string(),
            ),
            "skill" => (
                title_case(&entry.item_key),
                "Keterampilan dari lowongan yang Anda minati".to_string(),
            ),
            "sector" => (
                title_case(&entry.item_key),
                "Sektor perusahaan yang sering Anda buka".to_string(),
            ),
            "work_mode" => (
                title_case(&entry.item_key),
                "Preferensi mode kerja Anda".to_string(),
            ),
            "role" | "keyword" => (
                title_case(&entry.item_key),
                "Dari riwayat pencarian dan klik Anda".to_string(),
            ),
            _ => continue,
        };
        chips.push(SuggestedChip {
            label,
            kind: entry.dimension.clone(),
            value: entry.item_key.clone(),
            reason,
            score,
        });
    }

    if let Some(prof) = profile {
        for role in &prof.roles {
            let key = format!("role:{}", role.trim().to_lowercase());
            if !role.trim().is_empty() && seen.insert(key) {
                chips.push(SuggestedChip {
                    label: role.clone(),
                    kind: "role".to_string(),
                    value: role.clone(),
                    reason: "Dari minat peran di profil Anda".to_string(),
                    score: 4.5,
                });
            }
        }
        for skill in prof.skills.iter().take(4) {
            let key = format!("skill:{}", skill.trim().to_lowercase());
            if !skill.trim().is_empty() && seen.insert(key) {
                chips.push(SuggestedChip {
                    label: skill.clone(),
                    kind: "skill".to_string(),
                    value: skill.clone(),
                    reason: "Dari keterampilan di profil Anda".to_string(),
                    score: 4.0,
                });
            }
        }
        for reg in prof.regions.iter().take(3) {
            let key = format!("region:{}", reg.trim().to_lowercase());
            if !reg.trim().is_empty() && seen.insert(key) {
                chips.push(SuggestedChip {
                    label: region_display_label(reg),
                    kind: "region".to_string(),
                    value: reg.clone(),
                    reason: "Dari wilayah pilihan di profil Anda".to_string(),
                    score: 3.8,
                });
            }
        }
    }

    chips.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    chips.truncate(10);
    chips
}

pub async fn recommendations_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<RecommendQuery>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let profile = user_id
        .as_deref()
        .and_then(|uid| state.db.get_profile(uid).ok().flatten());

    let affinity = state
        .db
        .get_affinity(&actor_id)
        .map_err(|_| ApiError::internal("Gagal memuat preferensi rekomendasi."))?;
    let dismissed = state
        .db
        .get_dismissed_jobs(&actor_id)
        .map_err(|_| ApiError::internal("Gagal memuat daftar lowongan yang disembunyikan."))?;
    let recent_searches = state
        .db
        .get_recent_searches(&actor_id, 6)
        .unwrap_or_default();
    let pairs = state
        .db
        .list_jobs(&JobsQuery::default())
        .map_err(|_| ApiError::internal("Gagal memuat daftar lowongan untuk rekomendasi."))?;

    let now_ts = Utc::now().timestamp();
    let personalized = profile.is_some() || !affinity.is_empty() || !recent_searches.is_empty();
    let limit = params.limit.unwrap_or(6).clamp(1, 50);
    let jobs = rank_recommendations(
        pairs,
        profile.as_ref(),
        &affinity,
        &dismissed,
        &state.region_tpt,
        now_ts,
        limit,
    );
    let chips = build_adaptive_chips(profile.as_ref(), &affinity, now_ts);

    Ok((
        StatusCode::OK,
        Json(RecommendationResponse {
            jobs,
            chips,
            recent_searches,
            personalized,
        }),
    ))
}

pub async fn search_suggest_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(params): Query<SuggestQuery>,
) -> Result<impl IntoResponse, ApiError> {
    let (_user_id, actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let q_norm = params
        .q
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .to_lowercase();

    let recent_searches = state
        .db
        .get_recent_searches(&actor_id, 6)
        .unwrap_or_default();
    let affinity = state.db.get_affinity(&actor_id).unwrap_or_default();
    let pairs = state
        .db
        .list_jobs(&JobsQuery::default())
        .map_err(|_| ApiError::internal("Gagal memuat saran pencarian."))?;

    let mut suggestions: Vec<SuggestedChip> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for term in &recent_searches {
        if (q_norm.is_empty() || term.to_lowercase().contains(&q_norm))
            && seen.insert(format!("recent:{}", term.to_lowercase()))
        {
            suggestions.push(SuggestedChip {
                label: term.clone(),
                kind: "recent".to_string(),
                value: term.clone(),
                reason: "Pencarian terakhir Anda".to_string(),
                score: 10.0,
            });
        }
    }

    let now_ts = Utc::now().timestamp();
    for entry in &affinity {
        if entry.dimension != "keyword" && entry.dimension != "role" && entry.dimension != "skill" {
            continue;
        }
        let age_days = ((now_ts - entry.updated_at).max(0) as f64) / 86400.0;
        let score = entry.weight * time_decay_factor(age_days);
        if score <= 0.5 {
            continue;
        }
        if (q_norm.is_empty() || entry.item_key.contains(&q_norm))
            && seen.insert(format!("aff:{}", entry.item_key))
        {
            suggestions.push(SuggestedChip {
                label: title_case(&entry.item_key),
                kind: entry.dimension.clone(),
                value: entry.item_key.clone(),
                reason: "Sesuai aktivitas Anda".to_string(),
                score: 6.0 + score.min(4.0),
            });
        }
    }

    let mut role_counts: HashMap<String, usize> = HashMap::new();
    let mut skill_counts: HashMap<String, usize> = HashMap::new();

    for (job, company) in &pairs {
        *role_counts.entry(job.title.clone()).or_insert(0) += 1;
        for skill in &job.skills_required {
            let trimmed = skill.trim();
            if !trimmed.is_empty() {
                *skill_counts.entry(trimmed.to_string()).or_insert(0) += 1;
            }
        }

        if !q_norm.is_empty() {
            if job.title.to_lowercase().contains(&q_norm)
                && seen.insert(format!("job:{}", job.title.to_lowercase()))
            {
                suggestions.push(SuggestedChip {
                    label: job.title.clone(),
                    kind: "role".to_string(),
                    value: job.title.clone(),
                    reason: format!("Posisi di {}", company.name),
                    score: 5.5,
                });
            }
            if company.name.to_lowercase().contains(&q_norm)
                && seen.insert(format!("company:{}", company.name.to_lowercase()))
            {
                suggestions.push(SuggestedChip {
                    label: company.name.clone(),
                    kind: "company".to_string(),
                    value: company.name.clone(),
                    reason: format!("Perusahaan di {}", company.city),
                    score: 5.0,
                });
            }
            if job.city.to_lowercase().contains(&q_norm)
                && seen.insert(format!("city:{}", job.city.to_lowercase()))
            {
                suggestions.push(SuggestedChip {
                    label: job.city.clone(),
                    kind: "region".to_string(),
                    value: job.region_id.clone(),
                    reason: "Lokasi lowongan di Jawa Barat".to_string(),
                    score: 4.5,
                });
            }
        }
        if suggestions.len() >= 14 {
            break;
        }
    }

    suggestions.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    suggestions.truncate(10);

    let mut roles_sorted: Vec<(String, usize)> = role_counts.into_iter().collect();
    roles_sorted.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let popular_roles: Vec<String> = roles_sorted.into_iter().take(6).map(|(k, _)| k).collect();

    let mut skills_sorted: Vec<(String, usize)> = skill_counts.into_iter().collect();
    skills_sorted.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let popular_skills: Vec<String> = skills_sorted.into_iter().take(8).map(|(k, _)| k).collect();

    Ok((
        StatusCode::OK,
        Json(SearchSuggestResponse {
            suggestions,
            recent_searches,
            popular_roles,
            popular_skills,
        }),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::CompanySocials;

    fn sample_company(id: &str, sector: &str) -> CompanyRecord {
        CompanyRecord {
            id: id.to_string(),
            name: format!("PT {}", id),
            city: "Kota Bandung".to_string(),
            region_id: "3273".to_string(),
            sector: sector.to_string(),
            description: "Perusahaan teknologi".to_string(),
            website_url: String::new(),
            career_url: String::new(),
            logo_url: String::new(),
            socials: CompanySocials::default(),
            ats_platforms: Vec::new(),
            updated_at: Utc::now().to_rfc3339(),
            address: "Jl. Asia Afrika No. 10".to_string(),
            email: "karir@example.com".to_string(),
            phone: "022-7654321".to_string(),
            company_size: "51-200".to_string(),
            industry: sector.to_string(),
        }
    }

    fn sample_job(id: &str, title: &str, region_id: &str, skills: Vec<&str>) -> JobRecord {
        JobRecord {
            id: id.to_string(),
            title: title.to_string(),
            company_id: "c1".to_string(),
            city: "Kota Bandung".to_string(),
            region_id: region_id.to_string(),
            education: "D4/S1".to_string(),
            experience: "1\u{2013}3 tahun".to_string(),
            work_mode: "Hybrid".to_string(),
            employment_type: "Penuh waktu".to_string(),
            salary_min: Some(6_000_000),
            salary_max: Some(9_000_000),
            description: "Membangun aplikasi web modern".to_string(),
            task: String::new(),
            skills_required: skills.into_iter().map(str::to_string).collect(),
            majors_preferred: vec!["Teknik Informatika".to_string()],
            apply_url: "https://example.com/apply".to_string(),
            source: "karirhub".to_string(),
            posted_at: Utc::now().to_rfc3339(),
            updated_at: Utc::now().to_rfc3339(),
            expires_at: None,
            quota: 2,
            applicant_count: 10,
        }
    }

    #[test]
    fn affinity_decay_halves_after_14_days() {
        let now = Utc::now().timestamp();
        let company = sample_company("c1", "Teknologi");
        let job = sample_job("j1", "Backend Engineer", "3273", vec!["Rust", "SQL"]);
        let tpt = HashMap::from([("3273".to_string(), 7.4)]);

        let fresh_affinity = vec![AffinityEntry {
            actor_id: "guest:1".to_string(),
            dimension: "skill".to_string(),
            item_key: "rust".to_string(),
            weight: 10.0,
            updated_at: now,
        }];
        let old_affinity = vec![AffinityEntry {
            actor_id: "guest:1".to_string(),
            dimension: "skill".to_string(),
            item_key: "rust".to_string(),
            weight: 10.0,
            updated_at: now - 28 * 86400,
        }];

        let baseline = score_job_with_affinity(&job, &company, None, &[], &tpt, now);
        let fresh_score =
            score_job_with_affinity(&job, &company, None, &fresh_affinity, &tpt, now);
        let old_score = score_job_with_affinity(&job, &company, None, &old_affinity, &tpt, now);

        assert!(fresh_score > old_score);
        assert!(old_score >= baseline);
    }

    #[test]
    fn recommendations_rank_affinity_first_and_exclude_dismissed() {
        let now = Utc::now().timestamp();
        let tpt = HashMap::from([("3273".to_string(), 7.4), ("3215".to_string(), 8.1)]);
        let comp = sample_company("c1", "Teknologi");

        let job_rust = sample_job("j-rust", "Rust Backend Engineer", "3273", vec!["Rust", "SQL"]);
        let job_admin = sample_job("j-admin", "Staf Administrasi", "3215", vec!["Excel"]);
        let job_dismissed =
            sample_job("j-dismissed", "Rust Principal Engineer", "3273", vec!["Rust"]);

        let affinity = vec![
            AffinityEntry {
                actor_id: "guest:1".to_string(),
                dimension: "skill".to_string(),
                item_key: "rust".to_string(),
                weight: 12.0,
                updated_at: now,
            },
            AffinityEntry {
                actor_id: "guest:1".to_string(),
                dimension: "region".to_string(),
                item_key: "3273".to_string(),
                weight: 8.0,
                updated_at: now,
            },
        ];

        let ranked = rank_recommendations(
            vec![
                (job_admin, comp.clone()),
                (job_dismissed, comp.clone()),
                (job_rust, comp),
            ],
            None,
            &affinity,
            &["j-dismissed".to_string()],
            &tpt,
            now,
            10,
        );

        assert_eq!(ranked.len(), 2);
        assert!(ranked.iter().all(|j| j.id != "j-dismissed"));
        assert_eq!(ranked[0].id, "j-rust");
        assert!(ranked[0].fit_score > ranked[1].fit_score);
    }

    #[test]
    fn score_job_with_affinity_incorporates_domicile_and_cv_text() {
        let now = Utc::now().timestamp();
        let comp = sample_company("c1", "Teknologi");
        let job = sample_job("j1", "Rust Backend Engineer", "3273", vec!["Rust", "SQL"]);
        let tpt = HashMap::from([("3273".to_string(), 7.4)]);

        let base_profile = FullProfile {
            education: "D4/S1".to_string(),
            domicile_region: "3215".to_string(),
            ..FullProfile::default()
        };
        let local_cv_profile = FullProfile {
            education: "D4/S1".to_string(),
            domicile_region: "3273".to_string(),
            cv_text: "Berpengalaman membangun layanan API dengan Rust dan SQL.".to_string(),
            ..FullProfile::default()
        };

        let outside_score =
            score_job_with_affinity(&job, &comp, Some(&base_profile), &[], &tpt, now);
        let local_cv_score =
            score_job_with_affinity(&job, &comp, Some(&local_cv_profile), &[], &tpt, now);
        assert!(local_cv_score > outside_score);
    }
}
