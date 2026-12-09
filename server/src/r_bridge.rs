use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::models::{
    CompanyRecord, EnrichedCompany, EnrichedJob, FullProfile, JobDailyActivity, JobRecord,
    MatchBreakdown, TrendPoint, TrendsData,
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

fn edu_rank(label: &str) -> Option<u8> {
    let norm = label.trim().to_lowercase();
    if norm.is_empty() {
        return None;
    }
    if norm.contains("s3") || norm.contains("doktor") {
        Some(8)
    } else if norm.contains("s2") || norm.contains("magister") {
        Some(7)
    } else if norm.contains("s1") || norm.contains("d4") || norm.contains("sarjana") {
        Some(6)
    } else if norm.contains("d3") || norm.contains("diploma 3") {
        Some(5)
    } else if norm.contains("d1") || norm.contains("d2") {
        Some(4)
    } else if norm.contains("sma") || norm.contains("smk") || norm.contains("slta") {
        Some(3)
    } else if norm.contains("smp") || norm.contains("sltp") {
        Some(2)
    } else if norm.contains("sd") {
        Some(1)
    } else {
        None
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
        "{} {} {} {}",
        prof.roles.join(" "),
        prof.skills.join(" "),
        prof.major,
        prof.bio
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
    let location_score: u8 = if is_remote {
        95
    } else if prof.regions.is_empty() {
        72
    } else if prof.regions.iter().any(|r| r == &job.region_id) {
        100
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
    if location_score >= 95 {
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

/// Fast calibrated Rust mirror of the R chance model for low-latency batch scoring.
pub fn estimate_chance_fast(
    job: &JobRecord,
    fit_score: u8,
    tpt_pct: f64,
) -> (u8, String, u32, f64) {
    let seed = stable_seed(&job.id);
    let quota = job.quota.max(1);
    let tpt = tpt_pct.clamp(2.5, 14.0);

    // Calibrate baseline applicant pool when real click count is still low.
    let baseline_pool = (8.0 + (tpt * 2.2) + ((seed % 18) as f64)).round() as u32;
    let applicant_total = job.applicant_count.max(baseline_pool);

    let base_rate = (quota as f64 / applicant_total.max(1) as f64).clamp(0.01, 0.85);
    let ratio = applicant_total as f64 / quota as f64;

    let competition_level = if ratio <= 12.0 {
        "Rendah"
    } else if ratio <= 28.0 {
        "Sedang"
    } else if ratio <= 55.0 {
        "Tinggi"
    } else {
        "Sangat Tinggi"
    }
    .to_string();

    let fit_factor = (fit_score as f64) / 100.0;
    let tpt_pressure = ((10.0 - tpt) / 10.0).clamp(-0.35, 0.35);
    let blended = (base_rate * 100.0) * 0.42 + (fit_factor * 72.0) * 0.58 + (tpt_pressure * 10.0);
    let acceptance_chance = blended.round().clamp(5.0, 92.0) as u8;

    let estimated_acceptance_rate = ((base_rate * 1000.0).round()) / 1000.0;

    (
        acceptance_chance,
        competition_level,
        applicant_total,
        estimated_acceptance_rate,
    )
}

pub fn build_trends_fast(
    job: &JobRecord,
    activity: &[JobDailyActivity],
    tpt_pct: f64,
) -> TrendsData {
    let seed = stable_seed(&job.id);
    let quota = job.quota.max(1) as f64;
    let tpt = tpt_pct.clamp(2.5, 14.0);
    let today = Utc::now().date_naive();

    let activity_map: HashMap<&str, &JobDailyActivity> =
        activity.iter().map(|a| (a.day.as_str(), a)).collect();

    let mut daily = Vec::with_capacity(7);
    for i in (0..7).rev() {
        let day = today - chrono::Duration::days(i);
        let key = day.format("%Y-%m-%d").to_string();
        let label = if i == 0 {
            "Hari ini".to_string()
        } else {
            format!("H-{}", i)
        };
        let real_applies = activity_map.get(key.as_str()).map(|a| a.applies).unwrap_or(0);
        let wave = ((seed.wrapping_add((i as u64) * 17)) % 5) as u32;
        let baseline = (((tpt * 0.35) as u32) + wave).max(1);
        let applicants = baseline + real_applies;
        let accepted_estimate = ((applicants as f64) * (quota / 25.0).clamp(0.03, 0.35)).round() as u32;
        daily.push(TrendPoint {
            label,
            applicants,
            accepted_estimate,
        });
    }

    let mut weekly = Vec::with_capacity(4);
    for w in (0..4).rev() {
        let label = format!("Minggu {}", 4 - w);
        let wave = ((seed.wrapping_add((w as u64) * 31)) % 14) as u32;
        let applicants = (((tpt * 2.2) as u32) + 6 + wave).max(4);
        let accepted_estimate = ((applicants as f64) * (quota / 24.0).clamp(0.04, 0.32))
            .round()
            .max(1.0) as u32;
        weekly.push(TrendPoint {
            label,
            applicants,
            accepted_estimate,
        });
    }

    let mut monthly = Vec::with_capacity(3);
    for (idx, label) in ["2 bulan lalu", "Bulan lalu", "Bulan ini"].iter().enumerate() {
        let m = 2 - idx as i64;
        let wave = ((seed.wrapping_add((m as u64) * 43)) % 35) as u32;
        let applicants = (((tpt * 7.5) as u32) + 22 + wave).max(12);
        let accepted_estimate = ((applicants as f64) * (quota / 25.0).clamp(0.04, 0.30))
            .round()
            .max(1.0) as u32;
        monthly.push(TrendPoint {
            label: (*label).to_string(),
            applicants,
            accepted_estimate,
        });
    }

    TrendsData {
        daily,
        weekly,
        monthly,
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
        estimate_chance_fast(job, breakdown.overall, tpt_pct);
    let mut trends = build_trends_fast(job, activity, tpt_pct);

    let script_path = root.join("scripts/score_jobs.R");
    if r_available && script_path.exists() {
        let activity_map: HashMap<&str, &JobDailyActivity> =
            activity.iter().map(|a| (a.day.as_str(), a)).collect();
        let today = Utc::now().date_naive();
        let daily_events: Vec<u32> = (0..7)
            .rev()
            .map(|i| {
                let key = (today - chrono::Duration::days(i)).format("%Y-%m-%d").to_string();
                activity_map
                    .get(key.as_str())
                    .map(|a| a.applies.saturating_add(a.views))
                    .unwrap_or(0)
            })
            .collect();

        let payload = RScoreInput {
            job,
            fit_score: breakdown.overall,
            major_match: breakdown.major_match,
            daily_events,
        };

        let map_pts = |pts: Vec<RTrendPoint>| -> Vec<TrendPoint> {
            pts.into_iter()
                .map(|p| TrendPoint {
                    label: p.label,
                    applicants: p.applicants.round().max(0.0) as u32,
                    accepted_estimate: p.accepted_estimate.round().max(0.0) as u32,
                })
                .collect()
        };

        if let Ok(json_in) = serde_json::to_vec(&payload) {
            if let Ok(mut child) = Command::new("Rscript")
                .arg(&script_path)
                .current_dir(root)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
            {
                if let Some(mut stdin) = child.stdin.take() {
                    let _ = stdin.write_all(&json_in).await;
                    let _ = stdin.shutdown().await;
                }

                if let Ok(Ok(output)) =
                    tokio::time::timeout(Duration::from_secs(3), child.wait_with_output()).await
                {
                    if output.status.success() {
                        if let Ok(parsed) = serde_json::from_slice::<RScoreOutput>(&output.stdout) {
                            if let Some(t) = parsed.trends {
                                trends = TrendsData {
                                    daily: map_pts(t.daily),
                                    weekly: map_pts(t.weekly),
                                    monthly: map_pts(t.monthly),
                                };
                            }
                            if let Some(c) = parsed.acceptance_chance {
                                chance = (c.round().clamp(1.0, 99.0)) as u8;
                            }
                            if let Some(cl) = parsed.competition_level {
                                comp_level = cl;
                            }
                            if let Some(at) = parsed.applicant_total {
                                applicant_total = at.round().max(0.0) as u32;
                            }
                            if let Some(er) = parsed.estimated_acceptance_rate {
                                est_rate = er;
                            }
                        }
                    }
                }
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

pub fn build_enriched_company(company: &CompanyRecord, job_count: i64) -> EnrichedCompany {
    let logo_url = if company.logo_url.trim().is_empty() {
        format!("/api/companies/{}/logo", company.id)
    } else {
        company.logo_url.clone()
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
        estimate_chance_fast(job, breakdown.overall, tpt_pct);

    let salary = match (job.salary_min, job.salary_max) {
        (Some(min_s), Some(max_s)) => Some([min_s, max_s]),
        (Some(min_s), None) => Some([min_s, min_s]),
        (None, Some(max_s)) => Some([max_s, max_s]),
        (None, None) => None,
    };

    let company_logo_url = if company.logo_url.trim().is_empty() {
        format!("/api/companies/{}/logo", company.id)
    } else {
        company.logo_url.clone()
    };

    EnrichedJob {
        id: job.id.clone(),
        title: job.title.clone(),
        company_id: company.id.clone(),
        company_name: company.name.clone(),
        company_logo_url,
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
