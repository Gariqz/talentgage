use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, NaiveDate, Utc};
use scraper::Html;
use serde::Deserialize;

use crate::db::Database;
use crate::models::{AppState, CompanyRecord, CompanySocials, JobRecord, SyncRunRecord};
use crate::sources::fetch_all_live_sources;

const MAX_POST_AGE_DAYS: i64 = 90;
const LIVE_SYNC_TIMEOUT_SECS: u64 = 20;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BaselinePortalFile {
    #[serde(default)]
    companies: Vec<BaselineCompany>,
    #[serde(default)]
    jobs: Vec<BaselineJob>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BaselineAts {
    #[serde(default)]
    provider: String,
    #[serde(default)]
    #[allow(dead_code)]
    target: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BaselineCompany {
    id: String,
    name: String,
    city: String,
    region_id: String,
    sector: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    website_url: String,
    #[serde(default)]
    career_url: String,
    #[serde(default)]
    logo_url: String,
    #[serde(default)]
    socials: CompanySocials,
    ats: Option<BaselineAts>,
    #[serde(default)]
    address: String,
    #[serde(default)]
    email: String,
    #[serde(default)]
    phone: String,
    #[serde(default)]
    company_size: String,
    #[serde(default)]
    industry: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BaselineJob {
    id: String,
    title: String,
    company_id: String,
    city: String,
    region_id: String,
    #[serde(default)]
    education: String,
    #[serde(default)]
    experience: String,
    #[serde(default)]
    work_mode: String,
    #[serde(default)]
    employment_type: String,
    salary: Option<[u64; 2]>,
    #[serde(default)]
    skills_required: Vec<String>,
    #[serde(default)]
    majors_preferred: Vec<String>,
    #[serde(default)]
    description: String,
    #[serde(default)]
    task: String,
    #[serde(default)]
    apply_url: String,
    #[serde(default)]
    days_ago: i64,
    #[serde(default = "default_quota")]
    quota: u32,
    #[serde(default)]
    applicant_count: u32,
}

fn default_quota() -> u32 {
    1
}

struct SyncRunningGuard {
    flag: Arc<AtomicBool>,
}

impl Drop for SyncRunningGuard {
    fn drop(&mut self) {
        self.flag.store(false, Ordering::SeqCst);
    }
}

/// Guards concurrent sync clicks via `state.sync_running` and runs the full sync pipeline.
pub async fn run_full_sync(state: &AppState) -> Result<SyncRunRecord, String> {
    if state
        .sync_running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Sinkronisasi lowongan sedang berjalan.".to_string());
    }

    let _guard = SyncRunningGuard {
        flag: Arc::clone(&state.sync_running),
    };

    run_sync_standalone(&state.db, &state.http, &state.root).await
}

fn prepare_validated_jobs(
    raw_jobs: Vec<JobRecord>,
    company_ids: &HashSet<String>,
    generic_urls: &HashSet<String>,
    now: DateTime<Utc>,
) -> Vec<JobRecord> {
    let cleaned_jobs: Vec<JobRecord> = raw_jobs
        .into_iter()
        .filter(|j| company_ids.contains(&j.company_id))
        .map(normalize_and_enrich_job)
        .filter(|j| is_fresh_job(j, now))
        .collect();

    merge_exact_duplicate_jobs(cleaned_jobs, generic_urls)
}

/// Ensures an empty database is immediately populated with the curated West Java baseline catalog
/// before HTTP requests arrive, without recording a sync run so the background scheduler still fetches live sources.
pub fn ensure_baseline_seeded(db: &Database, root: &Path) -> Result<(i64, i64), String> {
    let (existing_jobs, existing_companies) = db.count_totals()?;
    if existing_jobs > 0 {
        return Ok((existing_jobs, existing_companies));
    }

    let (baseline_companies, baseline_jobs) = load_baseline_portal(root)?;
    let generic_urls = collect_generic_company_urls(&baseline_companies);
    let company_ids: HashSet<String> = baseline_companies.iter().map(|c| c.id.clone()).collect();
    let deduped_jobs = prepare_validated_jobs(baseline_jobs, &company_ids, &generic_urls, Utc::now());

    for company in &baseline_companies {
        db.upsert_company(company)?;
    }
    for job in &deduped_jobs {
        db.upsert_job(job)?;
    }

    db.count_totals()
}

/// Runs the full baseline + live multi-source sync pipeline and records the run in SQLite.
pub async fn run_sync_standalone(
    db: &Database,
    http: &reqwest::Client,
    root: &Path,
) -> Result<SyncRunRecord, String> {
    let initial_sources = vec!["portal-jabar".to_string()];
    let run_id = db.record_sync_start(&initial_sources, "Memulai sinkronisasi multi-sumber.")?;

    let (baseline_companies, baseline_jobs) = match load_baseline_portal(root) {
        Ok(data) => data,
        Err(err) => {
            let _ = db.record_sync_finish(run_id, "failed", 0, 0, &initial_sources, &err);
            return Err(err);
        }
    };

    let mut live_timed_out = false;
    let (live_companies, live_jobs, live_sources) = match tokio::time::timeout(
        Duration::from_secs(LIVE_SYNC_TIMEOUT_SECS),
        fetch_all_live_sources(http, &baseline_companies, root),
    )
    .await
    {
        Ok(res) => res,
        Err(_) => {
            live_timed_out = true;
            eprintln!(
                "[sync] Batas waktu {}s tercapai untuk sumber langsung, memakai katalog dasar.",
                LIVE_SYNC_TIMEOUT_SECS
            );
            (Vec::new(), Vec::new(), Vec::new())
        }
    };

    let merged_companies = merge_companies(baseline_companies, live_companies);
    let generic_urls = collect_generic_company_urls(&merged_companies);
    let company_ids: HashSet<String> = merged_companies.iter().map(|c| c.id.clone()).collect();

    let mut combined_jobs = Vec::with_capacity(baseline_jobs.len() + live_jobs.len());
    combined_jobs.extend(baseline_jobs);
    combined_jobs.extend(live_jobs);

    let deduped_jobs = prepare_validated_jobs(combined_jobs, &company_ids, &generic_urls, Utc::now());

    let mut persist_errors = Vec::new();
    for company in &merged_companies {
        if let Err(err) = db.upsert_company(company) {
            persist_errors.push(err);
        }
    }
    for job in &deduped_jobs {
        if let Err(err) = db.upsert_job(job) {
            persist_errors.push(err);
        }
    }

    let (total_jobs, total_companies) = db.count_totals()?;

    let mut all_sources = vec!["portal-jabar".to_string()];
    for src in live_sources {
        if !all_sources.contains(&src) {
            all_sources.push(src);
        }
    }

    let note = if !persist_errors.is_empty() {
        format!(
            "Sinkronisasi selesai dengan {} catatan simpan ({} lowongan aktif).",
            persist_errors.len(),
            deduped_jobs.len()
        )
    } else if live_timed_out {
        format!(
            "Sumber langsung melewati batas {} detik; {} lowongan tervalidasi tersimpan.",
            LIVE_SYNC_TIMEOUT_SECS,
            deduped_jobs.len()
        )
    } else {
        format!(
            "Sinkronisasi selesai: {} lowongan dari {} sumber aktif.",
            deduped_jobs.len(),
            all_sources.len()
        )
    };

    db.record_sync_finish(
        run_id,
        "success",
        total_jobs,
        total_companies,
        &all_sources,
        &note,
    )?;

    db.get_latest_sync()?
        .ok_or_else(|| "Gagal membaca ringkasan sinkronisasi terbaru.".to_string())
}

fn load_baseline_portal(root: &Path) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let path = root.join("data/portal/real_companies_jabar.json");
    let raw = std::fs::read_to_string(&path).map_err(|e| {
        format!(
            "Gagal membaca berkas katalog dasar {}: {}",
            path.display(),
            e
        )
    })?;
    let parsed: BaselinePortalFile = serde_json::from_str(&raw)
        .map_err(|e| format!("Format JSON katalog dasar tidak valid: {}", e))?;

    let now = Utc::now();
    let now_iso = now.to_rfc3339();

    let companies: Vec<CompanyRecord> = parsed
        .companies
        .into_iter()
        .map(|c| {
            let ats_platforms = match c.ats {
                Some(ats) if !ats.provider.trim().is_empty() => vec![ats.provider.trim().to_string()],
                _ => Vec::new(),
            };
            CompanyRecord {
                id: c.id,
                name: c.name,
                city: c.city,
                region_id: c.region_id,
                sector: c.sector,
                description: c.description,
                website_url: c.website_url,
                career_url: c.career_url,
                logo_url: c.logo_url,
                socials: c.socials,
                ats_platforms,
                updated_at: now_iso.clone(),
                address: c.address,
                email: c.email,
                phone: c.phone,
                company_size: c.company_size,
                industry: c.industry,
            }
        })
        .collect();

    let jobs: Vec<JobRecord> = parsed
        .jobs
        .into_iter()
        .map(|j| {
            let clamped_days = j.days_ago.clamp(0, 45);
            let posted_dt = now - chrono::Duration::days(clamped_days);
            let posted_iso = posted_dt.to_rfc3339();
            let (salary_min, salary_max) = match j.salary {
                Some([a, b]) => (Some(a), Some(b.max(a))),
                None => (None, None),
            };
            JobRecord {
                id: j.id,
                title: j.title,
                company_id: j.company_id,
                city: j.city,
                region_id: j.region_id,
                education: j.education,
                experience: j.experience,
                work_mode: j.work_mode,
                employment_type: j.employment_type,
                salary_min,
                salary_max,
                description: j.description,
                task: j.task,
                skills_required: j.skills_required,
                majors_preferred: j.majors_preferred,
                apply_url: j.apply_url,
                source: "portal-jabar".to_string(),
                posted_at: posted_iso.clone(),
                updated_at: posted_iso,
                expires_at: None,
                quota: j.quota.max(1),
                applicant_count: j.applicant_count,
            }
        })
        .collect();

    Ok((companies, jobs))
}

fn merge_companies(
    baseline: Vec<CompanyRecord>,
    live: Vec<CompanyRecord>,
) -> Vec<CompanyRecord> {
    let mut map: HashMap<String, CompanyRecord> = HashMap::new();
    for c in baseline {
        map.insert(c.id.clone(), c);
    }
    for incoming in live {
        match map.get_mut(&incoming.id) {
            Some(existing) => {
                if existing.logo_url.trim().is_empty() && !incoming.logo_url.trim().is_empty() {
                    existing.logo_url = incoming.logo_url;
                }
                if existing.website_url.trim().is_empty() && !incoming.website_url.trim().is_empty() {
                    existing.website_url = incoming.website_url;
                }
                if existing.career_url.trim().is_empty() && !incoming.career_url.trim().is_empty() {
                    existing.career_url = incoming.career_url;
                }
                if existing.address.trim().is_empty() && !incoming.address.trim().is_empty() {
                    existing.address = incoming.address;
                }
                if existing.email.trim().is_empty() && !incoming.email.trim().is_empty() {
                    existing.email = incoming.email;
                }
                if existing.phone.trim().is_empty() && !incoming.phone.trim().is_empty() {
                    existing.phone = incoming.phone;
                }
                if existing.company_size.trim().is_empty()
                    && !incoming.company_size.trim().is_empty()
                {
                    existing.company_size = incoming.company_size;
                }
                if existing.industry.trim().is_empty() && !incoming.industry.trim().is_empty() {
                    existing.industry = incoming.industry;
                }
                for plat in incoming.ats_platforms {
                    if !plat.is_empty() && !existing.ats_platforms.contains(&plat) {
                        existing.ats_platforms.push(plat);
                    }
                }
                existing.updated_at = incoming.updated_at;
            }
            None => {
                map.insert(incoming.id.clone(), incoming);
            }
        }
    }
    let mut out: Vec<CompanyRecord> = map.into_values().collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

fn normalize_url_key(raw: &str) -> String {
    raw.trim().trim_end_matches('/').to_lowercase()
}

fn collect_generic_company_urls(companies: &[CompanyRecord]) -> HashSet<String> {
    let mut generic = HashSet::new();
    for c in companies {
        let career = normalize_url_key(&c.career_url);
        if !career.is_empty() {
            generic.insert(career);
        }
        let website = normalize_url_key(&c.website_url);
        if !website.is_empty() {
            generic.insert(website);
        }
    }
    generic
}

/// Strips HTML tags cleanly with `scraper` and collapses excessive whitespace.
pub fn strip_html_clean(raw: &str) -> String {
    if raw.trim().is_empty() {
        return String::new();
    }
    let fragment = Html::parse_fragment(raw);
    let mut out = String::with_capacity(raw.len());
    for text in fragment.root_element().text() {
        let piece = text.trim();
        if piece.is_empty() {
            continue;
        }
        let starts_with_punct = matches!(
            piece.chars().next(),
            Some('.' | ',' | ';' | ':' | '!' | '?' | ')' | ']')
        );
        let ends_with_open = out.ends_with('(') || out.ends_with('[');
        if !out.is_empty() && !starts_with_punct && !ends_with_open {
            out.push(' ');
        }
        out.push_str(piece);
    }
    let collapsed: String = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() > 4000 {
        collapsed.chars().take(4000).collect::<String>() + "..."
    } else {
        collapsed
    }
}

fn infer_skills_from_text(text_lower: &str) -> Vec<String> {
    let catalog: [(&str, &str); 28] = [
        ("rust", "Rust"),
        ("golang", "Go"),
        (" go ", "Go"),
        ("python", "Python"),
        ("typescript", "TypeScript"),
        ("javascript", "JavaScript"),
        ("react", "React"),
        ("sql", "SQL"),
        ("postgresql", "PostgreSQL"),
        ("docker", "Docker"),
        ("kubernetes", "Kubernetes"),
        ("aws", "AWS"),
        ("autocad", "AutoCAD"),
        ("solidworks", "SolidWorks"),
        ("plc", "Pemrograman PLC"),
        ("scada", "SCADA"),
        ("sap", "SAP"),
        ("excel", "Excel"),
        ("haccp", "HACCP"),
        ("cpob", "CPOB"),
        ("iso 9001", "ISO 9001"),
        ("lean", "Lean Manufacturing"),
        ("k3", "K3 Industri"),
        ("akuntansi", "Akuntansi"),
        ("accounting", "Akuntansi"),
        ("figma", "Figma"),
        ("tableau", "Tableau"),
        ("flutter", "Flutter"),
    ];

    let padded = format!(" {} ", text_lower);
    let mut found = Vec::new();
    for (needle, label) in catalog {
        if padded.contains(needle) && !found.iter().any(|x| x == label) {
            found.push(label.to_string());
            if found.len() >= 6 {
                break;
            }
        }
    }
    found
}

fn infer_majors_from_text(text_lower: &str) -> Vec<String> {
    let catalog: [(&str, &str); 16] = [
        ("informatika", "Teknik Informatika"),
        ("software", "Teknik Informatika"),
        ("backend", "Teknik Informatika"),
        ("frontend", "Teknik Informatika"),
        ("data", "Statistika"),
        ("elektro", "Teknik Elektro"),
        ("plc", "Teknik Elektro"),
        ("mesin", "Teknik Mesin"),
        ("mekanik", "Teknik Mesin"),
        ("industri", "Teknik Industri"),
        ("kimia", "Teknik Kimia"),
        ("farmasi", "Farmasi"),
        ("pangan", "Teknologi Pangan"),
        ("akuntansi", "Akuntansi"),
        ("keuangan", "Manajemen Keuangan"),
        ("keperawatan", "Keperawatan"),
    ];

    let mut found = Vec::new();
    for (needle, label) in catalog {
        if text_lower.contains(needle) && !found.iter().any(|x| x == label) {
            found.push(label.to_string());
            if found.len() >= 4 {
                break;
            }
        }
    }
    found
}

fn normalize_and_enrich_job(mut job: JobRecord) -> JobRecord {
    job.title = job.title.split_whitespace().collect::<Vec<_>>().join(" ");
    job.description = strip_html_clean(&job.description);
    job.task = strip_html_clean(&job.task);

    if job.education.trim().is_empty() {
        job.education = "D4/S1".to_string();
    }
    if job.experience.trim().is_empty() {
        job.experience = "1-3 tahun".to_string();
    }
    if job.work_mode.trim().is_empty() {
        job.work_mode = "Onsite".to_string();
    }
    if job.employment_type.trim().is_empty() {
        job.employment_type = "Full-time".to_string();
    }

    let combined = format!("{} {}", job.title, job.description).to_lowercase();
    if job.skills_required.is_empty() {
        job.skills_required = infer_skills_from_text(&combined);
    }
    if job.majors_preferred.is_empty() {
        job.majors_preferred = infer_majors_from_text(&combined);
    }

    job
}

fn parse_utc_datetime(raw: &str) -> Option<DateTime<Utc>> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return Some(dt.with_timezone(&Utc));
    }
    if let Ok(dt) = DateTime::parse_from_rfc2822(trimmed) {
        return Some(dt.with_timezone(&Utc));
    }
    NaiveDate::parse_from_str(trimmed.get(..10).unwrap_or(trimmed), "%Y-%m-%d")
        .ok()
        .and_then(|d| d.and_hms_opt(12, 0, 0))
        .map(|ndt| DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc))
}

