use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;

use chrono::{DateTime, NaiveDate, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::models::{
    AffinityEntry, CompanyRecord, EnrichedCompany, EnrichedJob, FullProfile, JobDailyActivity,
    JobRecord, MatchBreakdown, TrendPoint, TrendsData,
};

#[derive(Debug, Deserialize)]
struct WorkerMapFile {
    #[serde(default)]
    regions: Vec<WorkerMapRegion>,
}

#[derive(Debug, Deserialize)]
struct WorkerMapRegion {
    id: String,
    value: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RScoreInput<'a> {
    job: &'a JobRecord,
    fit_score: u8,
    major_match: bool,
    daily_events: Vec<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    gender: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    age: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    user_education: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    domicile_region: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    job_education: Option<&'a str>,
    days_open: u32,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ChanceContext<'a> {
    pub major_match: bool,
    pub gender: &'a str,
    pub age: Option<u8>,
    pub user_education: &'a str,
    pub domicile_region: &'a str,
    pub preserve_applicant_count: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RTrendPoint {
    label: String,
    applicants: f64,
    accepted_estimate: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RTrendsData {
    daily: Vec<RTrendPoint>,
    weekly: Vec<RTrendPoint>,
    monthly: Vec<RTrendPoint>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RScoreOutput {
    trends: Option<RTrendsData>,
    acceptance_chance: Option<f64>,
    competition_level: Option<String>,
    applicant_total: Option<f64>,
    estimated_acceptance_rate: Option<f64>,
}

/// Parses `frontend/public/data/worker-map.json` to map the 27 West Java BPS codes to TPT percentages.
pub fn load_region_tpt(root: &Path) -> HashMap<String, f64> {
    let path = root.join("frontend/public/data/worker-map.json");
    let Ok(raw) = fs::read_to_string(&path) else {
        return HashMap::new();
    };
    let Ok(parsed) = serde_json::from_str::<WorkerMapFile>(&raw) else {
        return HashMap::new();
    };
    parsed
        .regions
        .into_iter()
        .map(|r| (r.id, r.value))
        .collect()
}

/// Checks whether `Rscript` is executable on the host PATH.
pub fn check_r_available() -> bool {
    std::process::Command::new("Rscript")
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

pub fn freshness_label(posted_at: &str) -> String {
    let now = Utc::now();
    let parsed_dt = DateTime::parse_from_rfc3339(posted_at)
        .map(|dt| dt.with_timezone(&Utc))
        .ok()
        .or_else(|| {
            NaiveDate::parse_from_str(posted_at.get(..10).unwrap_or(posted_at), "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(12, 0, 0))
                .map(|ndt| DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc))
        });

    let Some(dt) = parsed_dt else {
        return "Terbaru".to_string();
    };

    let days = (now - dt).num_days().max(0);
    if days == 0 {
        "Hari ini".to_string()
    } else if days == 1 {
        "Kemarin".to_string()
    } else if days <= 7 {
        format!("{} hari lalu", days)
    } else if days <= 30 {
        let weeks = (days / 7).max(1);
        format!("{} minggu lalu", weeks)
    } else {
        let months = (days / 30).max(1);
        format!("{} bulan lalu", months)
    }
}

pub fn edu_rank(raw: &str) -> Option<u8> {
    let norm = raw.trim().to_lowercase();
    if norm.is_empty() {
        return None;
    }
    let has_token = |target: &str| {
        norm.split(|c: char| !c.is_alphanumeric())
            .any(|tok| tok == target)
    };
    if norm.contains("s3") || norm.contains("doktor") || norm.contains("phd") {
        Some(8)
    } else if norm.contains("s2") || norm.contains("magister") || norm.contains("master") {
        Some(7)
    } else if norm.contains("s1") || norm.contains("d4") || norm.contains("sarjana") {
        Some(6)
    } else if norm.contains("d3") || norm.contains("diploma 3") {
        Some(5)
    } else if norm.contains("d1") || norm.contains("d2") || norm.contains("diploma") {
        Some(4)
    } else if norm.contains("sma")
        || norm.contains("smk")
        || norm.contains("slta")
        || has_token("ma")
    {
        Some(3)
    } else if norm.contains("smp") || norm.contains("sltp") {
        Some(2)
    } else if has_token("sd") || norm.contains("sekolah dasar") {
        Some(1)
    } else {
        None
    }
}

pub fn compute_days_open(posted_at: &str) -> u32 {
    let parsed_dt = DateTime::parse_from_rfc3339(posted_at)
        .map(|dt| dt.with_timezone(&Utc))
        .ok()
        .or_else(|| {
            NaiveDate::parse_from_str(posted_at.get(..10).unwrap_or(posted_at), "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(12, 0, 0))
                .map(|ndt| DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc))
        });

    match parsed_dt {
        Some(dt) => (Utc::now() - dt).num_days().clamp(0, 90) as u32,
        None => 14,
    }
}

fn age_regexes() -> &'static [Regex] {
    static AGE_PATTERNS: OnceLock<Vec<Regex>> = OnceLock::new();
    AGE_PATTERNS.get_or_init(|| {
        vec![
            Regex::new(r"(?i)(?:usia|umur)\s*(?:maksimal|maks\.?|max\.?|<=?)\s*(\d{2})\b")
                .expect("valid age regex 1"),
            Regex::new(r"(?i)(?:maksimal|maks\.?|max\.?)\s*(?:usia|umur)\s*(\d{2})\b")
                .expect("valid age regex 2"),
            Regex::new(r"(?i)(?:usia|umur)\s*\d{2}\s*[-–]\s*(\d{2})\s*tahun")
                .expect("valid age regex 3"),
        ]
    })
}

/// Extracts an explicit upper age limit from job text when clearly stated.
pub fn extract_explicit_max_age(job: &JobRecord) -> Option<u8> {
    let haystack = format!("{} {} {}", job.title, job.description, job.task);
    let mut best: Option<u8> = None;
    for re in age_regexes() {
        for cap in re.captures_iter(&haystack) {
            if let Some(m) = cap.get(1) {
                if let Ok(val) = m.as_str().parse::<u8>() {
                    if (18..=65).contains(&val) {
                        best = Some(best.map_or(val, |prev| prev.min(val)));
                    }
                }
            }
        }
    }
    best
}

fn normalize_gender_code(raw: &str) -> Option<&'static str> {
    match raw.trim().to_lowercase().as_str() {
        "laki-laki" | "laki laki" | "l" | "male" | "m" | "pria" => Some("L"),
        "perempuan" | "p" | "female" | "f" | "wanita" => Some("P"),
        _ => None,
    }
}

fn extract_explicit_gender_requirement(job: &JobRecord) -> Option<&'static str> {
    let text = format!("{} {} {}", job.title, job.description, job.task).to_lowercase();
    let male_only = text.contains("khusus pria")
        || text.contains("khusus laki-laki")
        || text.contains("hanya pria")
        || text.contains("hanya laki-laki");
    let female_only = text.contains("khusus wanita")
        || text.contains("khusus perempuan")
        || text.contains("hanya wanita")
        || text.contains("hanya perempuan");
    match (male_only, female_only) {
        (true, false) => Some("L"),
        (false, true) => Some("P"),
        _ => None,
    }
}

fn exp_years_range(label: &str) -> (u32, u32) {
    let norm = label.trim().to_lowercase();
    if norm.is_empty() || norm.contains("tanpa") || norm.contains("fresh") {
        (0, 0)
    } else if norm.contains("kurang dari 1") || norm.contains("< 1") || norm.contains("<1") {
        (0, 1)
    } else if norm.contains("1") && norm.contains("3") {
        (1, 3)
    } else if norm.contains("3") && norm.contains("5") {
        (3, 5)
    } else if norm.contains("lebih dari 5") || norm.contains("> 5") || norm.contains("5+") {
        (5, 15)
    } else {
        (1, 3)
    }
}

pub fn compute_match_breakdown(
    job: &JobRecord,
    company: &CompanyRecord,
    profile: Option<&FullProfile>,
    region_tpt: &HashMap<String, f64>,
) -> MatchBreakdown {
    let Some(prof) = profile else {
        let tpt = region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
        let mut reasons = vec![
            "Lengkapi profil untuk melihat kecocokan keterampilan, jurusan, dan gaji secara rinci."
                .to_string(),
        ];
        if !job.skills_required.is_empty() {
            reasons.push(format!(
                "Keterampilan utama yang dicari: {}.",
                job.skills_required
                    .iter()
                    .take(4)
                    .cloned()
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
        }
        reasons.push(format!(
            "Wilayah {} memiliki TPT BPS sekitar {:.2}%.",
            job.city, tpt
        ));
        return MatchBreakdown {
            overall: 62,
            skill_score: 60,
            education_score: 65,
            experience_score: 65,
            location_score: 60,
            salary_score: 60,
            matched_skills: Vec::new(),
            missing_skills: job.skills_required.iter().take(6).cloned().collect(),
            major_match: false,
            reasons,
        };
    };

    let prof_skills_norm: Vec<String> = prof
        .skills
        .iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    let prof_text = format!(
        "{} {} {} {} {} {}",
        prof.roles.join(" "),
        prof.skills.join(" "),
        prof.major,
        prof.bio,
        prof.certifications.join(" "),
        prof.cv_text
    )
    .to_lowercase();

    let mut matched_skills = Vec::new();
    let mut missing_skills = Vec::new();

    if !job.skills_required.is_empty() {
        for req in &job.skills_required {
            let req_norm = req.trim().to_lowercase();
            let is_match = prof_skills_norm.iter().any(|ps| {
                ps == &req_norm || ps.contains(&req_norm) || req_norm.contains(ps.as_str())
            }) || (!req_norm.is_empty() && prof_text.contains(&req_norm));
            if is_match {
                matched_skills.push(req.clone());
            } else {
                missing_skills.push(req.clone());
            }
        }
    }

    let skill_score: u8 = if !job.skills_required.is_empty() {
        let ratio = matched_skills.len() as f64 / job.skills_required.len() as f64;
        (35.0 + ratio * 65.0).round().clamp(20.0, 100.0) as u8
    } else if !prof.roles.is_empty() {
        let title_lower = job.title.to_lowercase();
        let role_hit = prof
            .roles
            .iter()
            .any(|r| title_lower.contains(&r.trim().to_lowercase()));
        if role_hit { 86 } else { 64 }
    } else {
        68
    };

    let education_score: u8 = match (edu_rank(&prof.education), edu_rank(&job.education)) {
        (Some(p), Some(j)) if p >= j => 100,
        (Some(p), Some(j)) if p + 1 == j => 72,
        (Some(_), Some(_)) => 45,
        _ => 75,
    };

    let (job_exp_min, job_exp_max) = exp_years_range(&job.experience);
    let prof_years = prof.experience_years.unwrap_or_else(|| {
        let (a, b) = exp_years_range(&prof.experience);
        if prof.experience.trim().is_empty() {
            1
        } else {
            (a + b) / 2
        }
    });
    let experience_score: u8 = if prof.experience.trim().is_empty() && prof.experience_years.is_none()
    {
        70
    } else if prof_years >= job_exp_min && prof_years <= job_exp_max.saturating_add(3) {
        96
    } else if prof_years > job_exp_max.saturating_add(3) {
        88
    } else if prof_years + 1 >= job_exp_min {
        76
    } else {
        50
    };

    let work_mode_lower = job.work_mode.to_lowercase();
    let is_remote = work_mode_lower.contains("remote") || work_mode_lower.contains("wfa");
    let domicile_trimmed = prof.domicile_region.trim();
    let domicile_match = !domicile_trimmed.is_empty() && domicile_trimmed == job.region_id;
    let location_score: u8 = if is_remote {
        95
    } else if prof.regions.iter().any(|r| r == &job.region_id) {
        100
    } else if domicile_match {
        96
    } else if prof.regions.is_empty() {
        72
    } else {
        52
    };

    let salary_score: u8 = match (prof.salary, job.salary_min, job.salary_max) {
        (Some(target), Some(_min_s), Some(max_s)) => {
            if max_s >= target {
                96
            } else if max_s * 100 >= target * 85 {
                76
            } else {
                52
            }
        }
        (Some(target), Some(min_s), None) => {
            if min_s >= target {
                92
            } else if min_s * 100 >= target * 85 {
                74
            } else {
                55
            }
        }
        _ => 75,
    };

    let major_norm = prof.major.trim().to_lowercase();
    let major_match = if major_norm.is_empty() {
        false
    } else {
        job.majors_preferred
            .iter()
            .any(|m| {
                let mn = m.trim().to_lowercase();
                !mn.is_empty() && (mn.contains(&major_norm) || major_norm.contains(&mn))
            })
            || job.title.to_lowercase().contains(&major_norm)
            || job.description.to_lowercase().contains(&major_norm)
    };

    let mut weighted = (skill_score as f64) * 0.38
        + (education_score as f64) * 0.18
        + (experience_score as f64) * 0.18
        + (location_score as f64) * 0.14
        + (salary_score as f64) * 0.12;

    if major_match {
        weighted += 4.0;
    }
    if domicile_match && !is_remote {
        weighted += 2.0;
    }

    let mut age_mismatch_reason: Option<String> = None;
    if let (Some(age), Some(max_age)) = (prof.age, extract_explicit_max_age(job)) {
        if age > max_age {
            weighted -= 8.0;
            age_mismatch_reason = Some(format!(
                "Usia pada profil ({} tahun) melebihi batas maksimal ({} tahun) di deskripsi lowongan.",
                age, max_age
            ));
        } else {
            weighted += 1.5;
        }
    }

    let mut gender_mismatch_reason: Option<String> = None;
    if let (Some(user_g), Some(req_g)) = (
        normalize_gender_code(&prof.gender),
        extract_explicit_gender_requirement(job),
    ) {
        if user_g != req_g {
            weighted -= 8.0;
            gender_mismatch_reason = Some(
                "Persyaratan gender khusus pada deskripsi lowongan berbeda dengan profil Anda."
                    .to_string(),
            );
        } else {
            weighted += 1.5;
        }
    }

    let overall = weighted.round().clamp(15.0, 99.0) as u8;

    let mut reasons = Vec::new();
    if !matched_skills.is_empty() {
        reasons.push(format!(
            "Cocok pada keterampilan: {}.",
            matched_skills
                .iter()
                .take(4)
                .cloned()
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    if !missing_skills.is_empty() {
        reasons.push(format!(
            "Perlu penguatan pada: {}.",
            missing_skills
                .iter()
                .take(3)
                .cloned()
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    if domicile_match && !is_remote {
        reasons.push(format!(
            "Domisili Anda berada di wilayah yang sama dengan lokasi kerja ({}).",
            job.city
        ));
    } else if location_score >= 95 {
        reasons.push(format!(
            "Lokasi {} atau mode kerja {} sesuai preferensi Anda.",
            job.city,
            if job.work_mode.is_empty() {
                "tersedia"
            } else {
                &job.work_mode
            }
        ));
    }
    if major_match {
        reasons.push(format!(
            "Latar jurusan {} relevan dengan bidang {}.",
            prof.major.trim(),
            company.sector
        ));
    }
    if let Some(msg) = age_mismatch_reason {
        reasons.push(msg);
    }
    if let Some(msg) = gender_mismatch_reason {
        reasons.push(msg);
    }
    if reasons.is_empty() {
        reasons.push("Profil Anda memiliki kesesuaian dasar dengan kebutuhan posisi ini.".to_string());
    }

    MatchBreakdown {
        overall,
        skill_score,
        education_score,
        experience_score,
        location_score,
        salary_score,
        matched_skills,
        missing_skills,
        major_match,
        reasons,
    }
}

fn stable_seed(id: &str) -> u64 {
    let mut hash: u64 = 14695981039346656037;
    for b in id.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(1099511628211);
    }
    hash
}

fn age_adjustment(age: Option<u8>) -> f64 {
    let Some(a) = age else {
        return 0.0;
    };
    if !(15..=80).contains(&a) {
        return 0.0;
    }
    let af = a as f64;
    if a < 18 {
        -2.0
    } else if a < 21 {
        1.0
    } else if a <= 34 {
        2.0
    } else if a <= 45 {
        2.0 - (af - 34.0) * (2.0 / 11.0)
    } else {
        (-(af - 45.0) * 0.2).max(-3.0)
    }
}

/// Fast calibrated Rust mirror of `R/matching.R::tg_estimate_chance` for low-latency batch scoring.
pub fn estimate_chance_fast_with_context(
    job: &JobRecord,
    fit_score: u8,
    tpt_pct: f64,
    ctx: ChanceContext<'_>,
) -> (u8, String, u32, f64) {
    let seed = stable_seed(&job.id);
    let quota = job.quota.max(1);
    let tpt = tpt_pct.clamp(2.5, 14.0);

    let baseline_pool = (8.0 + (tpt * 2.2) + ((seed % 18) as f64)).round() as u32;
    let applicant_total = if ctx.preserve_applicant_count && job.applicant_count > 0 {
        job.applicant_count
    } else {
        job.applicant_count.max(baseline_pool)
    };

    let ratio = (applicant_total as f64) / (quota as f64);
    let competition_level = if ratio <= 8.0 {
        "Rendah"
    } else if ratio <= 24.0 {
        "Sedang"
    } else {
        "Tinggi"
    }
    .to_string();

    let tpt_factor = (1.0 - (tpt - 6.67) * 0.02).clamp(0.75, 1.15);
    let raw_accept_pct = (quota as f64 / (applicant_total.max(quota).max(1) as f64)) * 100.0;
    let calibrated_rate = raw_accept_pct * tpt_factor;
    let estimated_acceptance_rate = (calibrated_rate.clamp(0.5, 65.0) * 10.0).round() / 10.0;

    let comp_penalty = 8.0 * (1.0 + (ratio - 1.0).max(0.0)).ln();
    let tpt_adj = -(tpt - 6.67) * 0.8;
    let major_bonus = if ctx.major_match { 6.0 } else { 0.0 };

    let days = compute_days_open(&job.posted_at) as f64;
    let days_adj = ((14.0 - days) * 0.15).clamp(-3.5, 2.5);

    let dom = ctx.domicile_region.trim();
    let domicile_bonus = if !dom.is_empty() && dom.eq_ignore_ascii_case(job.region_id.trim()) {
        4.0
    } else {
        0.0
    };

    let edu_adj = match (edu_rank(ctx.user_education), edu_rank(&job.education)) {
        (Some(u), Some(j)) => {
            let diff = (u as i16) - (j as i16);
            if diff == 0 {
                3.0
            } else if diff > 0 {
                (3 + diff).min(5) as f64
            } else {
                (diff * 4).max(-8) as f64
            }
        }
        _ => 0.0,
    };

    let gender_adj = match (
        normalize_gender_code(ctx.gender),
        extract_explicit_gender_requirement(job),
    ) {
        (Some(ug), Some(jg)) if ug == jg => 1.5,
        (Some(ug), Some(jg)) if ug != jg => -6.0,
        _ => 0.0,
    };

    let age_adj = age_adjustment(ctx.age);
    let fit = (fit_score as f64).clamp(0.0, 100.0);
    let raw_chance = 18.0
        + 0.72 * fit
        + major_bonus
        + tpt_adj
        + days_adj
        + domicile_bonus
        + edu_adj
        + age_adj
        + gender_adj
        - comp_penalty;

    let acceptance_chance = raw_chance.round().clamp(5.0, 95.0) as u8;

    (
        acceptance_chance,
        competition_level,
        applicant_total,
        estimated_acceptance_rate,
    )
}

#[allow(dead_code)]
pub fn estimate_chance_fast(
    job: &JobRecord,
    fit_score: u8,
    tpt_pct: f64,
) -> (u8, String, u32, f64) {
    estimate_chance_fast_with_context(job, fit_score, tpt_pct, ChanceContext::default())
}

pub fn estimate_chance_fast_with_profile(
    job: &JobRecord,
    fit_score: u8,
    tpt_pct: f64,
    major_match: bool,
    profile: Option<&FullProfile>,
) -> (u8, String, u32, f64) {
    let ctx = if let Some(prof) = profile {
        ChanceContext {
            major_match,
            gender: &prof.gender,
            age: prof.age,
            user_education: &prof.education,
            domicile_region: &prof.domicile_region,
            preserve_applicant_count: false,
        }
    } else {
        ChanceContext {
            major_match,
            ..ChanceContext::default()
        }
    };
    estimate_chance_fast_with_context(job, fit_score, tpt_pct, ctx)
}

fn collect_daily_events(activity: &[JobDailyActivity]) -> Vec<u32> {
    let activity_map: HashMap<&str, &JobDailyActivity> =
        activity.iter().map(|a| (a.day.as_str(), a)).collect();
    let today = Utc::now().date_naive();
    (0..7)
        .rev()
        .map(|i| {
            let key = (today - chrono::Duration::days(i))
                .format("%Y-%m-%d")
                .to_string();
            activity_map
                .get(key.as_str())
                .map(|a| a.applies.saturating_add(a.views))
                .unwrap_or(0)
        })
        .collect()
}

pub fn build_trends_fast(
    job: &JobRecord,
    activity: &[JobDailyActivity],
    tpt_pct: f64,
) -> TrendsData {
    let seed = stable_seed(&job.id);
    let quota = job.quota.max(1) as f64;
    let tpt = tpt_pct.clamp(2.5, 14.0);
    let baseline_pool = (8.0 + (tpt * 2.2) + ((seed % 18) as f64)).round() as u32;
    let app_total = if job.id.starts_with("company:") {
        job.applicant_count
    } else {
        job.applicant_count.max(baseline_pool)
    };

    let raw_rate = (quota / (app_total as f64).max(quota).max(1.0)).clamp(0.005, 0.65);
    let tpt_factor = (1.0 - (tpt - 6.67) * 0.02).clamp(0.75, 1.15);
    let accept_share = (raw_rate * tpt_factor).clamp(0.005, 0.65);

    let events = collect_daily_events(activity);
    let has_events = events.iter().any(|&v| v > 0);
    let daily_labels = ["H-6", "H-5", "H-4", "H-3", "H-2", "H-1", "Hari ini"];

    let daily_vals: Vec<u32> = if has_events {
        events
    } else if app_total == 0 {
        vec![0; 7]
    } else {
        let base_weights = [0.10_f64, 0.12, 0.13, 0.15, 0.16, 0.15, 0.19];
        let mut weights = [0.0_f64; 7];
        let mut sum_w = 0.0_f64;
        for (i, bw) in base_weights.iter().enumerate() {
            let step = -0.015 + (i as f64) * (0.030 / 6.0);
            let tilt = step * ((tpt - 6.67) / 6.67);
            let w = (*bw + tilt).max(0.04);
            weights[i] = w;
            sum_w += w;
        }
        let recent_7d = ((app_total as f64) * 0.35).round().max(1.0);
        weights
            .iter()
            .map(|w| (recent_7d * (w / sum_w)).round().max(0.0) as u32)
            .collect()
    };

    let daily_sum: u32 = daily_vals.iter().sum();
    let effective_total = app_total.max(daily_sum);

    let daily: Vec<TrendPoint> = daily_labels
        .iter()
        .zip(daily_vals.iter())
        .map(|(label, &applicants)| {
            let accepted_estimate = ((applicants as f64) * accept_share)
                .round()
                .clamp(0.0, quota) as u32;
            TrendPoint {
                label: (*label).to_string(),
                applicants,
                accepted_estimate,
            }
        })
        .collect();

    let weekly_vals: [u32; 4] = if effective_total == 0 {
        [0, 0, 0, 0]
    } else {
        let w4_base = ((effective_total as f64) * 0.30).round() as u32;
        let w4 = if has_events {
            daily_sum.max(w4_base)
        } else {
            w4_base
        }
        .min(effective_total);
        let rem = effective_total.saturating_sub(w4);
        let w1 = ((rem as f64) * 0.26).floor() as u32;
        let w2 = ((rem as f64) * 0.34).floor() as u32;
        let mut w3 = ((rem as f64) * 0.40).floor() as u32;
        let diff = rem.saturating_sub(w1 + w2 + w3);
        w3 = w3.saturating_add(diff);
        [w1, w2, w3, w4]
    };

    let weekly: Vec<TrendPoint> = ["Minggu 1", "Minggu 2", "Minggu 3", "Minggu 4"]
        .iter()
        .zip(weekly_vals.iter())
        .map(|(label, &applicants)| {
            let accepted_estimate = ((applicants as f64) * accept_share)
                .round()
                .clamp(0.0, quota) as u32;
            TrendPoint {
                label: (*label).to_string(),
                applicants,
                accepted_estimate,
            }
        })
        .collect();

    let monthly_vals: [u32; 3] = if effective_total == 0 {
        [0, 0, 0]
    } else {
        let pressure = (1.0 + (tpt - 6.67) * 0.025).clamp(0.80, 1.25);
        let m_2 = ((effective_total as f64) * 0.68 * pressure).round().max(0.0) as u32;
        let m_1 = ((effective_total as f64) * 0.84 * pressure).round().max(0.0) as u32;
        [m_2, m_1, effective_total]
    };

    let monthly: Vec<TrendPoint> = ["2 bulan lalu", "Bulan lalu", "Bulan ini"]
        .iter()
        .zip(monthly_vals.iter())
        .map(|(label, &applicants)| {
            let accepted_estimate = ((applicants as f64) * accept_share)
                .round()
                .clamp(0.0, quota) as u32;
            TrendPoint {
                label: (*label).to_string(),
                applicants,
                accepted_estimate,
            }
        })
        .collect();

    TrendsData {
        daily,
        weekly,
        monthly,
    }
}

fn non_empty_str(s: &str) -> Option<&str> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

async fn run_r_score_script(
    root: &Path,
    job: &JobRecord,
    fit_score: u8,
    major_match: bool,
    profile: Option<&FullProfile>,
    daily_events: Vec<u32>,
) -> Option<RScoreOutput> {
    let script_path = root.join("scripts/score_jobs.R");
    if !script_path.exists() {
        return None;
    }

    let payload = RScoreInput {
        job,
        fit_score,
        major_match,
        daily_events,
        gender: profile.and_then(|p| non_empty_str(&p.gender)),
        age: profile.and_then(|p| p.age),
        user_education: profile.and_then(|p| non_empty_str(&p.education)),
        domicile_region: profile.and_then(|p| non_empty_str(&p.domicile_region)),
        job_education: non_empty_str(&job.education),
        days_open: compute_days_open(&job.posted_at),
    };

    let json_in = serde_json::to_vec(&payload).ok()?;
    let mut child = Command::new("Rscript")
        .arg(&script_path)
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(&json_in).await;
        let _ = stdin.shutdown().await;
    }

    let output = tokio::time::timeout(Duration::from_secs(3), child.wait_with_output())
        .await
        .ok()?
        .ok()?;
    if !output.status.success() {
        return None;
    }
    serde_json::from_slice::<RScoreOutput>(&output.stdout).ok()
}

fn map_r_trends(t: RTrendsData) -> TrendsData {
    let map_pts = |pts: Vec<RTrendPoint>| -> Vec<TrendPoint> {
        pts.into_iter()
            .map(|p| TrendPoint {
                label: p.label,
                applicants: p.applicants.round().max(0.0) as u32,
                accepted_estimate: p.accepted_estimate.round().max(0.0) as u32,
            })
            .collect()
    };
    TrendsData {
        daily: map_pts(t.daily),
        weekly: map_pts(t.weekly),
        monthly: map_pts(t.monthly),
    }
}

/// Computes trends and acceptance metrics, delegating to `Rscript scripts/score_jobs.R` (with a 3s timeout)
/// when available and falling back seamlessly to the calibrated Rust mirror.
pub async fn compute_trends_and_chance(
    root: &Path,
    r_available: bool,
    job: &JobRecord,
    company: &CompanyRecord,
    profile: Option<&FullProfile>,
    activity: &[JobDailyActivity],
    region_tpt: &HashMap<String, f64>,
) -> (TrendsData, MatchBreakdown, u8, String, u32, f64) {
    let tpt_pct = region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
    let breakdown = compute_match_breakdown(job, company, profile, region_tpt);
    let (mut chance, mut comp_level, mut applicant_total, mut est_rate) =
        estimate_chance_fast_with_profile(
            job,
            breakdown.overall,
            tpt_pct,
            breakdown.major_match,
            profile,
        );
    let mut trends = build_trends_fast(job, activity, tpt_pct);

    if r_available {
        let mut r_job = job.clone();
        r_job.applicant_count = applicant_total;
        let daily_events = collect_daily_events(activity);
        if let Some(parsed) = run_r_score_script(
            root,
            &r_job,
            breakdown.overall,
            breakdown.major_match,
            profile,
            daily_events,
        )
        .await
        {
            if let Some(t) = parsed.trends {
                trends = map_r_trends(t);
            }
            if let Some(c) = parsed.acceptance_chance {
                chance = c.round().clamp(5.0, 95.0) as u8;
            }
            if let Some(cl) = parsed.competition_level {
                comp_level = cl;
            }
            if let Some(at) = parsed.applicant_total {
                applicant_total = at.round().max(0.0) as u32;
            }
            if let Some(er) = parsed.estimated_acceptance_rate {
                est_rate = (er.clamp(0.5, 65.0) * 10.0).round() / 10.0;
            }
        }
    }

    (
        trends,
        breakdown,
        chance,
        comp_level,
        applicant_total,
        est_rate,
    )
}

pub fn company_proxy_logo_url(company_id: &str) -> String {
    format!("/api/companies/{}/logo", company_id)
}

fn build_synthetic_company_job(
    company: &CompanyRecord,
    jobs: &[JobRecord],
    applicant_total: u32,
    total_quota: u32,
) -> JobRecord {
    let newest_posted = jobs
        .iter()
        .map(|j| j.posted_at.as_str())
        .max()
        .unwrap_or("")
        .to_string();
    let region_id = if !company.region_id.trim().is_empty() {
        company.region_id.clone()
    } else {
        jobs.first()
            .map(|j| j.region_id.clone())
            .unwrap_or_default()
    };
    let education = jobs
        .first()
        .map(|j| j.education.clone())
        .unwrap_or_default();

    JobRecord {
        id: format!("company:{}", company.id),
        title: company.name.clone(),
        company_id: company.id.clone(),
        city: company.city.clone(),
        region_id,
        education,
        experience: String::new(),
        work_mode: String::new(),
        employment_type: String::new(),
        salary_min: None,
        salary_max: None,
        description: company.description.clone(),
        task: String::new(),
        skills_required: Vec::new(),
        majors_preferred: Vec::new(),
        apply_url: company.career_url.clone(),
        source: "company".to_string(),
        posted_at: newest_posted,
        updated_at: company.updated_at.clone(),
        expires_at: None,
        quota: total_quota.max(1),
        applicant_count: applicant_total,
    }
}

fn aggregate_company_fit_and_pool(
    company: &CompanyRecord,
    jobs: &[JobRecord],
    profile: Option<&FullProfile>,
    affinity: &[AffinityEntry],
    region_tpt: &HashMap<String, f64>,
) -> (u32, u32, u8, bool) {
    let now_ts = Utc::now().timestamp();
    let mut applicant_total: u32 = 0;
    let mut total_quota: u32 = 0;
    let mut fit_sum: u64 = 0;
    let mut best_fit: u8 = 0;
    let mut any_major_match = false;

    for job in jobs {
        let breakdown = compute_match_breakdown(job, company, profile, region_tpt);
        let fit = if affinity.is_empty() {
            breakdown.overall
        } else {
            crate::learning::score_job_with_affinity(
                job, company, profile, affinity, region_tpt, now_ts,
            )
        };
        let tpt = region_tpt
            .get(&job.region_id)
            .or_else(|| region_tpt.get(&company.region_id))
            .copied()
            .unwrap_or(6.67);
        let (_chance, _level, job_apps, _rate) = estimate_chance_fast_with_profile(
            job,
            fit,
            tpt,
            breakdown.major_match,
            profile,
        );
        applicant_total = applicant_total.saturating_add(job_apps);
        total_quota = total_quota.saturating_add(job.quota.max(1));
        fit_sum += fit as u64;
        best_fit = best_fit.max(fit);
        any_major_match |= breakdown.major_match;
    }

    let avg_fit = (fit_sum as f64) / (jobs.len().max(1) as f64);
    let blended_fit = ((avg_fit * 0.65) + ((best_fit as f64) * 0.35))
        .round()
        .clamp(15.0, 99.0) as u8;

    (applicant_total, total_quota, blended_fit, any_major_match)
}

pub fn build_enriched_company_with_metrics(
    company: &CompanyRecord,
    jobs: &[JobRecord],
    profile: Option<&FullProfile>,
    affinity: &[AffinityEntry],
    activity_daily: &[JobDailyActivity],
    region_tpt: &HashMap<String, f64>,
    include_trends: bool,
) -> EnrichedCompany {
    let logo_url = company_proxy_logo_url(&company.id);
    let job_count = jobs.len() as i64;

    if jobs.is_empty() {
        return EnrichedCompany {
            id: company.id.clone(),
            name: company.name.clone(),
            city: company.city.clone(),
            region_id: company.region_id.clone(),
            sector: company.sector.clone(),
            description: company.description.clone(),
            logo_url,
            website_url: company.website_url.clone(),
            career_url: company.career_url.clone(),
            socials: company.socials.clone(),
            job_count: 0,
            address: company.address.clone(),
            email: company.email.clone(),
            phone: company.phone.clone(),
            company_size: company.company_size.clone(),
            industry: company.industry.clone(),
            applicant_total: 0,
            total_quota: 0,
            estimated_acceptance_rate: 0.0,
            acceptance_chance: 0,
            competition_level: "Rendah".to_string(),
            trends: if include_trends {
                Some(TrendsData::default())
            } else {
                None
            },
        };
    }

    let (applicant_total, total_quota, blended_fit, any_major_match) =
        aggregate_company_fit_and_pool(company, jobs, profile, affinity, region_tpt);

    let synth_job = build_synthetic_company_job(company, jobs, applicant_total, total_quota);
    let company_tpt = region_tpt
        .get(&synth_job.region_id)
        .copied()
        .unwrap_or(6.67);

    let ctx = if let Some(prof) = profile {
        ChanceContext {
            major_match: any_major_match,
            gender: &prof.gender,
            age: prof.age,
            user_education: &prof.education,
            domicile_region: &prof.domicile_region,
            preserve_applicant_count: true,
        }
    } else {
        ChanceContext {
            major_match: any_major_match,
            preserve_applicant_count: true,
            ..ChanceContext::default()
        }
    };

    let (acceptance_chance, competition_level, agg_applicants, estimated_acceptance_rate) =
        estimate_chance_fast_with_context(&synth_job, blended_fit, company_tpt, ctx);

    let trends = if include_trends {
        Some(build_trends_fast(&synth_job, activity_daily, company_tpt))
    } else {
        None
    };

    EnrichedCompany {
        id: company.id.clone(),
        name: company.name.clone(),
        city: company.city.clone(),
        region_id: company.region_id.clone(),
        sector: company.sector.clone(),
        description: company.description.clone(),
        logo_url,
        website_url: company.website_url.clone(),
        career_url: company.career_url.clone(),
        socials: company.socials.clone(),
        job_count,
        address: company.address.clone(),
        email: company.email.clone(),
        phone: company.phone.clone(),
        company_size: company.company_size.clone(),
        industry: company.industry.clone(),
        applicant_total: agg_applicants,
        total_quota,
        estimated_acceptance_rate,
        acceptance_chance,
        competition_level,
        trends,
    }
}

pub async fn compute_company_trends_and_chance(
    root: &Path,
    r_available: bool,
    company: &CompanyRecord,
    jobs: &[JobRecord],
    profile: Option<&FullProfile>,
    affinity: &[AffinityEntry],
    activity_daily: &[JobDailyActivity],
    region_tpt: &HashMap<String, f64>,
) -> (EnrichedCompany, TrendsData) {
    let mut enriched = build_enriched_company_with_metrics(
        company,
        jobs,
        profile,
        affinity,
        activity_daily,
        region_tpt,
        true,
    );
    let mut trends = enriched.trends.clone().unwrap_or_default();

    if jobs.is_empty() {
        return (enriched, trends);
    }

    if r_available {
        let (_, _, blended_fit, any_major_match) =
            aggregate_company_fit_and_pool(company, jobs, profile, affinity, region_tpt);
        let synth_job = build_synthetic_company_job(
            company,
            jobs,
            enriched.applicant_total,
            enriched.total_quota,
        );
        let daily_events = collect_daily_events(activity_daily);

        if let Some(parsed) = run_r_score_script(
            root,
            &synth_job,
            blended_fit,
            any_major_match,
            profile,
            daily_events,
        )
        .await
        {
            if let Some(t) = parsed.trends {
                trends = map_r_trends(t);
                enriched.trends = Some(trends.clone());
            }
            if let Some(c) = parsed.acceptance_chance {
                enriched.acceptance_chance = c.round().clamp(5.0, 95.0) as u8;
            }
            if let Some(cl) = parsed.competition_level {
                enriched.competition_level = cl;
            }
            if let Some(er) = parsed.estimated_acceptance_rate {
                enriched.estimated_acceptance_rate =
                    (er.clamp(0.5, 65.0) * 10.0).round() / 10.0;
            }
        }
    }

    (enriched, trends)
}

#[allow(dead_code)]
pub fn build_enriched_company(company: &CompanyRecord, job_count: i64) -> EnrichedCompany {
    EnrichedCompany {
        id: company.id.clone(),
        name: company.name.clone(),
        city: company.city.clone(),
        region_id: company.region_id.clone(),
        sector: company.sector.clone(),
        description: company.description.clone(),
        logo_url: company_proxy_logo_url(&company.id),
        website_url: company.website_url.clone(),
        career_url: company.career_url.clone(),
        socials: company.socials.clone(),
        job_count,
        address: company.address.clone(),
        email: company.email.clone(),
        phone: company.phone.clone(),
        company_size: company.company_size.clone(),
        industry: company.industry.clone(),
        applicant_total: 0,
        total_quota: 0,
        estimated_acceptance_rate: 0.0,
        acceptance_chance: 0,
        competition_level: "Rendah".to_string(),
        trends: None,
    }
}

pub fn build_enriched_job(
    job: &JobRecord,
    company: &CompanyRecord,
    profile: Option<&FullProfile>,
    region_tpt: &HashMap<String, f64>,
) -> EnrichedJob {
    let tpt_pct = region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
    let breakdown = compute_match_breakdown(job, company, profile, region_tpt);
    let (acceptance_chance, competition_level, applicant_total, estimated_acceptance_rate) =
        estimate_chance_fast_with_profile(
            job,
            breakdown.overall,
            tpt_pct,
            breakdown.major_match,
            profile,
        );

    let salary = match (job.salary_min, job.salary_max) {
        (Some(min_s), Some(max_s)) => Some([min_s, max_s]),
        (Some(min_s), None) => Some([min_s, min_s]),
        (None, Some(max_s)) => Some([max_s, max_s]),
        (None, None) => None,
    };

    EnrichedJob {
        id: job.id.clone(),
        title: job.title.clone(),
        company_id: company.id.clone(),
        company_name: company.name.clone(),
        company_logo_url: company_proxy_logo_url(&company.id),
        company_sector: company.sector.clone(),
        city: job.city.clone(),
        region_id: job.region_id.clone(),
        education: job.education.clone(),
        experience: job.experience.clone(),
        work_mode: job.work_mode.clone(),
        employment_type: job.employment_type.clone(),
        salary,
        description: job.description.clone(),
        task: job.task.clone(),
        skills_required: job.skills_required.clone(),
        majors_preferred: job.majors_preferred.clone(),
        apply_url: job.apply_url.clone(),
        source: job.source.clone(),
        posted_at: job.posted_at.clone(),
        updated_at: job.updated_at.clone(),
        expires_at: job.expires_at.clone(),
        freshness_label: freshness_label(&job.posted_at),
        fit_score: breakdown.overall,
        acceptance_chance,
        competition_level,
        applicant_total,
        estimated_acceptance_rate,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::CompanySocials;

    fn sample_company() -> CompanyRecord {
        CompanyRecord {
            id: "comp-1".to_string(),
            name: "PT Bandung Tech".to_string(),
            city: "Kota Bandung".to_string(),
            region_id: "3273".to_string(),
            sector: "Teknologi".to_string(),
            description: "Perusahaan perangkat lunak".to_string(),
            website_url: "https://example.com".to_string(),
            career_url: "https://example.com/career".to_string(),
            logo_url: "https://cdn.external.example/logo.png".to_string(),
            socials: CompanySocials::default(),
            ats_platforms: Vec::new(),
            updated_at: Utc::now().to_rfc3339(),
            address: "Jl. Asia Afrika No. 1".to_string(),
            email: "hr@example.com".to_string(),
            phone: "022-123456".to_string(),
            company_size: "51-200".to_string(),
            industry: "Software".to_string(),
        }
    }

    fn sample_job(id: &str, quota: u32, applicant_count: u32, education: &str) -> JobRecord {
        JobRecord {
            id: id.to_string(),
            title: "Software Engineer".to_string(),
            company_id: "comp-1".to_string(),
            city: "Kota Bandung".to_string(),
            region_id: "3273".to_string(),
            education: education.to_string(),
            experience: "1–3 tahun".to_string(),
            work_mode: "Hybrid".to_string(),
            employment_type: "Penuh waktu".to_string(),
            salary_min: Some(6_000_000),
            salary_max: Some(9_000_000),
            description: "Membangun sistem backend Rust dan PostgreSQL.".to_string(),
            task: String::new(),
            skills_required: vec!["Rust".to_string(), "PostgreSQL".to_string()],
            majors_preferred: vec!["Teknik Informatika".to_string()],
            apply_url: "https://example.com/apply".to_string(),
            source: "karirhub".to_string(),
            posted_at: Utc::now().to_rfc3339(),
            updated_at: Utc::now().to_rfc3339(),
            expires_at: None,
            quota,
            applicant_count,
        }
    }

    #[test]
    fn estimated_acceptance_rate_uses_percentage_scale() {
        let low_comp_job = sample_job("job-low", 10, 10, "D4/S1");
        let (chance_low, level_low, apps_low, rate_low) =
            estimate_chance_fast(&low_comp_job, 80, 6.67);
        assert!(
            (0.5..=65.0).contains(&rate_low),
            "expected percentage 0.5..=65.0, got {}",
            rate_low
        );
        assert!(rate_low >= 10.0, "expected >= 10%, got {}", rate_low);
        assert_eq!(level_low, if apps_low as f64 / 10.0 <= 8.0 { "Rendah" } else { "Sedang" });
        assert!((5..=95).contains(&chance_low));

        let high_comp_job = sample_job("job-high", 1, 200, "D4/S1");
        let (_chance_high, level_high, _apps_high, rate_high) =
            estimate_chance_fast(&high_comp_job, 60, 8.5);
        assert_eq!(level_high, "Tinggi");
        assert!((0.5..=65.0).contains(&rate_high));
        assert!(rate_high < 5.0);

        // Local domicile boost gives higher chance than non-local
        let local_ctx = ChanceContext {
            domicile_region: "3273",
            ..ChanceContext::default()
        };
        let outside_ctx = ChanceContext {
            domicile_region: "3215",
            ..ChanceContext::default()
        };
        let (local_chance, _, _, _) =
            estimate_chance_fast_with_context(&high_comp_job, 70, 6.67, local_ctx);
        let (outside_chance, _, _, _) =
            estimate_chance_fast_with_context(&high_comp_job, 70, 6.67, outside_ctx);
        assert!(local_chance > outside_chance);
    }

    #[test]
    fn edu_rank_supports_inclusive_filtering() {
        let sd = edu_rank("SD").unwrap();
        let smp = edu_rank("SMP").unwrap();
        let sma = edu_rank("SMA/SMK").unwrap();
        let d3 = edu_rank("D3").unwrap();
        let s1 = edu_rank("D4/S1").unwrap();
        let s2 = edu_rank("S2").unwrap();
        let s3 = edu_rank("S3").unwrap();

        assert!(sd < smp && smp < sma && sma < d3 && d3 < s1 && s1 < s2 && s2 < s3);
        assert_eq!(edu_rank("S1"), Some(s1));
        assert!(edu_rank("SMA/SMK").unwrap() <= s1);
        assert!(edu_rank("S2").unwrap() > s1);
        // Should not false-match "sd" inside unrelated words
        assert_eq!(edu_rank("tersedia"), None);
    }

    #[test]
    fn logo_urls_always_use_local_proxy_even_when_external_url_present() {
        let company = sample_company();
        let job = sample_job("j-logo", 2, 12, "D4/S1");
        let tpt = HashMap::from([("3273".to_string(), 7.4)]);

        let enriched_company = build_enriched_company(&company, 1);
        assert_eq!(enriched_company.logo_url, "/api/companies/comp-1/logo");

        let enriched_job = build_enriched_job(&job, &company, None, &tpt);
        assert_eq!(enriched_job.company_logo_url, "/api/companies/comp-1/logo");
    }

    #[test]
    fn company_metrics_compute_empty_and_open_jobs() {
        let company = sample_company();
        let tpt = HashMap::from([("3273".to_string(), 7.4)]);

        let empty = build_enriched_company_with_metrics(&company, &[], None, &[], &[], &tpt, true);
        assert_eq!(empty.applicant_total, 0);
        assert_eq!(empty.total_quota, 0);
        assert_eq!(empty.estimated_acceptance_rate, 0.0);
        assert_eq!(empty.acceptance_chance, 0);
        assert_eq!(empty.competition_level, "Rendah");
        assert!(empty.trends.is_some());

        let jobs = vec![
            sample_job("j1", 2, 20, "D4/S1"),
            sample_job("j2", 3, 30, "D3"),
        ];
        let populated =
            build_enriched_company_with_metrics(&company, &jobs, None, &[], &[], &tpt, true);
        assert_eq!(populated.job_count, 2);
        assert_eq!(populated.total_quota, 5);
        assert!(populated.applicant_total >= 50);
        assert!((0.5..=65.0).contains(&populated.estimated_acceptance_rate));
        assert!(populated.acceptance_chance >= 5);
        let trends = populated.trends.unwrap();
        assert_eq!(trends.daily.len(), 7);
        assert_eq!(trends.weekly.len(), 4);
        assert_eq!(trends.monthly.len(), 3);
    }
}
