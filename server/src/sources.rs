use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, NaiveDate, Utc};
use regex::Regex;
use reqwest::StatusCode;
use scraper::{Html, Selector};
use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tokio::sync::{Mutex, Semaphore};
use url::Url;

use crate::models::{CompanyRecord, CompanySocials, JobRecord};

const USER_AGENT: &str = "TalentGageBot/1.0 (+https://talentgage.local; polite-career-aggregator)";
const HOST_TIMEOUT_SECS: u64 = 8;
const CRAWL_DELAY_MS: u64 = 250;
const MAX_JSONLD_TARGETS: usize = 48;

#[derive(Debug, Clone)]
pub struct AtsTarget {
    pub company_id: String,
    pub company_name: String,
    pub city: String,
    pub region_id: String,
    pub provider: String,
    pub target: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SeedFile {
    #[serde(default)]
    companies: Vec<SeedCompanyAts>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SeedCompanyAts {
    id: String,
    name: String,
    city: String,
    region_id: String,
    #[serde(default)]
    career_url: String,
    ats: Option<SeedAtsSpec>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SeedAtsSpec {
    #[serde(default)]
    provider: String,
    #[serde(default)]
    target: String,
}

/// Maps West Java cities, regencies, industrial hubs, and explicit remote Indonesia locations
/// to their canonical 4-digit BPS region code and official Indonesian display name.
pub fn map_west_java_region(location: &str) -> Option<(&'static str, &'static str)> {
    let norm = location.trim().to_lowercase();
    if norm.is_empty() {
        return None;
    }

    // Reject obvious non-West-Java locations that share substrings (e.g. Banjarbaru/Banjarmasin, Sleman Depok).
    let has_other_banjar = norm.contains("banjarmasin")
        || norm.contains("banjarbaru")
        || norm.contains("banjarnegara");
    let has_yogya_depok =
        (norm.contains("yogyakarta") || norm.contains("sleman")) && !norm.contains("jawa barat");

    // 1. Direct BPS code hits (if present in location metadata).
    let bps_table: [(&str, &str); 27] = [
        ("3201", "Kabupaten Bogor"),
        ("3202", "Kabupaten Sukabumi"),
        ("3203", "Kabupaten Cianjur"),
        ("3204", "Kabupaten Bandung"),
        ("3205", "Kabupaten Garut"),
        ("3206", "Kabupaten Tasikmalaya"),
        ("3207", "Kabupaten Ciamis"),
        ("3208", "Kabupaten Kuningan"),
        ("3209", "Kabupaten Cirebon"),
        ("3210", "Kabupaten Majalengka"),
        ("3211", "Kabupaten Sumedang"),
        ("3212", "Kabupaten Indramayu"),
        ("3213", "Kabupaten Subang"),
        ("3214", "Kabupaten Purwakarta"),
        ("3215", "Kabupaten Karawang"),
        ("3216", "Kabupaten Bekasi"),
        ("3217", "Kabupaten Bandung Barat"),
        ("3218", "Kabupaten Pangandaran"),
        ("3271", "Kota Bogor"),
        ("3272", "Kota Sukabumi"),
        ("3273", "Kota Bandung"),
        ("3274", "Kota Cirebon"),
        ("3275", "Kota Bekasi"),
        ("3276", "Kota Depok"),
        ("3277", "Kota Cimahi"),
        ("3278", "Kota Tasikmalaya"),
        ("3279", "Kota Banjar"),
    ];
    for (code, name) in bps_table {
        if norm.contains(code) {
            return Some((code, name));
        }
    }

    // 2. Specific industrial zones, subdistricts, and multi-word regency/city names first.
    if norm.contains("lembang")
        || norm.contains("padalarang")
        || norm.contains("cimareme")
        || norm.contains("ngamprah")
        || norm.contains("bandung barat")
        || norm.contains("west bandung")
        || norm.contains("kota baru parahyangan")
    {
        return Some(("3217", "Kabupaten Bandung Barat"));
    }

    if norm.contains("cikarang")
        || norm.contains("jababeka")
        || norm.contains("meikarta")
        || norm.contains("deltamas")
        || norm.contains("mm2100")
        || norm.contains("cibitung")
        || norm.contains("tambun")
        || norm.contains("kabupaten bekasi")
        || norm.contains("kab. bekasi")
        || norm.contains("kab bekasi")
        || norm.contains("bekasi regency")
    {
        return Some(("3216", "Kabupaten Bekasi"));
    }

    if norm.contains("cikampek")
        || norm.contains("kiic")
        || norm.contains("suryacipta")
        || norm.contains("karawang")
    {
        return Some(("3215", "Kabupaten Karawang"));
    }

    if norm.contains("pelabuhanratu")
        || norm.contains("palabuhanratu")
        || norm.contains("cicurug")
        || norm.contains("cibadak")
        || norm.contains("cikembar")
        || norm.contains("kabupaten sukabumi")
        || norm.contains("kab. sukabumi")
        || norm.contains("kab sukabumi")
        || norm.contains("sukabumi regency")
    {
        return Some(("3202", "Kabupaten Sukabumi"));
    }

    if norm.contains("soreang")
        || norm.contains("rancaekek")
        || norm.contains("dayeuhkolot")
        || norm.contains("banjaran")
        || norm.contains("majalaya")
        || norm.contains("cileunyi")
        || norm.contains("kabupaten bandung")
        || norm.contains("kab. bandung")
        || norm.contains("kab bandung")
        || norm.contains("bandung regency")
    {
        return Some(("3204", "Kabupaten Bandung"));
    }

    if norm.contains("sentul")
        || norm.contains("cibinong")
        || norm.contains("citeureup")
        || norm.contains("ciawi")
        || norm.contains("gunung putri")
        || norm.contains("cileungsi")
        || norm.contains("kabupaten bogor")
        || norm.contains("kab. bogor")
        || norm.contains("kab bogor")
        || norm.contains("bogor regency")
    {
        return Some(("3201", "Kabupaten Bogor"));
    }

    if norm.contains("jatinangor") || norm.contains("cimanggung") || norm.contains("sumedang") {
        return Some(("3211", "Kabupaten Sumedang"));
    }

    if norm.contains("balongan") || norm.contains("indramayu") {
        return Some(("3212", "Kabupaten Indramayu"));
    }

    if norm.contains("singaparna")
        || norm.contains("kabupaten tasikmalaya")
        || norm.contains("kab. tasikmalaya")
        || norm.contains("kab tasikmalaya")
        || norm.contains("tasikmalaya regency")
    {
        return Some(("3206", "Kabupaten Tasikmalaya"));
    }

    if norm.contains("palimanan")
        || norm.contains("kanci")
        || norm.contains("astanajapura")
        || norm.contains("kabupaten cirebon")
        || norm.contains("kab. cirebon")
        || norm.contains("kab cirebon")
        || norm.contains("cirebon regency")
    {
        return Some(("3209", "Kabupaten Cirebon"));
    }

    // 3. Explicit Kota matches and remaining regencies.
    if norm.contains("kota bogor") || contains_word(&norm, "bogor") {
        return Some(("3271", "Kota Bogor"));
    }
    if norm.contains("kota sukabumi") || contains_word(&norm, "sukabumi") {
        return Some(("3272", "Kota Sukabumi"));
    }
    if norm.contains("kota bandung") || contains_word(&norm, "bandung") {
        return Some(("3273", "Kota Bandung"));
    }
    if norm.contains("kota cirebon") || contains_word(&norm, "cirebon") {
        return Some(("3274", "Kota Cirebon"));
    }
    if norm.contains("kota bekasi") || contains_word(&norm, "bekasi") {
        return Some(("3275", "Kota Bekasi"));
    }
    if !has_yogya_depok && (norm.contains("kota depok") || contains_word(&norm, "depok")) {
        return Some(("3276", "Kota Depok"));
    }
    if norm.contains("kota cimahi") || contains_word(&norm, "cimahi") {
        return Some(("3277", "Kota Cimahi"));
    }
    if norm.contains("kota tasikmalaya")
        || contains_word(&norm, "tasikmalaya")
        || contains_word(&norm, "tasik")
    {
        return Some(("3278", "Kota Tasikmalaya"));
    }
    if !has_other_banjar
        && (norm.contains("kota banjar")
            || norm.contains("banjar patroman")
            || (contains_word(&norm, "banjar")
                && (norm.contains("jawa barat") || norm.contains("west java") || norm == "banjar")))
    {
        return Some(("3279", "Kota Banjar"));
    }

    if norm.contains("cianjur") || norm.contains("sukaluyu") {
        return Some(("3203", "Kabupaten Cianjur"));
    }
    if norm.contains("garut") || contains_word(&norm, "leles") {
        return Some(("3205", "Kabupaten Garut"));
    }
    if norm.contains("ciamis") {
        return Some(("3207", "Kabupaten Ciamis"));
    }
    if norm.contains("kuningan") || norm.contains("sangkanurip") {
        return Some(("3208", "Kabupaten Kuningan"));
    }
    if norm.contains("majalengka") || norm.contains("kertajati") || norm.contains("ligung") {
        return Some(("3210", "Kabupaten Majalengka"));
    }
    if norm.contains("subang") || norm.contains("cibogo") || norm.contains("patimban") {
        return Some(("3213", "Kabupaten Subang"));
    }
    if norm.contains("purwakarta") || norm.contains("bukit indah") {
        return Some(("3214", "Kabupaten Purwakarta"));
    }
    if norm.contains("pangandaran") {
        return Some(("3218", "Kabupaten Pangandaran"));
    }

    // 4. Generic West Java / Jawa Barat mention defaults to provincial capital Kota Bandung.
    if norm.contains("jawa barat") || norm.contains("west java") || norm.contains("jabar") {
        return Some(("3273", "Kota Bandung"));
    }

    // 5. Explicit remote / Indonesia / hybrid fallback when source supports remote Indonesia.
    if is_remote_indonesia_location(&norm) {
        return Some(("3273", "Kota Bandung"));
    }

    None
}

fn contains_word(haystack: &str, word: &str) -> bool {
    haystack
        .split(|c: char| !c.is_alphanumeric())
        .any(|token| token == word)
}

fn is_remote_indonesia_location(norm: &str) -> bool {
    let remote_flag = norm.contains("remote")
        || norm.contains("worldwide")
        || norm.contains("anywhere")
        || norm.contains("wfa")
        || norm.contains("work from home")
        || norm.contains("hybrid");
    let has_other_id_city = norm.contains("jakarta")
        || norm.contains("surabaya")
        || norm.contains("semarang")
        || norm.contains("yogyakarta")
        || norm.contains("medan")
        || norm.contains("bali")
        || norm.contains("denpasar")
        || norm.contains("makassar");

    if remote_flag && !has_other_id_city {
        return true;
    }

    if (norm == "indonesia" || norm.contains("indonesia")) && !has_other_id_city && remote_flag {
        return true;
    }

    // Pure country-level "Indonesia" without a non-Jabar city can represent nationwide/hybrid placement.
    norm.trim() == "indonesia"
}

fn infer_work_mode(location: &str, is_remote_hint: bool, title: &str) -> String {
    let combined = format!("{} {}", location, title).to_lowercase();
    if is_remote_hint
        || combined.contains("remote")
        || combined.contains("telecommute")
        || combined.contains("worldwide")
        || combined.contains("anywhere")
        || combined.contains("wfh")
        || combined.contains("wfa")
    {
        if combined.contains("hybrid") {
            "Hybrid".to_string()
        } else {
            "Remote".to_string()
        }
    } else if combined.contains("hybrid") || combined.contains("hibrida") {
        "Hybrid".to_string()
    } else {
        "Onsite".to_string()
    }
}

fn normalize_employment_type(raw: &str) -> String {
    let norm = raw.trim().to_lowercase();
    if norm.contains("intern") || norm.contains("magang") {
        "Magang".to_string()
    } else if norm.contains("part") || norm.contains("paruh waktu") {
        "Part-time".to_string()
    } else if norm.contains("contract") || norm.contains("kontrak") || norm.contains("temporary") {
        "Kontrak".to_string()
    } else {
        "Full-time".to_string()
    }
}

pub fn slugify_id(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_dash = false;
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "company".to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}

pub fn deterministic_job_id(source: &str, company_id: &str, key: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(source.as_bytes());
    hasher.update(b"|");
    hasher.update(company_id.as_bytes());
    hasher.update(b"|");
    hasher.update(key.as_bytes());
    let digest = hex::encode(hasher.finalize());
    let prefix = slugify_id(company_id);
    let short_prefix: String = prefix.chars().take(20).collect();
    format!("{}-{}-{}", source, short_prefix, &digest[..12])
}

fn parse_timestamp_to_rfc3339(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return Some(dt.with_timezone(&Utc).to_rfc3339());
    }
    if let Ok(dt) = DateTime::parse_from_rfc2822(trimmed) {
        return Some(dt.with_timezone(&Utc).to_rfc3339());
    }
    if let Ok(d) = NaiveDate::parse_from_str(trimmed.get(..10).unwrap_or(trimmed), "%Y-%m-%d") {
        if let Some(ndt) = d.and_hms_opt(12, 0, 0) {
            return Some(DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc).to_rfc3339());
        }
    }
    None
}

fn is_aggregator_host(host: &str) -> bool {
    let exact_or_sub = [
        "remotive.com",
        "arbeitnow.com",
        "jobicy.com",
        "jooble.org",
        "rapidapi.com",
        "linkedin.com",
        "glints.com",
        "kalibrr.com",
        "boards.greenhouse.io",
        "job-boards.greenhouse.io",
        "jobs.lever.co",
        "myworkdayjobs.com",
    ];
    if exact_or_sub
        .iter()
        .any(|dom| host == *dom || host.ends_with(&format!(".{}", dom)))
    {
        return true;
    }

    host.contains("adzuna.")
        || host.contains("jsearch")
        || host.contains("jobstreet.")
        || host.contains("indeed.")
}

/// Infers `https://{host}` from a job application URL when the host belongs to a direct
/// employer domain rather than a known job aggregator or hosted ATS board.
pub fn infer_website_from_apply_url(apply_url: &str) -> String {
    let trimmed = apply_url.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let Ok(parsed) = Url::parse(trimmed) else {
        return String::new();
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return String::new();
    }
    let Some(host_raw) = parsed.host_str() else {
        return String::new();
    };
    let host = host_raw.trim().to_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host == "127.0.0.1"
        || host == "0.0.0.0"
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.ends_with(".localhost")
        || host.ends_with(".test")
        || host.trim_start_matches('[').trim_end_matches(']').parse::<std::net::IpAddr>().is_ok()
    {
        return String::new();
    }
    if is_aggregator_host(&host) {
        return String::new();
    }
    format!("https://{}", host)
}

fn build_discovered_company(
    name: &str,
    city: &str,
    region_id: &str,
    sector: &str,
    website_url: &str,
    career_url: &str,
    logo_url: &str,
    ats_platform: &str,
) -> CompanyRecord {
    let id = slugify_id(name);
    let resolved_website = if !website_url.trim().is_empty() {
        website_url.trim().to_string()
    } else {
        infer_website_from_apply_url(career_url)
    };
    let clean_logo = logo_url.trim();
    let resolved_logo = if !clean_logo.is_empty()
        && !clean_logo.to_lowercase().contains("google.com/s2/favicons")
    {
        clean_logo.to_string()
    } else {
        String::new()
    };

    CompanyRecord {
        id,
        name: name.trim().to_string(),
        city: city.to_string(),
        region_id: region_id.to_string(),
        sector: if sector.trim().is_empty() {
            "Teknologi & Layanan Digital".to_string()
        } else {
            sector.trim().to_string()
        },
        description: format!("Perusahaan {} dengan peluang kerja untuk talenta Jawa Barat.", name.trim()),
        website_url: resolved_website,
        career_url: career_url.trim().to_string(),
        logo_url: resolved_logo,
        socials: CompanySocials::default(),
        ats_platforms: if ats_platform.trim().is_empty() {
            Vec::new()
        } else {
            vec![ats_platform.trim().to_string()]
        },
        updated_at: Utc::now().to_rfc3339(),
        address: String::new(),
        email: String::new(),
        phone: String::new(),
        company_size: String::new(),
        industry: String::new(),
    }
}

fn load_ats_targets(companies: &[CompanyRecord], root: &Path) -> Vec<AtsTarget> {
    let mut by_company: HashMap<String, AtsTarget> = HashMap::new();

    let seed_path = root.join("data/portal/real_companies_jabar.json");
    if let Ok(raw) = std::fs::read_to_string(&seed_path) {
        if let Ok(parsed) = serde_json::from_str::<SeedFile>(&raw) {
            for c in parsed.companies {
                if let Some(ats) = c.ats {
                    let provider = ats.provider.trim().to_lowercase();
                    let target = ats.target.trim().to_string();
                    if !provider.is_empty() && !target.is_empty() {
                        by_company.insert(
                            c.id.clone(),
                            AtsTarget {
                                company_id: c.id,
                                company_name: c.name,
                                city: c.city,
                                region_id: c.region_id,
                                provider,
                                target,
                            },
                        );
                    }
                } else if !c.career_url.trim().is_empty() {
                    if let Some((provider, target)) = infer_ats_from_url(&c.career_url) {
                        by_company.insert(
                            c.id.clone(),
                            AtsTarget {
                                company_id: c.id,
                                company_name: c.name,
                                city: c.city,
                                region_id: c.region_id,
                                provider,
                                target,
                            },
                        );
                    }
                }
            }
        }
    }

    for c in companies {
        if by_company.contains_key(&c.id) {
            continue;
        }
        if let Some((provider, target)) = infer_ats_from_company(c) {
            by_company.insert(
                c.id.clone(),
                AtsTarget {
                    company_id: c.id.clone(),
                    company_name: c.name.clone(),
                    city: c.city.clone(),
                    region_id: c.region_id.clone(),
                    provider,
                    target,
                },
            );
        }
    }

    let mut list: Vec<AtsTarget> = by_company.into_values().collect();
    list.sort_by(|a, b| a.company_id.cmp(&b.company_id));
    list
}

fn infer_ats_from_company(c: &CompanyRecord) -> Option<(String, String)> {
    if let Some((provider, target)) = infer_ats_from_url(&c.career_url) {
        return Some((provider, target));
    }
    if let Some(first) = c.ats_platforms.first() {
        let p = first.trim().to_lowercase();
        if p == "jsonld" && !c.career_url.trim().is_empty() {
            return Some(("jsonld".to_string(), c.career_url.clone()));
        }
        if matches!(
            p.as_str(),
            "greenhouse" | "lever" | "smartrecruiters" | "ashby" | "workable"
        ) {
            return Some((p, c.id.clone()));
        }
    }
    if !c.career_url.trim().is_empty() {
        return Some(("jsonld".to_string(), c.career_url.clone()));
    }
    None
}

fn infer_ats_from_url(raw_url: &str) -> Option<(String, String)> {
    let parsed = Url::parse(raw_url.trim()).ok()?;
    let host = parsed.host_str()?.to_lowercase();
    let segs: Vec<&str> = parsed
        .path_segments()
        .map(|s| s.filter(|p| !p.is_empty()).collect())
        .unwrap_or_default();

    if host.contains("greenhouse.io") {
        if let Some(slug) = segs.first() {
            return Some(("greenhouse".to_string(), (*slug).to_string()));
        }
    } else if host.contains("lever.co") {
        if let Some(slug) = segs.first() {
            return Some(("lever".to_string(), (*slug).to_string()));
        }
    } else if host.contains("smartrecruiters.com") {
        if let Some(slug) = segs.first() {
            return Some(("smartrecruiters".to_string(), (*slug).to_string()));
        }
    } else if host.contains("ashbyhq.com") {
        if let Some(slug) = segs.first() {
            return Some(("ashby".to_string(), (*slug).to_string()));
        }
    } else if host.contains("workable.com") {
        if let Some(slug) = segs.first() {
            return Some(("workable".to_string(), (*slug).to_string()));
        }
    }

    None
}

fn looks_like_challenge_or_blocked(status: StatusCode, body: &str) -> bool {
    if matches!(
        status,
        StatusCode::FORBIDDEN | StatusCode::TOO_MANY_REQUESTS | StatusCode::SERVICE_UNAVAILABLE
    ) {
        return true;
    }
    let lower = body.to_lowercase();
    lower.contains("cf-browser-verification")
        || lower.contains("cf-challenge")
        || lower.contains("just a moment...")
        || lower.contains("g-recaptcha")
        || lower.contains("hcaptcha")
        || lower.contains("turnstile")
}

async fn get_json_with_timeout(http: &reqwest::Client, url: &str) -> Result<Value, String> {
    let resp = http
        .get(url)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .send()
        .await
        .map_err(|e| format!("GET {} gagal: {}", url, e))?;

    if !resp.status().is_success() {
        return Err(format!("GET {} HTTP {}", url, resp.status()));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("Parse JSON {} gagal: {}", url, e))
}

async fn fetch_greenhouse(
    http: &reqwest::Client,
    target: &AtsTarget,
) -> Result<Vec<JobRecord>, String> {
    let url = format!(
        "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
        target.target
    );
    let data = get_json_with_timeout(http, &url).await?;
    let Some(jobs_arr) = data.get("jobs").and_then(|v| v.as_array()) else {
        return Ok(Vec::new());
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for item in jobs_arr {
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }
        let loc_raw = item
            .get("location")
            .and_then(|v| v.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let (region_id, city) = if loc_raw.trim().is_empty() {
            (target.region_id.clone(), target.city.clone())
        } else if let Some((rid, cname)) = map_west_java_region(loc_raw) {
            (rid.to_string(), cname.to_string())
        } else {
            continue;
        };

        let apply_url = item
            .get("absolute_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let ext_id = item
            .get("id")
            .map(|v| v.to_string())
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));
        let updated_at = item
            .get("updated_at")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let description = item
            .get("content")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        out.push(JobRecord {
            id: deterministic_job_id("greenhouse", &target.company_id, &ext_id),
            title: title.clone(),
            company_id: target.company_id.clone(),
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(loc_raw, false, &title),
            employment_type: "Full-time".to_string(),
            salary_min: None,
            salary_max: None,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "greenhouse".to_string(),
            posted_at: updated_at.clone(),
            updated_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok(out)
}

async fn fetch_lever(http: &reqwest::Client, target: &AtsTarget) -> Result<Vec<JobRecord>, String> {
    let url = format!("https://api.lever.co/v0/postings/{}", target.target);
    let data = get_json_with_timeout(http, &url).await?;
    let Some(jobs_arr) = data.as_array() else {
        return Ok(Vec::new());
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for item in jobs_arr {
        let title = item
            .get("text")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }
        let loc_raw = item
            .get("categories")
            .and_then(|c| c.get("location"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let workplace_type = item
            .get("workplaceType")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let loc_combined = format!("{} {}", loc_raw, workplace_type);
        let (region_id, city) = if loc_raw.trim().is_empty() {
            (target.region_id.clone(), target.city.clone())
        } else if let Some((rid, cname)) = map_west_java_region(&loc_combined) {
            (rid.to_string(), cname.to_string())
        } else {
            continue;
        };

        let apply_url = item
            .get("applyUrl")
            .or_else(|| item.get("hostedUrl"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let ext_id = item
            .get("id")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));

        let posted_at = item
            .get("createdAt")
            .and_then(|v| v.as_i64())
            .and_then(|ms| DateTime::from_timestamp_millis(ms))
            .map(|dt| dt.to_rfc3339())
            .unwrap_or_else(|| now_iso.clone());

        let description = item
            .get("descriptionPlain")
            .or_else(|| item.get("description"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let commitment = item
            .get("categories")
            .and_then(|c| c.get("commitment"))
            .and_then(|v| v.as_str())
            .unwrap_or("");

        out.push(JobRecord {
            id: deterministic_job_id("lever", &target.company_id, &ext_id),
            title: title.clone(),
            company_id: target.company_id.clone(),
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(&loc_combined, workplace_type.eq_ignore_ascii_case("remote"), &title),
            employment_type: normalize_employment_type(commitment),
            salary_min: None,
            salary_max: None,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "lever".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok(out)
}

async fn fetch_smartrecruiters(
    http: &reqwest::Client,
    target: &AtsTarget,
) -> Result<Vec<JobRecord>, String> {
    let url = format!(
        "https://api.smartrecruiters.com/v1/companies/{}/postings",
        target.target
    );
    let data = get_json_with_timeout(http, &url).await?;
    let Some(jobs_arr) = data.get("content").and_then(|v| v.as_array()) else {
        return Ok(Vec::new());
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for item in jobs_arr {
        let title = item
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }
        let loc_obj = item.get("location");
        let loc_city = loc_obj.and_then(|l| l.get("city")).and_then(|v| v.as_str()).unwrap_or("");
        let loc_region = loc_obj.and_then(|l| l.get("region")).and_then(|v| v.as_str()).unwrap_or("");
        let loc_country = loc_obj.and_then(|l| l.get("country")).and_then(|v| v.as_str()).unwrap_or("");
        let is_remote = loc_obj.and_then(|l| l.get("remote")).and_then(|v| v.as_bool()).unwrap_or(false);
        let loc_combined = format!("{} {} {}", loc_city, loc_region, loc_country);

        let (region_id, city) = if loc_combined.trim().is_empty() {
            (target.region_id.clone(), target.city.clone())
        } else if let Some((rid, cname)) = map_west_java_region(&loc_combined) {
            (rid.to_string(), cname.to_string())
        } else if is_remote && (loc_country.eq_ignore_ascii_case("id") || loc_country.eq_ignore_ascii_case("indonesia")) {
            ("3273".to_string(), "Kota Bandung".to_string())
        } else {
            continue;
        };

        let ext_id = item
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let company_slug = item
            .get("company")
            .and_then(|c| c.get("identifier"))
            .and_then(|v| v.as_str())
            .unwrap_or(&target.target);
        let apply_url = if !ext_id.is_empty() {
            format!("https://jobs.smartrecruiters.com/{}/{}", company_slug, ext_id)
        } else {
            item.get("ref")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()
        };

        let posted_at = item
            .get("releasedDate")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());

        let emp_label = item
            .get("typeOfEmployment")
            .and_then(|t| t.get("label"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let exp_label = item
            .get("experienceLevel")
            .and_then(|e| e.get("label"))
            .and_then(|v| v.as_str())
            .unwrap_or("1-3 tahun");

        out.push(JobRecord {
            id: deterministic_job_id(
                "smartrecruiters",
                &target.company_id,
                if ext_id.is_empty() { &title } else { &ext_id },
            ),
            title: title.clone(),
            company_id: target.company_id.clone(),
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: if exp_label.trim().is_empty() {
                "1-3 tahun".to_string()
            } else {
                exp_label.trim().to_string()
            },
            work_mode: infer_work_mode(&loc_combined, is_remote, &title),
            employment_type: normalize_employment_type(emp_label),
            salary_min: None,
            salary_max: None,
            description: format!("Lowongan {} di {}.", title, target.company_name),
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "smartrecruiters".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok(out)
}

async fn fetch_ashby(http: &reqwest::Client, target: &AtsTarget) -> Result<Vec<JobRecord>, String> {
    let url = format!("https://api.ashbyhq.com/posting-api/job-board/{}", target.target);
    let data = get_json_with_timeout(http, &url).await?;
    let Some(jobs_arr) = data.get("jobs").and_then(|v| v.as_array()) else {
        return Ok(Vec::new());
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for item in jobs_arr {
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }
        let loc_raw = item
            .get("location")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let is_remote = item
            .get("isRemote")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let (region_id, city) = if loc_raw.trim().is_empty() {
            (target.region_id.clone(), target.city.clone())
        } else if let Some((rid, cname)) = map_west_java_region(loc_raw) {
            (rid.to_string(), cname.to_string())
        } else {
            continue;
        };

        let apply_url = item
            .get("applyUrl")
            .or_else(|| item.get("jobUrl"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let ext_id = item
            .get("id")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));
        let posted_at = item
            .get("publishedAt")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let description = item
            .get("descriptionPlain")
            .or_else(|| item.get("descriptionHtml"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let emp_type = item
            .get("employmentType")
            .and_then(|v| v.as_str())
            .unwrap_or("");

        out.push(JobRecord {
            id: deterministic_job_id("ashby", &target.company_id, &ext_id),
            title: title.clone(),
            company_id: target.company_id.clone(),
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(loc_raw, is_remote, &title),
            employment_type: normalize_employment_type(emp_type),
            salary_min: None,
            salary_max: None,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "ashby".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok(out)
}

async fn fetch_workable(
    http: &reqwest::Client,
    target: &AtsTarget,
) -> Result<Vec<JobRecord>, String> {
    let url = format!(
        "https://apply.workable.com/api/v1/widget/accounts/{}",
        target.target
    );
    let data = get_json_with_timeout(http, &url).await?;
    let Some(jobs_arr) = data.get("jobs").and_then(|v| v.as_array()) else {
        return Ok(Vec::new());
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for item in jobs_arr {
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }
        let loc_city = item.get("city").and_then(|v| v.as_str()).unwrap_or("");
        let loc_country = item.get("country").and_then(|v| v.as_str()).unwrap_or("");
        let telecommuting = item
            .get("telecommuting")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let loc_combined = format!("{} {}", loc_city, loc_country);

        let (region_id, city) = if loc_combined.trim().is_empty() {
            (target.region_id.clone(), target.city.clone())
        } else if let Some((rid, cname)) = map_west_java_region(&loc_combined) {
            (rid.to_string(), cname.to_string())
        } else {
            continue;
        };

        let apply_url = item
            .get("application_url")
            .or_else(|| item.get("url"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let ext_id = item
            .get("shortcode")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));
        let posted_at = item
            .get("published_on")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let emp_type = item
            .get("employment_type")
            .and_then(|v| v.as_str())
            .unwrap_or("");

        out.push(JobRecord {
            id: deterministic_job_id("workable", &target.company_id, &ext_id),
            title: title.clone(),
            company_id: target.company_id.clone(),
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(&loc_combined, telecommuting, &title),
            employment_type: normalize_employment_type(emp_type),
            salary_min: None,
            salary_max: None,
            description: format!("Lowongan {} di {}.", title, target.company_name),
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "workable".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok(out)
}

fn remote_region_matches_id_or_worldwide(loc: &str) -> bool {
    let norm = loc.trim().to_lowercase();
    if norm.is_empty() {
        return false;
    }
    norm.contains("indonesia")
        || norm.contains("worldwide")
        || norm.contains("anywhere")
        || norm.contains("global")
        || norm.contains("apac")
        || norm.contains("southeast asia")
        || norm.contains("asia")
        || map_west_java_region(&norm).is_some()
}

async fn fetch_remotive(http: &reqwest::Client) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let url = "https://remotive.com/api/remote-jobs?category=software-dev";
    let data = get_json_with_timeout(http, url).await?;
    let Some(jobs_arr) = data.get("jobs").and_then(|v| v.as_array()) else {
        return Ok((Vec::new(), Vec::new()));
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut companies = Vec::new();
    let mut jobs = Vec::new();
    for item in jobs_arr.iter().take(40) {
        let req_loc = item
            .get("candidate_required_location")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if !remote_region_matches_id_or_worldwide(req_loc) {
            continue;
        }
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company_name = item
            .get("company_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() || company_name.is_empty() {
            continue;
        }

        let (region_id, city) = map_west_java_region(req_loc)
            .map(|(r, c)| (r.to_string(), c.to_string()))
            .unwrap_or_else(|| ("3273".to_string(), "Kota Bandung".to_string()));
        let logo = item
            .get("company_logo")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let apply_url = item
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company = build_discovered_company(
            &company_name,
            &city,
            &region_id,
            "Teknologi & Remote Global",
            "",
            &apply_url,
            logo,
            "remotive",
        );
        let company_id = company.id.clone();
        companies.push(company);

        let ext_id = item
            .get("id")
            .map(|v| v.to_string())
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));
        let posted_at = item
            .get("publication_date")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let job_type = item
            .get("job_type")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let description = item
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        jobs.push(JobRecord {
            id: deterministic_job_id("remotive", &company_id, &ext_id),
            title,
            company_id,
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: "Remote".to_string(),
            employment_type: normalize_employment_type(job_type),
            salary_min: None,
            salary_max: None,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "remotive".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok((companies, jobs))
}

async fn fetch_arbeitnow(
    http: &reqwest::Client,
) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let url = "https://www.arbeitnow.com/api/job-board-api";
    let data = get_json_with_timeout(http, url).await?;
    let Some(jobs_arr) = data.get("data").and_then(|v| v.as_array()) else {
        return Ok((Vec::new(), Vec::new()));
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut companies = Vec::new();
    let mut jobs = Vec::new();
    for item in jobs_arr.iter().take(60) {
        let loc_raw = item
            .get("location")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let is_remote = item
            .get("remote")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let desc = item
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("");

        // Arbeitnow is mostly EU; only keep West Java locations or explicit remote Indonesia/Worldwide.
        let loc_lower = loc_raw.to_lowercase();
        let desc_lower = desc.to_lowercase();
        let explicit_worldwide = is_remote
            && (loc_lower.contains("worldwide")
                || loc_lower.contains("anywhere")
                || loc_lower.contains("indonesia")
                || desc_lower.contains("indonesia")
                || desc_lower.contains("work from anywhere"));
        let mapped = map_west_java_region(loc_raw);
        if mapped.is_none() && !explicit_worldwide {
            continue;
        }
        let (region_id, city) = mapped
            .map(|(r, c)| (r.to_string(), c.to_string()))
            .unwrap_or_else(|| ("3273".to_string(), "Kota Bandung".to_string()));

        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company_name = item
            .get("company_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() || company_name.is_empty() {
            continue;
        }

        let apply_url = item
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company = build_discovered_company(
            &company_name,
            &city,
            &region_id,
            "Teknologi & Remote Global",
            "",
            &apply_url,
            "",
            "arbeitnow",
        );
        let company_id = company.id.clone();
        companies.push(company);

        let ext_id = item
            .get("slug")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));
        let posted_at = item
            .get("created_at")
            .and_then(|v| v.as_i64())
            .and_then(|sec| DateTime::from_timestamp(sec, 0))
            .map(|dt| dt.to_rfc3339())
            .unwrap_or_else(|| now_iso.clone());
        let tags: Vec<String> = item
            .get("tags")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| t.as_str().map(str::trim))
                    .filter(|s| !s.is_empty())
                    .take(8)
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default();
        let job_types = item
            .get("job_types")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|v| v.as_str())
            .unwrap_or("");

        jobs.push(JobRecord {
            id: deterministic_job_id("arbeitnow", &company_id, &ext_id),
            title: title.clone(),
            company_id,
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(loc_raw, is_remote, &title),
            employment_type: normalize_employment_type(job_types),
            salary_min: None,
            salary_max: None,
            description: desc.to_string(),
            task: String::new(),
            skills_required: tags,
            majors_preferred: Vec::new(),
            apply_url,
            source: "arbeitnow".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok((companies, jobs))
}

async fn fetch_jobicy(http: &reqwest::Client) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let url = "https://jobicy.com/api/v2/remote-jobs?count=20";
    let data = get_json_with_timeout(http, url).await?;
    let Some(jobs_arr) = data.get("jobs").and_then(|v| v.as_array()) else {
        return Ok((Vec::new(), Vec::new()));
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut companies = Vec::new();
    let mut jobs = Vec::new();
    for item in jobs_arr {
        let geo = item
            .get("jobGeo")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if !remote_region_matches_id_or_worldwide(geo) {
            continue;
        }
        let title = item
            .get("jobTitle")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company_name = item
            .get("companyName")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() || company_name.is_empty() {
            continue;
        }

        let (region_id, city) = map_west_java_region(geo)
            .map(|(r, c)| (r.to_string(), c.to_string()))
            .unwrap_or_else(|| ("3273".to_string(), "Kota Bandung".to_string()));
        let logo = item
            .get("companyLogo")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let apply_url = item
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company = build_discovered_company(
            &company_name,
            &city,
            &region_id,
            "Teknologi & Remote Global",
            "",
            &apply_url,
            logo,
            "jobicy",
        );
        let company_id = company.id.clone();
        companies.push(company);

        let ext_id = item
            .get("id")
            .map(|v| v.to_string())
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));
        let posted_at = item
            .get("pubDate")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let job_type = item
            .get("jobType")
            .and_then(|v| {
                v.as_array()
                    .and_then(|a| a.first())
                    .and_then(|s| s.as_str())
                    .or_else(|| v.as_str())
            })
            .unwrap_or("");
        let description = item
            .get("jobDescription")
            .or_else(|| item.get("jobExcerpt"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        jobs.push(JobRecord {
            id: deterministic_job_id("jobicy", &company_id, &ext_id),
            title,
            company_id,
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: "Remote".to_string(),
            employment_type: normalize_employment_type(job_type),
            salary_min: None,
            salary_max: None,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "jobicy".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }
    Ok((companies, jobs))
}

#[derive(Debug, Clone, Default)]
struct RobotsRules {
    disallow: Vec<String>,
    allow: Vec<String>,
}

impl RobotsRules {
    fn parse(body: &str) -> Self {
        let mut active_agent_score: i32 = -1;
        let mut star_rules = RobotsRules::default();
        let mut bot_rules = RobotsRules::default();
        let mut in_group_rules = false;

        for raw_line in body.lines() {
            let line = raw_line.split('#').next().unwrap_or("").trim();
            if line.is_empty() {
                continue;
            }
            let Some((key, val)) = line.split_once(':') else {
                continue;
            };
            let k = key.trim().to_lowercase();
            let v = val.trim();

            if k == "user-agent" {
                if in_group_rules {
                    active_agent_score = -1;
                    in_group_rules = false;
                }
                let ua = v.to_lowercase();
                if ua == "talentgagebot" || ua == "talentgage" {
                    active_agent_score = 2;
                } else if ua == "*" && active_agent_score < 1 {
                    active_agent_score = 1;
                }
            } else if k == "disallow" && !v.is_empty() {
                in_group_rules = true;
                if active_agent_score == 2 {
                    bot_rules.disallow.push(v.to_string());
                } else if active_agent_score == 1 {
                    star_rules.disallow.push(v.to_string());
                }
            } else if k == "allow" && !v.is_empty() {
                in_group_rules = true;
                if active_agent_score == 2 {
                    bot_rules.allow.push(v.to_string());
                } else if active_agent_score == 1 {
                    star_rules.allow.push(v.to_string());
                }
            }
        }

        if !bot_rules.disallow.is_empty() || !bot_rules.allow.is_empty() {
            bot_rules
        } else {
            star_rules
        }
    }

    fn is_allowed(&self, path: &str) -> bool {
        let mut best_disallow_len = 0usize;
        for rule in &self.disallow {
            if path.starts_with(rule) && rule.len() > best_disallow_len {
                best_disallow_len = rule.len();
            }
        }
        if best_disallow_len == 0 {
            return true;
        }
        let mut best_allow_len = 0usize;
        for rule in &self.allow {
            if path.starts_with(rule) && rule.len() > best_allow_len {
                best_allow_len = rule.len();
            }
        }
        best_allow_len >= best_disallow_len
    }
}

async fn check_robots_allowed(
    http: &reqwest::Client,
    url: &Url,
    cache: &Mutex<HashMap<String, RobotsRules>>,
) -> bool {
    let Some(host) = url.host_str() else {
        return false;
    };
    let origin = format!("{}://{}", url.scheme(), host);

    {
        let guard = cache.lock().await;
        if let Some(rules) = guard.get(&origin) {
            return rules.is_allowed(url.path());
        }
    }

    let robots_url = format!("{}/robots.txt", origin);
    let rules = match http
        .get(&robots_url)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            let text = resp.text().await.unwrap_or_default();
            RobotsRules::parse(&text)
        }
        Ok(resp)
            if resp.status() == StatusCode::NOT_FOUND
                || resp.status() == StatusCode::GONE
                || resp.status().is_redirection() =>
        {
            RobotsRules::default()
        }
        Ok(resp) if looks_like_challenge_or_blocked(resp.status(), "") => return false,
        Ok(_) => RobotsRules::default(),
        Err(_) => return false,
    };

    tokio::time::sleep(Duration::from_millis(CRAWL_DELAY_MS)).await;

    let allowed = rules.is_allowed(url.path());
    let mut guard = cache.lock().await;
    guard.insert(origin, rules);
    allowed
}

async fn firecrawl_scrape_html(
    http: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    target_url: &str,
) -> Option<String> {
    let endpoint = format!("{}/v1/scrape", base_url.trim_end_matches('/'));
    let mut req = http
        .post(&endpoint)
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .json(&serde_json::json!({
            "url": target_url,
            "formats": ["html"]
        }));
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req.send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: Value = resp.json().await.ok()?;
    val.get("data")
        .and_then(|d| d.get("html"))
        .and_then(|h| h.as_str())
        .or_else(|| val.get("html").and_then(|h| h.as_str()))
        .map(str::to_string)
}

/// Extracts all JSON-LD `JobPosting` objects from an HTML document string.
pub fn extract_jsonld_job_postings(html: &str, target: &AtsTarget) -> Vec<JobRecord> {
    let doc = Html::parse_document(html);
    let Ok(selector) = Selector::parse("script[type='application/ld+json']") else {
        return Vec::new();
    };

    let mut collected_nodes = Vec::new();
    for el in doc.select(&selector) {
        let raw_json = el.text().collect::<String>();
        let trimmed = raw_json.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(parsed) = serde_json::from_str::<Value>(trimmed) {
            collect_jobposting_nodes(&parsed, &mut collected_nodes);
        }
    }

    let now_iso = Utc::now().to_rfc3339();
    let mut jobs = Vec::new();
    for node in collected_nodes {
        let title = node
            .get("title")
            .or_else(|| node.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }

        let job_loc_str = extract_jsonld_location_string(&node);
        let loc_type = node
            .get("jobLocationType")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let is_remote = loc_type.to_uppercase().contains("TELECOMMUTE")
            || job_loc_str.to_lowercase().contains("remote");

        let (region_id, city) = if job_loc_str.trim().is_empty() {
            (target.region_id.clone(), target.city.clone())
        } else if let Some((rid, cname)) = map_west_java_region(&job_loc_str) {
            (rid.to_string(), cname.to_string())
        } else if is_remote {
            ("3273".to_string(), "Kota Bandung".to_string())
        } else {
            continue;
        };

        let apply_url = node
            .get("url")
            .and_then(|v| v.as_str())
            .or_else(|| {
                node.get("hiringOrganization")
                    .and_then(|h| h.get("sameAs").or_else(|| h.get("url")))
                    .and_then(|v| v.as_str())
            })
            .unwrap_or(&target.target)
            .trim()
            .to_string();

        let posted_at = node
            .get("datePosted")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let expires_at = node
            .get("validThrough")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339);

        let (salary_min, salary_max) = parse_jsonld_salary(node.get("baseSalary"));
        let description = node
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let emp_type = node
            .get("employmentType")
            .and_then(|v| {
                v.as_array()
                    .and_then(|a| a.first())
                    .and_then(|s| s.as_str())
                    .or_else(|| v.as_str())
            })
            .unwrap_or("");

        let ext_key = format!("{}|{}|{}", title, region_id, apply_url);
        jobs.push(JobRecord {
            id: deterministic_job_id("jsonld", &target.company_id, &ext_key),
            title: title.clone(),
            company_id: target.company_id.clone(),
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(&job_loc_str, is_remote, &title),
            employment_type: normalize_employment_type(emp_type),
            salary_min,
            salary_max,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "jsonld".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at,
            quota: 2,
            applicant_count: 0,
        });
    }

    jobs
}

fn is_jobposting_type(val: &Value) -> bool {
    match val {
        Value::String(s) => s.eq_ignore_ascii_case("JobPosting"),
        Value::Array(arr) => arr.iter().any(is_jobposting_type),
        _ => false,
    }
}

fn collect_jobposting_nodes(val: &Value, out: &mut Vec<Value>) {
    match val {
        Value::Array(arr) => {
            for item in arr {
                collect_jobposting_nodes(item, out);
            }
        }
        Value::Object(map) => {
            if let Some(ty) = map.get("@type") {
                if is_jobposting_type(ty) {
                    out.push(val.clone());
                }
            }
            if let Some(graph) = map.get("@graph") {
                collect_jobposting_nodes(graph, out);
            }
        }
        _ => {}
    }
}

fn extract_jsonld_location_string(node: &Value) -> String {
    let Some(loc) = node.get("jobLocation") else {
        return String::new();
    };
    let mut parts = Vec::new();
    collect_address_parts(loc, &mut parts);
    parts.join(" ")
}

fn collect_address_parts(val: &Value, parts: &mut Vec<String>) {
    match val {
        Value::String(s) => {
            if !s.trim().is_empty() {
                parts.push(s.trim().to_string());
            }
        }
        Value::Array(arr) => {
            for item in arr {
                collect_address_parts(item, parts);
            }
        }
        Value::Object(map) => {
            for key in [
                "addressLocality",
                "addressRegion",
                "streetAddress",
                "name",
                "address",
            ] {
                if let Some(v) = map.get(key) {
                    collect_address_parts(v, parts);
                }
            }
        }
        _ => {}
    }
}

fn parse_jsonld_salary(base: Option<&Value>) -> (Option<u64>, Option<u64>) {
    let Some(obj) = base else {
        return (None, None);
    };
    let currency = obj
        .get("currency")
        .and_then(|v| v.as_str())
        .unwrap_or("IDR")
        .to_uppercase();
    if !currency.is_empty() && currency != "IDR" && currency != "RP" {
        return (None, None);
    }

    let val_node = obj.get("value").unwrap_or(obj);
    let unit_text = val_node
        .get("unitText")
        .and_then(|v| v.as_str())
        .unwrap_or("MONTH")
        .to_uppercase();

    let min_raw = val_node.get("minValue").and_then(json_to_u64);
    let max_raw = val_node.get("maxValue").and_then(json_to_u64);
    let single_raw = val_node.get("value").and_then(json_to_u64);

    let scale = |n: u64| -> u64 {
        if unit_text.contains("YEAR") {
            n / 12
        } else if unit_text.contains("HOUR") {
            n * 160
        } else {
            n
        }
    };

    match (min_raw, max_raw, single_raw) {
        (Some(a), Some(b), _) => (Some(scale(a)), Some(scale(b.max(a)))),
        (Some(a), None, _) => (Some(scale(a)), Some(scale(a))),
        (None, Some(b), _) => (Some(scale(b)), Some(scale(b))),
        (None, None, Some(s)) => (Some(scale(s)), Some(scale(s))),
        _ => (None, None),
    }
}

fn json_to_u64(v: &Value) -> Option<u64> {
    if let Some(n) = v.as_u64() {
        Some(n)
    } else if let Some(f) = v.as_f64() {
        if f >= 0.0 {
            Some(f.round() as u64)
        } else {
            None
        }
    } else if let Some(s) = v.as_str() {
        let digits: String = s.chars().filter(|c| c.is_ascii_digit()).collect();
        digits.parse::<u64>().ok()
    } else {
        None
    }
}

async fn crawl_jsonld_target(
    http: &reqwest::Client,
    target: &AtsTarget,
    robots_cache: Arc<Mutex<HashMap<String, RobotsRules>>>,
    firecrawl_base: Option<String>,
    firecrawl_key: Option<String>,
) -> Vec<JobRecord> {
    let Ok(parsed_url) = Url::parse(&target.target) else {
        return Vec::new();
    };
    if !matches!(parsed_url.scheme(), "http" | "https") {
        return Vec::new();
    }

    if !check_robots_allowed(http, &parsed_url, &robots_cache).await {
        return Vec::new();
    }

    let mut html_opt: Option<String> = None;
    if let Ok(resp) = http
        .get(parsed_url.as_str())
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .send()
        .await
    {
        let status = resp.status();
        if status.is_success() {
            if let Ok(body) = resp.text().await {
                if !looks_like_challenge_or_blocked(status, &body) && !body.trim().is_empty() {
                    html_opt = Some(body);
                }
            }
        } else if looks_like_challenge_or_blocked(status, "") {
            return Vec::new();
        }
    }

    let mut jobs = html_opt
        .as_deref()
        .map(|h| extract_jsonld_job_postings(h, target))
        .unwrap_or_default();

    // Optional Firecrawl fallback only when configured and standard HTTP yielded no HTML/JSON-LD.
    if jobs.is_empty() {
        let no_jsonld = html_opt
            .as_deref()
            .map(|h| !h.contains("application/ld+json"))
            .unwrap_or(true);
        if no_jsonld {
            if let Some(fc_base) = firecrawl_base.as_deref().filter(|s| !s.trim().is_empty()) {
                if let Some(fc_html) = firecrawl_scrape_html(
                    http,
                    fc_base,
                    firecrawl_key.as_deref().unwrap_or(""),
                    parsed_url.as_str(),
                )
                .await
                {
                    if !looks_like_challenge_or_blocked(StatusCode::OK, &fc_html) {
                        jobs = extract_jsonld_job_postings(&fc_html, target);
                    }
                }
            }
        }
    }

    jobs
}

async fn fetch_jsearch_city(
    http: reqwest::Client,
    api_key: String,
    city_q: &'static str,
) -> (Vec<CompanyRecord>, Vec<JobRecord>) {
    let mut companies = Vec::new();
    let mut jobs = Vec::new();
    let now_iso = Utc::now().to_rfc3339();
    let query = format!("lowongan kerja {} Jawa Barat", city_q);

    let resp = http
        .get("https://jsearch.p.rapidapi.com/search")
        .header("X-RapidAPI-Key", api_key)
        .header("X-RapidAPI-Host", "jsearch.p.rapidapi.com")
        .query(&[
            ("query", query.as_str()),
            ("page", "1"),
            ("num_pages", "1"),
            ("country", "id"),
        ])
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .send()
        .await;

    let Ok(r) = resp else {
        return (companies, jobs);
    };
    if !r.status().is_success() {
        return (companies, jobs);
    }
    let Ok(val) = r.json::<Value>().await else {
        return (companies, jobs);
    };
    let Some(arr) = val.get("data").and_then(|v| v.as_array()) else {
        return (companies, jobs);
    };

    for item in arr {
        let title = item
            .get("job_title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let employer = item
            .get("employer_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() || employer.is_empty() {
            continue;
        }

        let job_city = item.get("job_city").and_then(|v| v.as_str()).unwrap_or("");
        let job_state = item.get("job_state").and_then(|v| v.as_str()).unwrap_or("");
        let is_remote = item
            .get("job_is_remote")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let loc_combined = format!("{} {}", job_city, job_state);
        let (region_id, city_name) = map_west_java_region(&loc_combined)
            .or_else(|| map_west_java_region(city_q))
            .map(|(r, c)| (r.to_string(), c.to_string()))
            .unwrap_or_else(|| ("3273".to_string(), "Kota Bandung".to_string()));

        let apply_url = item
            .get("job_apply_link")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let employer_website = item
            .get("employer_website")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let employer_logo = item
            .get("employer_logo")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let publisher = item
            .get("job_publisher")
            .and_then(|v| v.as_str())
            .unwrap_or("jsearch")
            .to_lowercase();

        let company = build_discovered_company(
            &employer,
            &city_name,
            &region_id,
            "Lintas Industri Jawa Barat",
            employer_website,
            &apply_url,
            employer_logo,
            "jsearch",
        );
        let company_id = company.id.clone();
        companies.push(company);

        let posted_at = item
            .get("job_posted_at_datetime_utc")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let expires_at = item
            .get("job_offer_expiration_datetime_utc")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339);
        let salary_min = item.get("job_min_salary").and_then(json_to_u64);
        let salary_max = item.get("job_max_salary").and_then(json_to_u64);
        let description = item
            .get("job_description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let emp_type = item
            .get("job_employment_type")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let ext_id = item
            .get("job_id")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));

        let source_name = if publisher.contains("jobstreet") {
            "jobstreet-jsearch"
        } else if publisher.contains("glints") {
            "glints-jsearch"
        } else if publisher.contains("linkedin") {
            "linkedin-jsearch"
        } else if publisher.contains("indeed") {
            "indeed-jsearch"
        } else {
            "jsearch"
        };

        jobs.push(JobRecord {
            id: deterministic_job_id("jsearch", &company_id, &ext_id),
            title: title.clone(),
            company_id,
            city: city_name,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(&loc_combined, is_remote, &title),
            employment_type: normalize_employment_type(emp_type),
            salary_min,
            salary_max,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: source_name.to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at,
            quota: 2,
            applicant_count: 0,
        });
    }

    (companies, jobs)
}

async fn fetch_jsearch(
    http: &reqwest::Client,
    api_key: &str,
) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let cities = ["Bandung", "Bekasi", "Karawang", "Bogor", "Depok"];
    let futs = cities.into_iter().map(|city_q| {
        fetch_jsearch_city(http.clone(), api_key.to_string(), city_q)
    });
    let parts = futures_join_all(futs).await;
    let mut companies = Vec::new();
    let mut jobs = Vec::new();
    for (c, j) in parts {
        companies.extend(c);
        jobs.extend(j);
    }
    Ok((companies, jobs))
}

async fn fetch_jooble(
    http: &reqwest::Client,
    api_key: &str,
) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let url = format!("https://jooble.org/api/{}", api_key.trim());
    let resp = http
        .post(&url)
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .json(&serde_json::json!({
            "keywords": "",
            "location": "Jawa Barat"
        }))
        .send()
        .await
        .map_err(|e| format!("Jooble gagal: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Jooble HTTP {}", resp.status()));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Jooble JSON gagal: {}", e))?;
    let Some(arr) = val.get("jobs").and_then(|v| v.as_array()) else {
        return Ok((Vec::new(), Vec::new()));
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut companies = Vec::new();
    let mut jobs = Vec::new();

    for item in arr {
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company_name = item
            .get("company")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() || company_name.is_empty() {
            continue;
        }
        let loc_raw = item.get("location").and_then(|v| v.as_str()).unwrap_or("");
        let (region_id, city) = map_west_java_region(loc_raw)
            .map(|(r, c)| (r.to_string(), c.to_string()))
            .unwrap_or_else(|| ("3273".to_string(), "Kota Bandung".to_string()));
        let apply_url = item
            .get("link")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        let company = build_discovered_company(
            &company_name,
            &city,
            &region_id,
            "Lintas Industri Jawa Barat",
            "",
            &apply_url,
            "",
            "jooble",
        );
        let company_id = company.id.clone();
        companies.push(company);

        let posted_at = item
            .get("updated")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let description = item
            .get("snippet")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let emp_type = item.get("type").and_then(|v| v.as_str()).unwrap_or("");
        let ext_id = item
            .get("id")
            .map(|v| v.to_string())
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));

        jobs.push(JobRecord {
            id: deterministic_job_id("jooble", &company_id, &ext_id),
            title: title.clone(),
            company_id,
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(loc_raw, false, &title),
            employment_type: normalize_employment_type(emp_type),
            salary_min: None,
            salary_max: None,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "jooble".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }

    Ok((companies, jobs))
}

async fn fetch_adzuna(
    http: &reqwest::Client,
    app_id: &str,
    app_key: &str,
) -> Result<(Vec<CompanyRecord>, Vec<JobRecord>), String> {
    let resp = http
        .get("https://api.adzuna.com/v1/api/jobs/id/search/1")
        .query(&[
            ("app_id", app_id.trim()),
            ("app_key", app_key.trim()),
            ("where", "Jawa Barat"),
            ("results_per_page", "25"),
        ])
        .timeout(Duration::from_secs(HOST_TIMEOUT_SECS))
        .send()
        .await
        .map_err(|e| format!("Adzuna gagal: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Adzuna HTTP {}", resp.status()));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Adzuna JSON gagal: {}", e))?;
    let Some(arr) = val.get("results").and_then(|v| v.as_array()) else {
        return Ok((Vec::new(), Vec::new()));
    };

    let now_iso = Utc::now().to_rfc3339();
    let mut companies = Vec::new();
    let mut jobs = Vec::new();

    for item in arr {
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let company_name = item
            .get("company")
            .and_then(|c| c.get("display_name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() || company_name.is_empty() {
            continue;
        }
        let loc_raw = item
            .get("location")
            .and_then(|l| l.get("display_name"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let (region_id, city) = map_west_java_region(loc_raw)
            .map(|(r, c)| (r.to_string(), c.to_string()))
            .unwrap_or_else(|| ("3273".to_string(), "Kota Bandung".to_string()));
        let apply_url = item
            .get("redirect_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        let company = build_discovered_company(
            &company_name,
            &city,
            &region_id,
            "Lintas Industri Jawa Barat",
            "",
            &apply_url,
            "",
            "adzuna",
        );
        let company_id = company.id.clone();
        companies.push(company);

        let posted_at = item
            .get("created")
            .and_then(|v| v.as_str())
            .and_then(parse_timestamp_to_rfc3339)
            .unwrap_or_else(|| now_iso.clone());
        let salary_min = item.get("salary_min").and_then(json_to_u64);
        let salary_max = item.get("salary_max").and_then(json_to_u64);
        let description = item
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let contract = item
            .get("contract_time")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let ext_id = item
            .get("id")
            .map(|v| v.to_string())
            .unwrap_or_else(|| format!("{}|{}", title, apply_url));

        jobs.push(JobRecord {
            id: deterministic_job_id("adzuna", &company_id, &ext_id),
            title: title.clone(),
            company_id,
            city,
            region_id,
            education: "D4/S1".to_string(),
            experience: "1-3 tahun".to_string(),
            work_mode: infer_work_mode(loc_raw, false, &title),
            employment_type: normalize_employment_type(contract),
            salary_min,
            salary_max,
            description,
            task: String::new(),
            skills_required: Vec::new(),
            majors_preferred: Vec::new(),
            apply_url,
            source: "adzuna".to_string(),
            posted_at: posted_at.clone(),
            updated_at: posted_at,
            expires_at: None,
            quota: 2,
            applicant_count: 0,
        });
    }

    Ok((companies, jobs))
}

fn non_empty_env(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Fetches live job postings concurrently across:
/// - Lapis 1: Zero-key public ATS JSON APIs (Greenhouse, Lever, SmartRecruiters, Ashby, Workable, Remotive, Arbeitnow, Jobicy)
/// - Lapis 2: Polite Rust JSON-LD JobPosting crawler (robots.txt aware, 8s host timeout, 250ms delay, no challenge bypass)
/// - Lapis 3: Optional free-tier .env aggregators (JSearch, Jooble, Adzuna) and Firecrawl HTML fallback
pub async fn fetch_all_live_sources(
    http: &reqwest::Client,
    companies: &[CompanyRecord],
    root: &Path,
) -> (Vec<CompanyRecord>, Vec<JobRecord>, Vec<String>) {
    let targets = load_ats_targets(companies, root);
    let mut ats_targets = Vec::new();
    let mut jsonld_targets = Vec::new();

    for t in targets {
        if t.provider == "jsonld" {
            jsonld_targets.push(t);
        } else {
            ats_targets.push(t);
        }
    }

    let jsearch_key = non_empty_env("JSEARCH_API_KEY");
    let jooble_key = non_empty_env("JOOBLE_API_KEY");
    let adzuna_id = non_empty_env("ADZUNA_APP_ID");
    let adzuna_key = non_empty_env("ADZUNA_APP_KEY");
    let firecrawl_base = non_empty_env("FIRECRAWL_BASE_URL");
    let firecrawl_key = non_empty_env("FIRECRAWL_API_KEY");

    let mut all_companies: Vec<CompanyRecord> = Vec::new();
    let mut all_jobs: Vec<JobRecord> = Vec::new();
    let mut active_sources: HashSet<String> = HashSet::new();

    // Lapis 1A: Company-specific ATS boards.
    let ats_futs = ats_targets.into_iter().map(|target| {
        let http = http.clone();
        async move {
            let res = match target.provider.as_str() {
                "greenhouse" => fetch_greenhouse(&http, &target).await,
                "lever" => fetch_lever(&http, &target).await,
                "smartrecruiters" => fetch_smartrecruiters(&http, &target).await,
                "ashby" => fetch_ashby(&http, &target).await,
                "workable" => fetch_workable(&http, &target).await,
                _ => Ok(Vec::new()),
            };
            (target.provider, target.company_id, res)
        }
    });

    // Lapis 1B: Public remote job boards.
    let remotive_fut = fetch_remotive(http);
    let arbeitnow_fut = fetch_arbeitnow(http);
    let jobicy_fut = fetch_jobicy(http);

    // Lapis 2: Polite JSON-LD crawler across configured company career URLs (bounded concurrency).
    let robots_cache = Arc::new(Mutex::new(HashMap::new()));
    let crawl_sem = Arc::new(Semaphore::new(12));
    let jsonld_futs = jsonld_targets.into_iter().take(MAX_JSONLD_TARGETS).map(|target| {
        let http = http.clone();
        let robots_cache = Arc::clone(&robots_cache);
        let sem = Arc::clone(&crawl_sem);
        let fc_base = firecrawl_base.clone();
        let fc_key = firecrawl_key.clone();
        async move {
            let Ok(_permit) = sem.acquire().await else {
                return Vec::new();
            };
            crawl_jsonld_target(&http, &target, robots_cache, fc_base, fc_key).await
        }
    });

    // Lapis 3: Optional .env API aggregators.
    let jsearch_fut = async {
        match jsearch_key.as_deref() {
            Some(key) => Some(fetch_jsearch(http, key).await),
            None => None,
        }
    };
    let jooble_fut = async {
        match jooble_key.as_deref() {
            Some(key) => Some(fetch_jooble(http, key).await),
            None => None,
        }
    };
    let adzuna_fut = async {
        match (adzuna_id.as_deref(), adzuna_key.as_deref()) {
            (Some(id), Some(key)) => Some(fetch_adzuna(http, id, key).await),
            _ => None,
        }
    };

    let (
        ats_results,
        remotive_res,
        arbeitnow_res,
        jobicy_res,
        jsonld_results,
        jsearch_res,
        jooble_res,
        adzuna_res,
    ) = tokio::join!(
        futures_join_all(ats_futs),
        remotive_fut,
        arbeitnow_fut,
        jobicy_fut,
        futures_join_all(jsonld_futs),
        jsearch_fut,
        jooble_fut,
        adzuna_fut,
    );

    for (provider, company_id, res) in ats_results {
        match res {
            Ok(jobs) => {
                if !jobs.is_empty() {
                    active_sources.insert(provider);
                }
                all_jobs.extend(jobs);
            }
            Err(err) => {
                eprintln!("[sources] ATS {} ({}) dilewati: {}", provider, company_id, err);
            }
        }
    }

    for (name, res) in [
        ("remotive", remotive_res),
        ("arbeitnow", arbeitnow_res),
        ("jobicy", jobicy_res),
    ] {
        match res {
            Ok((comps, jobs)) => {
                if !jobs.is_empty() {
                    active_sources.insert(name.to_string());
                }
                all_companies.extend(comps);
                all_jobs.extend(jobs);
            }
            Err(err) => {
                eprintln!("[sources] {} dilewati: {}", name, err);
            }
        }
    }

    let mut jsonld_count = 0usize;
    for jobs in jsonld_results {
        jsonld_count += jobs.len();
        all_jobs.extend(jobs);
    }
    if jsonld_count > 0 {
        active_sources.insert("jsonld".to_string());
    }

    if let Some(res) = jsearch_res {
        match res {
            Ok((comps, jobs)) => {
                for j in &jobs {
                    active_sources.insert(j.source.clone());
                }
                all_companies.extend(comps);
                all_jobs.extend(jobs);
            }
            Err(err) => eprintln!("[sources] jsearch dilewati: {}", err),
        }
    }

    if let Some(res) = jooble_res {
        match res {
            Ok((comps, jobs)) => {
                if !jobs.is_empty() {
                    active_sources.insert("jooble".to_string());
                }
                all_companies.extend(comps);
                all_jobs.extend(jobs);
            }
            Err(err) => eprintln!("[sources] jooble dilewati: {}", err),
        }
    }

    if let Some(res) = adzuna_res {
        match res {
            Ok((comps, jobs)) => {
                if !jobs.is_empty() {
                    active_sources.insert("adzuna".to_string());
                }
                all_companies.extend(comps);
                all_jobs.extend(jobs);
            }
            Err(err) => eprintln!("[sources] adzuna dilewati: {}", err),
        }
    }

    let mut sources: Vec<String> = active_sources.into_iter().collect();
    sources.sort();

    // Suppress unused regex warning if any helper is added later; ensure regex compiles cleanly.
    let _ = Regex::new(r"\s+");

    (all_companies, all_jobs, sources)
}

async fn futures_join_all<I, F, T>(iter: I) -> Vec<T>
where
    I: IntoIterator<Item = F>,
    F: std::future::Future<Output = T> + Send + 'static,
    T: Send + 'static,
{
    let mut handles = Vec::new();
    for fut in iter {
        handles.push(tokio::spawn(fut));
    }
    let mut results = Vec::with_capacity(handles.len());
    for handle in handles {
        if let Ok(val) = handle.await {
            results.push(val);
        }
    }
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_all_west_java_regions_and_aliases() {
        assert_eq!(map_west_java_region("Cikarang Barat"), Some(("3216", "Kabupaten Bekasi")));
        assert_eq!(map_west_java_region("Kawasan Industri Jababeka"), Some(("3216", "Kabupaten Bekasi")));
        assert_eq!(map_west_java_region("Meikarta"), Some(("3216", "Kabupaten Bekasi")));
        assert_eq!(map_west_java_region("KIIC Karawang"), Some(("3215", "Kabupaten Karawang")));
        assert_eq!(map_west_java_region("Suryacipta, Cikampek"), Some(("3215", "Kabupaten Karawang")));
        assert_eq!(map_west_java_region("Padalarang, Bandung Barat"), Some(("3217", "Kabupaten Bandung Barat")));
        assert_eq!(map_west_java_region("Lembang"), Some(("3217", "Kabupaten Bandung Barat")));
        assert_eq!(map_west_java_region("Cimareme"), Some(("3217", "Kabupaten Bandung Barat")));
        assert_eq!(map_west_java_region("Pelabuhanratu"), Some(("3202", "Kabupaten Sukabumi")));
        assert_eq!(map_west_java_region("Cicurug"), Some(("3202", "Kabupaten Sukabumi")));
        assert_eq!(map_west_java_region("Cibadak"), Some(("3202", "Kabupaten Sukabumi")));
        assert_eq!(map_west_java_region("Soreang"), Some(("3204", "Kabupaten Bandung")));
        assert_eq!(map_west_java_region("Rancaekek"), Some(("3204", "Kabupaten Bandung")));
        assert_eq!(map_west_java_region("Dayeuhkolot"), Some(("3204", "Kabupaten Bandung")));
        assert_eq!(map_west_java_region("Sentul City"), Some(("3201", "Kabupaten Bogor")));
        assert_eq!(map_west_java_region("Cibinong"), Some(("3201", "Kabupaten Bogor")));
        assert_eq!(map_west_java_region("Citeureup"), Some(("3201", "Kabupaten Bogor")));
        assert_eq!(map_west_java_region("Jatinangor"), Some(("3211", "Kabupaten Sumedang")));
        assert_eq!(map_west_java_region("Balongan"), Some(("3212", "Kabupaten Indramayu")));
        assert_eq!(map_west_java_region("Kota Bandung"), Some(("3273", "Kota Bandung")));
        assert_eq!(map_west_java_region("Kota Depok"), Some(("3276", "Kota Depok")));
        assert_eq!(map_west_java_region("Kota Cimahi"), Some(("3277", "Kota Cimahi")));
        assert_eq!(map_west_java_region("Kota Banjar"), Some(("3279", "Kota Banjar")));
        assert_eq!(map_west_java_region("Remote - Indonesia"), Some(("3273", "Kota Bandung")));
        assert_eq!(map_west_java_region("Jakarta Selatan"), None);
        assert_eq!(map_west_java_region("Banjarmasin"), None);
    }

    #[test]
    fn parses_robots_txt_disallow_and_allow() {
        let rules = RobotsRules::parse(
            "User-agent: *\nDisallow: /admin\nDisallow: /karir/private\nAllow: /karir\n",
        );
        assert!(!rules.is_allowed("/admin/login"));
        assert!(!rules.is_allowed("/karir/private/secret"));
        assert!(rules.is_allowed("/karir"));
        assert!(rules.is_allowed("/karir/openings"));
    }

    #[test]
    fn extracts_jsonld_job_posting_from_html() {
        let html = r#"
        <html><head>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "JobPosting",
          "title": "Backend Engineer",
          "datePosted": "2026-12-01",
          "validThrough": "2027-02-01",
          "employmentType": "FULL_TIME",
          "description": "<p>Membangun API Rust dan PostgreSQL.</p>",
          "jobLocation": {
            "@type": "Place",
            "address": {
              "@type": "PostalAddress",
              "addressLocality": "Bandung",
              "addressRegion": "Jawa Barat"
            }
          },
          "baseSalary": {
            "@type": "MonetaryAmount",
            "currency": "IDR",
            "value": {
              "@type": "QuantitativeValue",
              "minValue": 9000000,
              "maxValue": 14000000,
              "unitText": "MONTH"
            }
          }
        }
        </script>
        </head><body></body></html>
        "#;
        let target = AtsTarget {
            company_id: "acme-bandung".to_string(),
            company_name: "ACME Bandung".to_string(),
            city: "Kota Bandung".to_string(),
            region_id: "3273".to_string(),
            provider: "jsonld".to_string(),
            target: "https://example.com/karir".to_string(),
        };
        let jobs = extract_jsonld_job_postings(html, &target);
        assert_eq!(jobs.len(), 1);
        assert_eq!(jobs[0].title, "Backend Engineer");
        assert_eq!(jobs[0].region_id, "3273");
        assert_eq!(jobs[0].salary_min, Some(9000000));
        assert_eq!(jobs[0].salary_max, Some(14000000));
    }

    #[test]
    fn infers_website_from_direct_apply_url_and_skips_aggregators() {
        assert_eq!(
            infer_website_from_apply_url("https://careers.acme-tech.co.id/jobs/123"),
            "https://careers.acme-tech.co.id"
        );
        assert_eq!(
            infer_website_from_apply_url("https://remotive.com/remote-jobs/software-dev/123"),
            ""
        );
        assert_eq!(
            infer_website_from_apply_url("https://www.arbeitnow.com/jobs/companies/foo"),
            ""
        );
        assert_eq!(
            infer_website_from_apply_url("https://boards.greenhouse.io/acme/jobs/42"),
            ""
        );
        assert_eq!(
            infer_website_from_apply_url("https://id.jobstreet.com/job/999"),
            ""
        );
        assert_eq!(
            infer_website_from_apply_url("https://acme.myworkdayjobs.com/en-US/Careers"),
            ""
        );

        let discovered = build_discovered_company(
            "PT Acme Nusantara",
            "Kota Bandung",
            "3273",
            "Teknologi & Layanan Digital",
            "",
            "https://careers.acme.co.id/backend",
            "",
            "jsearch",
        );
        assert_eq!(discovered.website_url, "https://careers.acme.co.id");
        assert_eq!(discovered.logo_url, "");
        assert_eq!(discovered.address, "");
        assert_eq!(discovered.email, "");
        assert_eq!(discovered.phone, "");
        assert_eq!(discovered.company_size, "");
        assert_eq!(discovered.industry, "");
    }
}