/// Discards postings older than 90 days or with an expiration timestamp in the past.
pub fn is_fresh_job(job: &JobRecord, now: DateTime<Utc>) -> bool {
    if let Some(exp_raw) = job.expires_at.as_deref() {
        if let Some(exp_dt) = parse_utc_datetime(exp_raw) {
            if exp_dt < now {
                return false;
            }
        }
    }

    let ref_dt = parse_utc_datetime(&job.updated_at).or_else(|| parse_utc_datetime(&job.posted_at));
    match ref_dt {
        Some(dt) => (now - dt).num_days() <= MAX_POST_AGE_DAYS,
        None => true,
    }
}

fn is_specific_posting_url(norm_url: &str, generic_urls: &HashSet<String>) -> bool {
    if norm_url.is_empty() || generic_urls.contains(norm_url) {
        return false;
    }
    if let Ok(parsed) = url::Url::parse(norm_url) {
        let path = parsed.path().trim_matches('/');
        if path.is_empty() && parsed.query().is_none() {
            return false;
        }
        return true;
    }
    false
}

fn merge_job_pair(existing: &mut JobRecord, incoming: JobRecord) {
    let existing_ts = parse_utc_datetime(&existing.updated_at)
        .or_else(|| parse_utc_datetime(&existing.posted_at));
    let incoming_ts = parse_utc_datetime(&incoming.updated_at)
        .or_else(|| parse_utc_datetime(&incoming.posted_at));
    let incoming_is_newer = match (existing_ts, incoming_ts) {
        (Some(e), Some(i)) => i > e,
        (None, Some(_)) => true,
        _ => false,
    };

    if incoming_is_newer {
        if existing.salary_min.is_none() {
            existing.salary_min = incoming.salary_min;
        } else if incoming.salary_min.is_some() {
            existing.salary_min = incoming.salary_min;
        }
        if existing.salary_max.is_none() {
            existing.salary_max = incoming.salary_max;
        } else if incoming.salary_max.is_some() {
            existing.salary_max = incoming.salary_max;
        }
        if !incoming.description.is_empty() {
            existing.description = incoming.description;
        }
        if !incoming.task.is_empty() {
            existing.task = incoming.task;
        }
        if !incoming.skills_required.is_empty() {
            existing.skills_required = incoming.skills_required;
        }
        if !incoming.majors_preferred.is_empty() {
            existing.majors_preferred = incoming.majors_preferred;
        }
        if !incoming.apply_url.is_empty() {
            existing.apply_url = incoming.apply_url;
        }
        existing.updated_at = incoming.updated_at;
        if !incoming.posted_at.is_empty() {
            existing.posted_at = incoming.posted_at;
        }
        if incoming.expires_at.is_some() {
            existing.expires_at = incoming.expires_at;
        }
        existing.applicant_count = existing.applicant_count.max(incoming.applicant_count);
        existing.quota = existing.quota.max(incoming.quota);
    } else {
        if existing.salary_min.is_none() {
            existing.salary_min = incoming.salary_min;
        }
        if existing.salary_max.is_none() {
            existing.salary_max = incoming.salary_max;
        }
        if existing.description.is_empty() && !incoming.description.is_empty() {
            existing.description = incoming.description;
        }
        if existing.task.is_empty() && !incoming.task.is_empty() {
            existing.task = incoming.task;
        }
        if existing.skills_required.is_empty() && !incoming.skills_required.is_empty() {
            existing.skills_required = incoming.skills_required;
        }
        if existing.majors_preferred.is_empty() && !incoming.majors_preferred.is_empty() {
            existing.majors_preferred = incoming.majors_preferred;
        }
        if existing.apply_url.is_empty() && !incoming.apply_url.is_empty() {
            existing.apply_url = incoming.apply_url;
        }
        existing.applicant_count = existing.applicant_count.max(incoming.applicant_count);
    }
}

/// Merges ONLY exact identical duplicates:
/// - identical normalized `(company_id, title, region_id)`, OR
/// - identical non-empty specific `apply_url` (excluding shared generic company career portals).
pub fn merge_exact_duplicate_jobs(
    jobs: Vec<JobRecord>,
    generic_urls: &HashSet<String>,
) -> Vec<JobRecord> {
    let mut merged: Vec<JobRecord> = Vec::with_capacity(jobs.len());
    let mut by_identity: HashMap<(String, String, String), usize> = HashMap::new();
    let mut by_apply_url: HashMap<String, usize> = HashMap::new();

    for job in jobs {
        let identity_key = (
            job.company_id.trim().to_lowercase(),
            job.title
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase(),
            job.region_id.trim().to_string(),
        );
        let url_key = normalize_url_key(&job.apply_url);
        let specific_url = is_specific_posting_url(&url_key, generic_urls);

        let existing_idx = by_identity.get(&identity_key).copied().or_else(|| {
            if specific_url {
                by_apply_url.get(&url_key).copied()
            } else {
                None
            }
        });

        if let Some(idx) = existing_idx {
            merge_job_pair(&mut merged[idx], job);
        } else {
            let idx = merged.len();
            by_identity.insert(identity_key, idx);
            if specific_url {
                by_apply_url.insert(url_key, idx);
            }
            merged.push(job);
        }
    }

    merged
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_job(id: &str, title: &str, region_id: &str, apply_url: &str, days_ago: i64) -> JobRecord {
        let ts = (Utc::now() - chrono::Duration::days(days_ago)).to_rfc3339();
        JobRecord {
            id: id.to_string(),
            title: title.to_string(),
            company_id: "bank-bjb".to_string(),
            city: "Kota Bandung".to_string(),
            region_id: region_id.to_string(),
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: "Onsite".to_string(),
            employment_type: "Full-time".to_string(),
            salary_min: None,
            salary_max: None,
            description: "<p>Menganalisis data <strong>SQL</strong> dan <em>Python</em>.</p>".to_string(),
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url: apply_url.to_string(),
            source: "portal-jabar".to_string(),
            posted_at: ts.clone(),
            updated_at: ts,
            expires_at: None,
            quota: 2,
            applicant_count: 10,
        }
    }

    #[test]
    fn strips_html_and_infers_skills() {
        let job = normalize_and_enrich_job(sample_job(
            "j1",
            "Data Analyst",
            "3273",
            "https://www.bankbjb.co.id/karir",
            2,
        ));
        assert_eq!(job.description, "Menganalisis data SQL dan Python.");
        assert!(job.skills_required.contains(&"SQL".to_string()));
        assert!(job.skills_required.contains(&"Python".to_string()));
        assert!(job.majors_preferred.contains(&"Statistika".to_string()));
    }

    #[test]
    fn filters_stale_and_expired_jobs() {
        let now = Utc::now();
        let fresh = sample_job("j1", "Analyst", "3273", "https://example.com/1", 10);
        assert!(is_fresh_job(&fresh, now));

        let stale = sample_job("j2", "Old Role", "3273", "https://example.com/2", 95);
        assert!(!is_fresh_job(&stale, now));

        let mut expired = sample_job("j3", "Expired Role", "3273", "https://example.com/3", 2);
        expired.expires_at = Some((now - chrono::Duration::days(1)).to_rfc3339());
        assert!(!is_fresh_job(&expired, now));
    }

    #[test]
    fn merges_only_exact_duplicates_and_preserves_branches() {
        let mut generic = HashSet::new();
        generic.insert("https://www.bankbjb.co.id/karir".to_string());

        let branch_a = sample_job(
            "bjb-1",
            "Staf Pembiayaan UMKM",
            "3203",
            "https://www.bankbjb.co.id/karir",
            5,
        );
        let branch_b = sample_job(
            "bjb-2",
            "Customer Service Cabang",
            "3206",
            "https://www.bankbjb.co.id/karir",
            5,
        );
        let dup_specific_old = sample_job(
            "bjb-3",
            "Backend Engineer",
            "3273",
            "https://jobs.example.com/post/42",
            10,
        );
        let mut dup_specific_new = sample_job(
            "bjb-4",
            "Backend Engineer",
            "3273",
            "https://jobs.example.com/post/42",
            1,
        );
        dup_specific_new.salary_min = Some(8000000);

        let merged = merge_exact_duplicate_jobs(
            vec![branch_a, branch_b, dup_specific_old, dup_specific_new],
            &generic,
        );
        assert_eq!(merged.len(), 3);
        let be = merged.iter().find(|j| j.title == "Backend Engineer").unwrap();
        assert_eq!(be.salary_min, Some(8000000));
    }

    #[test]
    fn ensure_baseline_seeded_populates_empty_db_idempotently() {
        let tmp = std::env::temp_dir().join(format!(
            "talentgage_seed_test_{}",
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let db = Database::open(&tmp).expect("temp db must open");
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("workspace root must exist");

        let (jobs, companies) =
            ensure_baseline_seeded(&db, root).expect("initial baseline seed must succeed");
        assert!(companies >= 50, "expected >= 50 companies, got {}", companies);
        assert!(jobs >= 60, "expected >= 60 jobs, got {}", jobs);
        assert!(
            db.get_latest_sync().expect("sync read ok").is_none(),
            "baseline seed must leave sync_runs empty so daily sync triggers"
        );

        let (jobs2, companies2) =
            ensure_baseline_seeded(&db, root).expect("second baseline seed must succeed");
        assert_eq!((jobs2, companies2), (jobs, companies));

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
