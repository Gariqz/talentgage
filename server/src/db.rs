use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

use crate::crypto::random_hex;
use crate::models::{
    AffinityEntry, AiConnectionRecord, ChatMessageRecord, ChatRecommendedJob, CompanyRecord,
    CompanySocials, FullProfile, JobDailyActivity, JobRecord, JobsQuery, LogoCacheEntry,
    PaymentOrderSummary, PkceStateRecord, SessionRecord, SubscriptionSummary, SyncRunRecord,
    UserEventInput, UserRecord,
};

pub struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    pub fn open(data_dir: &Path) -> Result<Self, String> {
        if !data_dir.exists() {
            fs::create_dir_all(data_dir)
                .map_err(|e| format!("Gagal membuat direktori basis data: {}", e))?;
            #[cfg(unix)]
            {
                let _ = fs::set_permissions(data_dir, fs::Permissions::from_mode(0o700));
            }
        }

        let db_path = data_dir.join("talentgage.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Gagal membuka basis data SQLite: {}", e))?;

        #[cfg(unix)]
        {
            let _ = fs::set_permissions(&db_path, fs::Permissions::from_mode(0o600));
        }

        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA synchronous=NORMAL;
             PRAGMA foreign_keys=ON;
             PRAGMA busy_timeout=5000;",
        )
        .map_err(|e| format!("Gagal mengatur mode SQLite: {}", e))?;

        let db = Self {
            conn: Mutex::new(conn),
            path: db_path,
        };
        db.migrate()?;
        Ok(db)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    fn with_conn<F, T>(&self, f: F) -> Result<T, String>
    where
        F: FnOnce(&Connection) -> Result<T, rusqlite::Error>,
    {
        let guard = self
            .conn
            .lock()
            .map_err(|_| "Kunci internal basis data sedang bermasalah.".to_string())?;
        f(&guard).map_err(|e| format!("Kesalahan basis data: {}", e))
    }

    fn migrate(&self) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL DEFAULT '',
                    password_hash TEXT NOT NULL,
                    verified INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id TEXT,
                    csrf TEXT NOT NULL,
                    expires_at INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS profiles (
                    user_id TEXT PRIMARY KEY,
                    profile_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS ai_connections (
                    owner_key TEXT PRIMARY KEY,
                    provider TEXT NOT NULL,
                    base_url TEXT NOT NULL,
                    model TEXT NOT NULL,
                    encrypted_key TEXT NOT NULL,
                    key_hint TEXT NOT NULL,
                    auth_mode TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS pkce_states (
                    state_key TEXT PRIMARY KEY,
                    owner_key TEXT NOT NULL,
                    code_verifier TEXT NOT NULL,
                    callback_url TEXT NOT NULL,
                    expires_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS companies (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    city TEXT NOT NULL,
                    region_id TEXT NOT NULL,
                    sector TEXT NOT NULL,
                    description TEXT NOT NULL,
                    website_url TEXT NOT NULL DEFAULT '',
                    career_url TEXT NOT NULL DEFAULT '',
                    logo_url TEXT NOT NULL DEFAULT '',
                    socials_json TEXT NOT NULL DEFAULT '{}',
                    ats_json TEXT NOT NULL DEFAULT '[]',
                    address TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL DEFAULT '',
                    phone TEXT NOT NULL DEFAULT '',
                    company_size TEXT NOT NULL DEFAULT '',
                    industry TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS jobs (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    company_id TEXT NOT NULL,
                    city TEXT NOT NULL,
                    region_id TEXT NOT NULL,
                    education TEXT NOT NULL,
                    experience TEXT NOT NULL,
                    work_mode TEXT NOT NULL DEFAULT '',
                    employment_type TEXT NOT NULL DEFAULT '',
                    salary_min INTEGER,
                    salary_max INTEGER,
                    description TEXT NOT NULL,
                    task TEXT NOT NULL DEFAULT '',
                    skills_json TEXT NOT NULL DEFAULT '[]',
                    majors_json TEXT NOT NULL DEFAULT '[]',
                    apply_url TEXT NOT NULL DEFAULT '',
                    source TEXT NOT NULL,
                    posted_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    expires_at TEXT,
                    quota INTEGER NOT NULL DEFAULT 1,
                    applicant_count INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS saved_jobs (
                    user_id TEXT NOT NULL,
                    job_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, job_id)
                );

                CREATE TABLE IF NOT EXISTS user_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    actor_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    job_id TEXT,
                    query TEXT,
                    region_id TEXT,
                    sector TEXT,
                    work_mode TEXT,
                    skills_json TEXT NOT NULL DEFAULT '[]',
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS job_activity_daily (
                    job_id TEXT NOT NULL,
                    day TEXT NOT NULL,
                    views INTEGER NOT NULL DEFAULT 0,
                    saves INTEGER NOT NULL DEFAULT 0,
                    applies INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (job_id, day)
                );

                CREATE TABLE IF NOT EXISTS user_affinity (
                    actor_id TEXT NOT NULL,
                    dimension TEXT NOT NULL,
                    item_key TEXT NOT NULL,
                    weight REAL NOT NULL DEFAULT 0.0,
                    updated_at INTEGER NOT NULL,
                    PRIMARY KEY (actor_id, dimension, item_key)
                );

                CREATE TABLE IF NOT EXISTS sync_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    started_at TEXT NOT NULL,
                    finished_at TEXT,
                    status TEXT NOT NULL,
                    total_jobs INTEGER NOT NULL DEFAULT 0,
                    total_companies INTEGER NOT NULL DEFAULT 0,
                    sources_json TEXT NOT NULL DEFAULT '[]',
                    note TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS logo_cache (
                    company_id TEXT PRIMARY KEY,
                    content_type TEXT NOT NULL,
                    bytes BLOB NOT NULL,
                    fetched_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS subscriptions (
                    user_id TEXT PRIMARY KEY,
                    plan_id TEXT NOT NULL,
                    billing_cycle TEXT NOT NULL,
                    status TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS payment_orders (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    plan_id TEXT NOT NULL,
                    plan_name TEXT NOT NULL,
                    billing_cycle TEXT NOT NULL,
                    payment_method TEXT NOT NULL,
                    payment_label TEXT NOT NULL,
                    subtotal INTEGER NOT NULL,
                    tax_ppn INTEGER NOT NULL,
                    admin_fee INTEGER NOT NULL,
                    total_amount INTEGER NOT NULL,
                    va_or_code TEXT NOT NULL,
                    qr_payload TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    paid_at TEXT,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS ai_chat_messages (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    recommended_jobs_json TEXT NOT NULL DEFAULT '[]',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_jobs_company ON jobs(company_id);
                CREATE INDEX IF NOT EXISTS idx_jobs_region ON jobs(region_id);
                CREATE INDEX IF NOT EXISTS idx_jobs_posted ON jobs(posted_at DESC);
                CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
                CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
                CREATE INDEX IF NOT EXISTS idx_events_actor ON user_events(actor_id, created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_affinity_actor ON user_affinity(actor_id, dimension);
                CREATE INDEX IF NOT EXISTS idx_ai_chat_user_created ON ai_chat_messages(user_id, created_at);
                CREATE INDEX IF NOT EXISTS idx_payment_orders_user_created ON payment_orders(user_id, created_at DESC);",
            )?;

            let mut existing_cols = std::collections::HashSet::new();
            {
                let mut stmt = conn.prepare("PRAGMA table_info(companies)")?;
                let cols = stmt
                    .query_map([], |row| row.get::<_, String>(1))?
                    .collect::<Result<Vec<_>, _>>()?;
                for col in cols {
                    existing_cols.insert(col);
                }
            }
            for col in ["address", "email", "phone", "company_size", "industry"] {
                if !existing_cols.contains(col) {
                    conn.execute(
                        &format!(
                            "ALTER TABLE companies ADD COLUMN {} TEXT NOT NULL DEFAULT ''",
                            col
                        ),
                        [],
                    )?;
                }
            }

            Ok(())
        })
    }

    pub fn upsert_company(&self, company: &CompanyRecord) -> Result<(), String> {
        let socials_json =
            serde_json::to_string(&company.socials).unwrap_or_else(|_| "{}".to_string());
        let ats_json =
            serde_json::to_string(&company.ats_platforms).unwrap_or_else(|_| "[]".to_string());

        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO companies (
                    id, name, city, region_id, sector, description,
                    website_url, career_url, logo_url, socials_json, ats_json,
                    address, email, phone, company_size, industry, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
                 ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    city = CASE WHEN excluded.city != '' THEN excluded.city ELSE companies.city END,
                    region_id = CASE WHEN excluded.region_id != '' THEN excluded.region_id ELSE companies.region_id END,
                    sector = CASE WHEN excluded.sector != '' THEN excluded.sector ELSE companies.sector END,
                    description = CASE WHEN excluded.description != '' THEN excluded.description ELSE companies.description END,
                    website_url = CASE WHEN excluded.website_url != '' THEN excluded.website_url ELSE companies.website_url END,
                    career_url = CASE WHEN excluded.career_url != '' THEN excluded.career_url ELSE companies.career_url END,
                    logo_url = CASE WHEN excluded.logo_url != '' THEN excluded.logo_url ELSE companies.logo_url END,
                    socials_json = CASE WHEN excluded.socials_json != '{}' THEN excluded.socials_json ELSE companies.socials_json END,
                    ats_json = CASE WHEN excluded.ats_json != '[]' THEN excluded.ats_json ELSE companies.ats_json END,
                    address = CASE WHEN excluded.address != '' THEN excluded.address ELSE companies.address END,
                    email = CASE WHEN excluded.email != '' THEN excluded.email ELSE companies.email END,
                    phone = CASE WHEN excluded.phone != '' THEN excluded.phone ELSE companies.phone END,
                    company_size = CASE WHEN excluded.company_size != '' THEN excluded.company_size ELSE companies.company_size END,
                    industry = CASE WHEN excluded.industry != '' THEN excluded.industry ELSE companies.industry END,
                    updated_at = excluded.updated_at",
                params![
                    company.id,
                    company.name,
                    company.city,
                    company.region_id,
                    company.sector,
                    company.description,
                    company.website_url,
                    company.career_url,
                    company.logo_url,
                    socials_json,
                    ats_json,
                    company.address,
                    company.email,
                    company.phone,
                    company.company_size,
                    company.industry,
                    company.updated_at,
                ],
            )?;
            Ok(())
        })
    }

    pub fn upsert_job(&self, job: &JobRecord) -> Result<(), String> {
        let skills_json =
            serde_json::to_string(&job.skills_required).unwrap_or_else(|_| "[]".to_string());
        let majors_json =
            serde_json::to_string(&job.majors_preferred).unwrap_or_else(|_| "[]".to_string());
        let salary_min = job.salary_min.map(|v| v as i64);
        let salary_max = job.salary_max.map(|v| v as i64);

        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO jobs (
                    id, title, company_id, city, region_id, education, experience,
                    work_mode, employment_type, salary_min, salary_max, description, task,
                    skills_json, majors_json, apply_url, source, posted_at, updated_at,
                    expires_at, quota, applicant_count
                 ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7,
                    ?8, ?9, ?10, ?11, ?12, ?13,
                    ?14, ?15, ?16, ?17, ?18, ?19,
                    ?20, ?21, ?22
                 )
                 ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    company_id = excluded.company_id,
                    city = excluded.city,
                    region_id = excluded.region_id,
                    education = excluded.education,
                    experience = excluded.experience,
                    work_mode = excluded.work_mode,
                    employment_type = excluded.employment_type,
                    salary_min = COALESCE(excluded.salary_min, jobs.salary_min),
                    salary_max = COALESCE(excluded.salary_max, jobs.salary_max),
                    description = CASE WHEN excluded.description != '' THEN excluded.description ELSE jobs.description END,
                    task = CASE WHEN excluded.task != '' THEN excluded.task ELSE jobs.task END,
                    skills_json = CASE WHEN excluded.skills_json != '[]' THEN excluded.skills_json ELSE jobs.skills_json END,
                    majors_json = CASE WHEN excluded.majors_json != '[]' THEN excluded.majors_json ELSE jobs.majors_json END,
                    apply_url = CASE WHEN excluded.apply_url != '' THEN excluded.apply_url ELSE jobs.apply_url END,
                    source = excluded.source,
                    posted_at = CASE WHEN excluded.posted_at != '' THEN excluded.posted_at ELSE jobs.posted_at END,
                    updated_at = excluded.updated_at,
                    expires_at = COALESCE(excluded.expires_at, jobs.expires_at),
                    quota = MAX(1, excluded.quota),
                    applicant_count = MAX(jobs.applicant_count, excluded.applicant_count)",
                params![
                    job.id,
                    job.title,
                    job.company_id,
                    job.city,
                    job.region_id,
                    job.education,
                    job.experience,
                    job.work_mode,
                    job.employment_type,
                    salary_min,
                    salary_max,
                    job.description,
                    job.task,
                    skills_json,
                    majors_json,
                    job.apply_url,
                    job.source,
                    job.posted_at,
                    job.updated_at,
                    job.expires_at,
                    job.quota.max(1) as i64,
                    job.applicant_count as i64,
                ],
            )?;
            Ok(())
        })
    }

    pub fn list_jobs(&self, query: &JobsQuery) -> Result<Vec<(JobRecord, CompanyRecord)>, String> {
        let mut sql = String::from(
            "SELECT
                j.id, j.title, j.company_id, j.city, j.region_id, j.education, j.experience,
                j.work_mode, j.employment_type, j.salary_min, j.salary_max, j.description, j.task,
                j.skills_json, j.majors_json, j.apply_url, j.source, j.posted_at, j.updated_at,
                j.expires_at, j.quota, j.applicant_count,
                c.id, c.name, c.city, c.region_id, c.sector, c.description,
                c.website_url, c.career_url, c.logo_url, c.socials_json, c.ats_json, c.updated_at,
                c.address, c.email, c.phone, c.company_size, c.industry
             FROM jobs j
             JOIN companies c ON c.id = j.company_id
             WHERE 1=1",
        );

        let mut bound: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(q) = query.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            for token in q.split_whitespace().take(8) {
                let pattern = format!("%{}%", token.to_lowercase());
                let idx = bound.len() + 1;
                sql.push_str(&format!(
                    " AND (
                        lower(j.title) LIKE ?{idx}
                        OR lower(c.name) LIKE ?{idx}
                        OR lower(j.description) LIKE ?{idx}
                        OR lower(j.skills_json) LIKE ?{idx}
                        OR lower(j.city) LIKE ?{idx}
                        OR lower(c.sector) LIKE ?{idx}
                    )"
                ));
                bound.push(pattern.into());
            }
        }

        if let Some(region_id) = query
            .region_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let parts: Vec<&str> = region_id
                .split(',')
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .collect();
            if parts.len() == 1 {
                let idx = bound.len() + 1;
                sql.push_str(&format!(" AND j.region_id = ?{idx}"));
                bound.push(parts[0].to_string().into());
            } else if !parts.is_empty() {
                let placeholders: Vec<String> = parts
                    .iter()
                    .enumerate()
                    .map(|(offset, _)| format!("?{}", bound.len() + 1 + offset))
                    .collect();
                sql.push_str(&format!(" AND j.region_id IN ({})", placeholders.join(", ")));
                for part in parts {
                    bound.push(part.to_string().into());
                }
            }
        }

        if query.education_mode.as_deref().map(str::trim) == Some("exact") {
            if let Some(edu) = query
                .education
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let idx = bound.len() + 1;
                sql.push_str(&format!(" AND lower(j.education) = lower(?{idx})"));
                bound.push(edu.to_string().into());
            }
        }

        if let Some(exp) = query
            .experience
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND lower(j.experience) = lower(?{idx})"));
            bound.push(exp.to_string().into());
        }

        if let Some(wm) = query
            .work_mode
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND lower(j.work_mode) = lower(?{idx})"));
            bound.push(wm.to_string().into());
        }

        if let Some(et) = query
            .employment_type
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND lower(j.employment_type) = lower(?{idx})"));
            bound.push(et.to_string().into());
        }

        if let Some(sector) = query
            .sector
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND lower(c.sector) LIKE lower(?{idx})"));
            bound.push(format!("%{}%", sector).into());
        }

        if let Some(company_id) = query
            .company_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND j.company_id = ?{idx}"));
            bound.push(company_id.to_string().into());
        }

        if let Some(source) = query
            .source
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND lower(j.source) = lower(?{idx})"));
            bound.push(source.to_string().into());
        }

        if let Some(min_sal) = query.salary_min {
            let idx = bound.len() + 1;
            sql.push_str(&format!(
                " AND j.salary_max IS NOT NULL AND j.salary_max >= ?{idx}"
            ));
            bound.push((min_sal as i64).into());
        }

        if let Some(max_sal) = query.salary_max {
            let idx = bound.len() + 1;
            sql.push_str(&format!(
                " AND (j.salary_min IS NULL OR j.salary_min <= ?{idx})"
            ));
            bound.push((max_sal as i64).into());
        }

        sql.push_str(" ORDER BY j.posted_at DESC, j.updated_at DESC");

        self.with_conn(|conn| {
            let mut stmt = conn.prepare(&sql)?;
            let params_refs: Vec<&dyn rusqlite::ToSql> =
                bound.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            let rows = stmt.query_map(params_refs.as_slice(), |row| {
                let job = job_from_row(row, 0)?;
                let company = company_from_row(row, 22)?;
                Ok((job, company))
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn get_job_and_company(
        &self,
        job_id: &str,
    ) -> Result<Option<(JobRecord, CompanyRecord)>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT
                    j.id, j.title, j.company_id, j.city, j.region_id, j.education, j.experience,
                    j.work_mode, j.employment_type, j.salary_min, j.salary_max, j.description, j.task,
                    j.skills_json, j.majors_json, j.apply_url, j.source, j.posted_at, j.updated_at,
                    j.expires_at, j.quota, j.applicant_count,
                    c.id, c.name, c.city, c.region_id, c.sector, c.description,
                    c.website_url, c.career_url, c.logo_url, c.socials_json, c.ats_json, c.updated_at,
                    c.address, c.email, c.phone, c.company_size, c.industry
                 FROM jobs j
                 JOIN companies c ON c.id = j.company_id
                 WHERE j.id = ?1",
                params![job_id],
                |row| {
                    let job = job_from_row(row, 0)?;
                    let company = company_from_row(row, 22)?;
                    Ok((job, company))
                },
            )
            .optional()
        })
    }

    pub fn list_distinct_sources(&self) -> Result<Vec<String>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT DISTINCT source FROM jobs WHERE source != '' ORDER BY source ASC",
            )?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn list_companies(
        &self,
        q: Option<&str>,
        sector: Option<&str>,
        region_id: Option<&str>,
    ) -> Result<Vec<(CompanyRecord, i64)>, String> {
        let mut sql = String::from(
            "SELECT
                c.id, c.name, c.city, c.region_id, c.sector, c.description,
                c.website_url, c.career_url, c.logo_url, c.socials_json, c.ats_json, c.updated_at,
                c.address, c.email, c.phone, c.company_size, c.industry,
                COUNT(j.id) AS job_count
             FROM companies c
             LEFT JOIN jobs j ON j.company_id = c.id
             WHERE 1=1",
        );
        let mut bound: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(q_val) = q.map(str::trim).filter(|s| !s.is_empty()) {
            let idx = bound.len() + 1;
            sql.push_str(&format!(
                " AND (lower(c.name) LIKE ?{idx} OR lower(c.sector) LIKE ?{idx} OR lower(c.city) LIKE ?{idx})"
            ));
            bound.push(format!("%{}%", q_val.to_lowercase()).into());
        }

        if let Some(sec) = sector.map(str::trim).filter(|s| !s.is_empty()) {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND lower(c.sector) LIKE lower(?{idx})"));
            bound.push(format!("%{}%", sec).into());
        }

        if let Some(reg) = region_id.map(str::trim).filter(|s| !s.is_empty()) {
            let idx = bound.len() + 1;
            sql.push_str(&format!(" AND c.region_id = ?{idx}"));
            bound.push(reg.to_string().into());
        }

        sql.push_str(" GROUP BY c.id ORDER BY job_count DESC, c.name ASC");

        self.with_conn(|conn| {
            let mut stmt = conn.prepare(&sql)?;
            let params_refs: Vec<&dyn rusqlite::ToSql> =
                bound.iter().map(|v| v as &dyn rusqlite::ToSql).collect();
            let rows = stmt.query_map(params_refs.as_slice(), |row| {
                let company = company_from_row(row, 0)?;
                let job_count: i64 = row.get(17)?;
                Ok((company, job_count))
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn get_company_with_jobs(
        &self,
        company_id: &str,
    ) -> Result<Option<(CompanyRecord, Vec<JobRecord>)>, String> {
        self.with_conn(|conn| {
            let company = conn
                .query_row(
                    "SELECT id, name, city, region_id, sector, description,
                            website_url, career_url, logo_url, socials_json, ats_json, updated_at,
                            address, email, phone, company_size, industry
                     FROM companies WHERE id = ?1",
                    params![company_id],
                    |row| company_from_row(row, 0),
                )
                .optional()?;

            let Some(company) = company else {
                return Ok(None);
            };

            let mut stmt = conn.prepare(
                "SELECT id, title, company_id, city, region_id, education, experience,
                        work_mode, employment_type, salary_min, salary_max, description, task,
                        skills_json, majors_json, apply_url, source, posted_at, updated_at,
                        expires_at, quota, applicant_count
                 FROM jobs
                 WHERE company_id = ?1
                 ORDER BY posted_at DESC, updated_at DESC",
            )?;
            let jobs = stmt
                .query_map(params![company_id], |row| job_from_row(row, 0))?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(Some((company, jobs)))
        })
    }

    pub fn get_session(&self, token: &str) -> Result<Option<SessionRecord>, String> {
        let now = Utc::now().timestamp();
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT token, user_id, csrf, expires_at, created_at
                 FROM sessions
                 WHERE token = ?1 AND expires_at > ?2",
                params![token, now],
                |row| {
                    Ok(SessionRecord {
                        token: row.get(0)?,
                        user_id: row.get(1)?,
                        csrf: row.get(2)?,
                        expires_at: row.get(3)?,
                        created_at: row.get(4)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn create_session(
        &self,
        user_id: Option<&str>,
        ttl_secs: i64,
    ) -> Result<SessionRecord, String> {
        let token = random_hex(32);
        let csrf = random_hex(32);
        let now_dt = Utc::now();
        let now = now_dt.timestamp();
        let expires_at = now + ttl_secs.max(60);
        let created_at = now_dt.to_rfc3339();
        let uid = user_id.map(str::to_string);

        self.with_conn(|conn| {
            conn.execute("DELETE FROM sessions WHERE expires_at <= ?1", params![now])?;
            conn.execute(
                "INSERT INTO sessions (token, user_id, csrf, expires_at, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![token, uid, csrf, expires_at, created_at],
            )?;
            Ok(SessionRecord {
                token,
                user_id: uid,
                csrf,
                expires_at,
                created_at,
            })
        })
    }

    pub fn get_or_create_session(
        &self,
        existing_token: Option<&str>,
    ) -> Result<SessionRecord, String> {
        if let Some(token) = existing_token {
            if let Some(session) = self.get_session(token)? {
                return Ok(session);
            }
        }
        self.create_session(None, 3600 * 24)
    }

    pub fn delete_session(&self, token: &str) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM sessions WHERE token = ?1", params![token])?;
            Ok(())
        })
    }

    pub fn delete_user_sessions(&self, user_id: &str) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM sessions WHERE user_id = ?1", params![user_id])?;
            Ok(())
        })
    }

    pub fn create_user(
        &self,
        email: &str,
        name: &str,
        password_hash: &str,
    ) -> Result<UserRecord, String> {
        let id = Uuid::new_v4().to_string();
        let created_at = Utc::now().to_rfc3339();
        let email_norm = email.trim().to_lowercase();
        let name_clean = name.trim().to_string();

        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO users (id, email, name, password_hash, verified, created_at)
                 VALUES (?1, ?2, ?3, ?4, 1, ?5)",
                params![id, email_norm, name_clean, password_hash, created_at],
            )?;
            Ok(UserRecord {
                id,
                email: email_norm,
                name: name_clean,
                password_hash: password_hash.to_string(),
                verified: true,
                created_at,
            })
        })
    }

    pub fn get_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, String> {
        let email_norm = email.trim().to_lowercase();
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, email, name, password_hash, verified, created_at
                 FROM users WHERE email = ?1",
                params![email_norm],
                user_from_row,
            )
            .optional()
        })
    }

    pub fn get_user_by_id(&self, user_id: &str) -> Result<Option<UserRecord>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, email, name, password_hash, verified, created_at
                 FROM users WHERE id = ?1",
                params![user_id],
                user_from_row,
            )
            .optional()
        })
    }

    pub fn delete_user(&self, user_id: &str) -> Result<(), String> {
        let owner_key = format!("user:{}", user_id);
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            tx.execute("DELETE FROM sessions WHERE user_id = ?1", params![user_id])?;
            tx.execute("DELETE FROM profiles WHERE user_id = ?1", params![user_id])?;
            tx.execute("DELETE FROM saved_jobs WHERE user_id = ?1", params![user_id])?;
            tx.execute("DELETE FROM subscriptions WHERE user_id = ?1", params![user_id])?;
            tx.execute("DELETE FROM payment_orders WHERE user_id = ?1", params![user_id])?;
            tx.execute(
                "DELETE FROM ai_chat_messages WHERE user_id = ?1",
                params![user_id],
            )?;
            tx.execute(
                "DELETE FROM ai_connections WHERE owner_key = ?1",
                params![owner_key],
            )?;
            tx.execute(
                "DELETE FROM user_affinity WHERE actor_id = ?1",
                params![owner_key],
            )?;
            tx.execute(
                "DELETE FROM user_events WHERE actor_id = ?1",
                params![owner_key],
            )?;
            tx.execute("DELETE FROM users WHERE id = ?1", params![user_id])?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn get_profile(&self, user_id: &str) -> Result<Option<FullProfile>, String> {
        self.with_conn(|conn| {
            let raw: Option<String> = conn
                .query_row(
                    "SELECT profile_json FROM profiles WHERE user_id = ?1",
                    params![user_id],
                    |row| row.get(0),
                )
                .optional()?;
            match raw {
                Some(json) => Ok(serde_json::from_str::<FullProfile>(&json).ok()),
                None => Ok(None),
            }
        })
    }

    pub fn save_profile(&self, user_id: &str, profile: &FullProfile) -> Result<(), String> {
        let json = serde_json::to_string(profile)
            .map_err(|_| "Gagal menyimpan format profil.".to_string())?;
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO profiles (user_id, profile_json, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(user_id) DO UPDATE SET
                    profile_json = excluded.profile_json,
                    updated_at = excluded.updated_at",
                params![user_id, json, now],
            )?;
            Ok(())
        })
    }

    pub fn list_saved_jobs(&self, user_id: &str) -> Result<Vec<String>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT job_id FROM saved_jobs WHERE user_id = ?1 ORDER BY created_at DESC",
            )?;
            let rows = stmt.query_map(params![user_id], |row| row.get::<_, String>(0))?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn toggle_saved_job(
        &self,
        user_id: &str,
        job_id: &str,
    ) -> Result<(bool, Vec<String>), String> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let exists: bool = conn
                .query_row(
                    "SELECT 1 FROM saved_jobs WHERE user_id = ?1 AND job_id = ?2",
                    params![user_id, job_id],
                    |_| Ok(true),
                )
                .optional()?
                .unwrap_or(false);

            let saved = if exists {
                conn.execute(
                    "DELETE FROM saved_jobs WHERE user_id = ?1 AND job_id = ?2",
                    params![user_id, job_id],
                )?;
                false
            } else {
                conn.execute(
                    "INSERT INTO saved_jobs (user_id, job_id, created_at) VALUES (?1, ?2, ?3)",
                    params![user_id, job_id, now],
                )?;
                true
            };

            let mut stmt = conn.prepare(
                "SELECT job_id FROM saved_jobs WHERE user_id = ?1 ORDER BY created_at DESC",
            )?;
            let ids = stmt
                .query_map(params![user_id], |row| row.get::<_, String>(0))?
                .collect::<Result<Vec<_>, _>>()?;
            Ok((saved, ids))
        })
    }

    pub fn get_ai_connection(&self, owner_key: &str) -> Result<Option<AiConnectionRecord>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT owner_key, provider, base_url, model, encrypted_key, key_hint, auth_mode, updated_at
                 FROM ai_connections WHERE owner_key = ?1",
                params![owner_key],
                |row| {
                    Ok(AiConnectionRecord {
                        owner_key: row.get(0)?,
                        provider: row.get(1)?,
                        base_url: row.get(2)?,
                        model: row.get(3)?,
                        encrypted_key: row.get(4)?,
                        key_hint: row.get(5)?,
                        auth_mode: row.get(6)?,
                        updated_at: row.get(7)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn save_ai_connection(&self, record: &AiConnectionRecord) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO ai_connections (
                    owner_key, provider, base_url, model, encrypted_key, key_hint, auth_mode, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(owner_key) DO UPDATE SET
                    provider = excluded.provider,
                    base_url = excluded.base_url,
                    model = excluded.model,
                    encrypted_key = excluded.encrypted_key,
                    key_hint = excluded.key_hint,
                    auth_mode = excluded.auth_mode,
                    updated_at = excluded.updated_at",
                params![
                    record.owner_key,
                    record.provider,
                    record.base_url,
                    record.model,
                    record.encrypted_key,
                    record.key_hint,
                    record.auth_mode,
                    record.updated_at,
                ],
            )?;
            Ok(())
        })
    }

    pub fn delete_ai_connection(&self, owner_key: &str) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM ai_connections WHERE owner_key = ?1",
                params![owner_key],
            )?;
            Ok(())
        })
    }

    pub fn save_pkce_state(&self, state: &PkceStateRecord) -> Result<(), String> {
        let now = Utc::now().timestamp();
        self.with_conn(|conn| {
            conn.execute("DELETE FROM pkce_states WHERE expires_at <= ?1", params![now])?;
            conn.execute(
                "INSERT OR REPLACE INTO pkce_states (
                    state_key, owner_key, code_verifier, callback_url, expires_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    state.state_key,
                    state.owner_key,
                    state.code_verifier,
                    state.callback_url,
                    state.expires_at,
                ],
            )?;
            Ok(())
        })
    }

    pub fn take_pkce_state(&self, state_key: &str) -> Result<Option<PkceStateRecord>, String> {
        let now = Utc::now().timestamp();
        self.with_conn(|conn| {
            let record = conn
                .query_row(
                    "SELECT state_key, owner_key, code_verifier, callback_url, expires_at
                     FROM pkce_states WHERE state_key = ?1 AND expires_at > ?2",
                    params![state_key, now],
                    |row| {
                        Ok(PkceStateRecord {
                            state_key: row.get(0)?,
                            owner_key: row.get(1)?,
                            code_verifier: row.get(2)?,
                            callback_url: row.get(3)?,
                            expires_at: row.get(4)?,
                        })
                    },
                )
                .optional()?;
            if record.is_some() {
                conn.execute(
                    "DELETE FROM pkce_states WHERE state_key = ?1",
                    params![state_key],
                )?;
            }
            Ok(record)
        })
    }

    pub fn record_event(&self, actor_id: &str, event: &UserEventInput) -> Result<(), String> {
        let now_dt = Utc::now();
        let now_ts = now_dt.timestamp();
        let today = now_dt.format("%Y-%m-%d").to_string();
        let skills_json =
            serde_json::to_string(&event.skills).unwrap_or_else(|_| "[]".to_string());

        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO user_events (
                    actor_id, event_type, job_id, query, region_id, sector, work_mode, skills_json, created_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    actor_id,
                    event.event_type,
                    event.job_id,
                    event.query,
                    event.region_id,
                    event.sector,
                    event.work_mode,
                    skills_json,
                    now_ts,
                ],
            )?;

            if let Some(job_id) = event.job_id.as_deref().filter(|s| !s.is_empty()) {
                let (v_inc, s_inc, a_inc) = match event.event_type.as_str() {
                    "view" => (1i64, 0i64, 0i64),
                    "save" => (0, 1, 0),
                    "apply" | "click_apply" => (0, 0, 1),
                    _ => (0, 0, 0),
                };
                if v_inc + s_inc + a_inc > 0 {
                    conn.execute(
                        "INSERT INTO job_activity_daily (job_id, day, views, saves, applies)
                         VALUES (?1, ?2, ?3, ?4, ?5)
                         ON CONFLICT(job_id, day) DO UPDATE SET
                            views = views + excluded.views,
                            saves = saves + excluded.saves,
                            applies = applies + excluded.applies",
                        params![job_id, today, v_inc, s_inc, a_inc],
                    )?;
                }
                if a_inc > 0 {
                    conn.execute(
                        "UPDATE jobs SET applicant_count = applicant_count + ?1 WHERE id = ?2",
                        params![a_inc, job_id],
                    )?;
                }
            }
            Ok(())
        })
    }

    pub fn get_job_activity_daily(
        &self,
        job_id: &str,
        days: i64,
    ) -> Result<Vec<JobDailyActivity>, String> {
        let cutoff = (Utc::now() - chrono::Duration::days(days.max(1)))
            .format("%Y-%m-%d")
            .to_string();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT job_id, day, views, saves, applies
                 FROM job_activity_daily
                 WHERE job_id = ?1 AND day >= ?2
                 ORDER BY day ASC",
            )?;
            let rows = stmt.query_map(params![job_id, cutoff], |row| {
                Ok(JobDailyActivity {
                    job_id: row.get(0)?,
                    day: row.get(1)?,
                    views: row.get::<_, i64>(2)?.max(0) as u32,
                    saves: row.get::<_, i64>(3)?.max(0) as u32,
                    applies: row.get::<_, i64>(4)?.max(0) as u32,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn get_company_activity_daily(
        &self,
        company_id: &str,
        days: i64,
    ) -> Result<Vec<JobDailyActivity>, String> {
        let cutoff = (Utc::now() - chrono::Duration::days(days.max(1)))
            .format("%Y-%m-%d")
            .to_string();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT jad.day, COALESCE(SUM(jad.views), 0), COALESCE(SUM(jad.saves), 0), COALESCE(SUM(jad.applies), 0)
                 FROM job_activity_daily jad
                 JOIN jobs j ON j.id = jad.job_id
                 WHERE j.company_id = ?1 AND jad.day >= ?2
                 GROUP BY jad.day
                 ORDER BY jad.day ASC",
            )?;
            let rows = stmt.query_map(params![company_id, cutoff], |row| {
                Ok(JobDailyActivity {
                    job_id: company_id.to_string(),
                    day: row.get(0)?,
                    views: row.get::<_, i64>(1)?.max(0) as u32,
                    saves: row.get::<_, i64>(2)?.max(0) as u32,
                    applies: row.get::<_, i64>(3)?.max(0) as u32,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn list_all_jobs_grouped_by_company(
        &self,
    ) -> Result<std::collections::HashMap<String, Vec<JobRecord>>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, title, company_id, city, region_id, education, experience,
                        work_mode, employment_type, salary_min, salary_max, description, task,
                        skills_json, majors_json, apply_url, source, posted_at, updated_at,
                        expires_at, quota, applicant_count
                 FROM jobs
                 ORDER BY posted_at DESC, updated_at DESC",
            )?;
            let mut rows = stmt.query([])?;
            let mut grouped: std::collections::HashMap<String, Vec<JobRecord>> =
                std::collections::HashMap::new();
            while let Some(row) = rows.next()? {
                let job = job_from_row(row, 0)?;
                grouped.entry(job.company_id.clone()).or_default().push(job);
            }
            Ok(grouped)
        })
    }

    pub fn list_company_activity_totals_daily(
        &self,
        days: i64,
    ) -> Result<std::collections::HashMap<String, Vec<JobDailyActivity>>, String> {
        let cutoff = (Utc::now() - chrono::Duration::days(days.max(1)))
            .format("%Y-%m-%d")
            .to_string();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT j.company_id, jad.day, COALESCE(SUM(jad.views), 0), COALESCE(SUM(jad.saves), 0), COALESCE(SUM(jad.applies), 0)
                 FROM job_activity_daily jad
                 JOIN jobs j ON j.id = jad.job_id
                 WHERE jad.day >= ?1
                 GROUP BY j.company_id, jad.day
                 ORDER BY j.company_id ASC, jad.day ASC",
            )?;
            let mut rows = stmt.query(params![cutoff])?;
            let mut grouped: std::collections::HashMap<String, Vec<JobDailyActivity>> =
                std::collections::HashMap::new();
            while let Some(row) = rows.next()? {
                let company_id: String = row.get(0)?;
                let item = JobDailyActivity {
                    job_id: company_id.clone(),
                    day: row.get(1)?,
                    views: row.get::<_, i64>(2)?.max(0) as u32,
                    saves: row.get::<_, i64>(3)?.max(0) as u32,
                    applies: row.get::<_, i64>(4)?.max(0) as u32,
                };
                grouped.entry(company_id).or_default().push(item);
            }
            Ok(grouped)
        })
    }

    pub fn get_affinity(&self, actor_id: &str) -> Result<Vec<AffinityEntry>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT actor_id, dimension, item_key, weight, updated_at
                 FROM user_affinity
                 WHERE actor_id = ?1
                 ORDER BY weight DESC",
            )?;
            let rows = stmt.query_map(params![actor_id], |row| {
                Ok(AffinityEntry {
                    actor_id: row.get(0)?,
                    dimension: row.get(1)?,
                    item_key: row.get(2)?,
                    weight: row.get(3)?,
                    updated_at: row.get(4)?,
                })
            })?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn upsert_affinity(
        &self,
        actor_id: &str,
        dimension: &str,
        item_key: &str,
        weight_delta: f64,
        decay_factor: Option<f64>,
    ) -> Result<(), String> {
        let now = Utc::now().timestamp();
        let decay = decay_factor.unwrap_or(0.98).clamp(0.5, 1.0);
        let key_norm = item_key.trim().to_lowercase();
        if key_norm.is_empty() {
            return Ok(());
        }

        self.with_conn(|conn| {
            let existing: Option<(f64, i64)> = conn
                .query_row(
                    "SELECT weight, updated_at FROM user_affinity
                     WHERE actor_id = ?1 AND dimension = ?2 AND item_key = ?3",
                    params![actor_id, dimension, key_norm],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()?;

            let next_weight = match existing {
                Some((prev, prev_ts)) => {
                    let days_elapsed = ((now - prev_ts).max(0) as f64) / 86400.0;
                    let decayed = prev * decay.powf(days_elapsed);
                    (decayed + weight_delta).clamp(-20.0, 100.0)
                }
                None => weight_delta.clamp(-20.0, 100.0),
            };

            conn.execute(
                "INSERT INTO user_affinity (actor_id, dimension, item_key, weight, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(actor_id, dimension, item_key) DO UPDATE SET
                    weight = excluded.weight,
                    updated_at = excluded.updated_at",
                params![actor_id, dimension, key_norm, next_weight, now],
            )?;
            Ok(())
        })
    }

    pub fn get_recent_searches(&self, actor_id: &str, limit: usize) -> Result<Vec<String>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT query FROM user_events
                 WHERE actor_id = ?1 AND event_type = 'search' AND query IS NOT NULL AND trim(query) != ''
                 ORDER BY created_at DESC
                 LIMIT ?2",
            )?;
            let raw = stmt
                .query_map(params![actor_id, (limit * 3).max(10) as i64], |row| {
                    row.get::<_, String>(0)
                })?
                .collect::<Result<Vec<_>, _>>()?;

            let mut deduped = Vec::new();
            let mut seen = std::collections::HashSet::new();
            for item in raw {
                let clean = item.trim().to_string();
                let key = clean.to_lowercase();
                if !clean.is_empty() && seen.insert(key) {
                    deduped.push(clean);
                    if deduped.len() >= limit {
                        break;
                    }
                }
            }
            Ok(deduped)
        })
    }

    pub fn get_dismissed_jobs(&self, actor_id: &str) -> Result<Vec<String>, String> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT DISTINCT job_id FROM user_events
                 WHERE actor_id = ?1 AND event_type = 'dismiss' AND job_id IS NOT NULL AND job_id != ''",
            )?;
            let rows = stmt.query_map(params![actor_id], |row| row.get::<_, String>(0))?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn get_logo(&self, company_id: &str) -> Result<Option<LogoCacheEntry>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT company_id, content_type, bytes, fetched_at
                 FROM logo_cache WHERE company_id = ?1",
                params![company_id],
                |row| {
                    Ok(LogoCacheEntry {
                        company_id: row.get(0)?,
                        content_type: row.get(1)?,
                        bytes: row.get(2)?,
                        fetched_at: row.get(3)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn put_logo(
        &self,
        company_id: &str,
        content_type: &str,
        bytes: &[u8],
    ) -> Result<(), String> {
        let now = Utc::now().timestamp();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO logo_cache (company_id, content_type, bytes, fetched_at)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(company_id) DO UPDATE SET
                    content_type = excluded.content_type,
                    bytes = excluded.bytes,
                    fetched_at = excluded.fetched_at",
                params![company_id, content_type, bytes, now],
            )?;
            Ok(())
        })
    }

    pub fn record_sync_start(&self, sources: &[String], note: &str) -> Result<i64, String> {
        let now = Utc::now().to_rfc3339();
        let sources_json = serde_json::to_string(sources).unwrap_or_else(|_| "[]".to_string());
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO sync_runs (started_at, status, sources_json, note)
                 VALUES (?1, 'running', ?2, ?3)",
                params![now, sources_json, note],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn record_sync_finish(
        &self,
        run_id: i64,
        status: &str,
        total_jobs: i64,
        total_companies: i64,
        sources: &[String],
        note: &str,
    ) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let sources_json = serde_json::to_string(sources).unwrap_or_else(|_| "[]".to_string());
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE sync_runs
                 SET finished_at = ?1,
                     status = ?2,
                     total_jobs = ?3,
                     total_companies = ?4,
                     sources_json = ?5,
                     note = ?6
                 WHERE id = ?7",
                params![now, status, total_jobs, total_companies, sources_json, note, run_id],
            )?;
            Ok(())
        })
    }

    pub fn get_latest_sync(&self) -> Result<Option<SyncRunRecord>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, started_at, finished_at, status, total_jobs, total_companies, sources_json, note
                 FROM sync_runs
                 ORDER BY id DESC
                 LIMIT 1",
                [],
                |row| {
                    let sources_raw: String = row.get(6)?;
                    let sources: Vec<String> =
                        serde_json::from_str(&sources_raw).unwrap_or_default();
                    Ok(SyncRunRecord {
                        id: row.get(0)?,
                        started_at: row.get(1)?,
                        finished_at: row.get(2)?,
                        status: row.get(3)?,
                        total_jobs: row.get(4)?,
                        total_companies: row.get(5)?,
                        sources,
                        note: row.get(7)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn count_totals(&self) -> Result<(i64, i64), String> {
        self.with_conn(|conn| {
            let jobs: i64 = conn.query_row("SELECT COUNT(*) FROM jobs", [], |r| r.get(0))?;
            let companies: i64 =
                conn.query_row("SELECT COUNT(*) FROM companies", [], |r| r.get(0))?;
            Ok((jobs, companies))
        })
    }

    pub fn migrate_guest_actor_to_user(
        &self,
        guest_actor_id: &str,
        user_id: &str,
    ) -> Result<(), String> {
        let user_actor = format!("user:{}", user_id);
        let guest_clean = guest_actor_id.trim();
        if guest_clean.is_empty() || guest_clean == user_actor {
            return Ok(());
        }

        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;

            {
                let mut stmt = tx.prepare(
                    "SELECT dimension, item_key, weight, updated_at
                     FROM user_affinity WHERE actor_id = ?1",
                )?;
                let entries = stmt
                    .query_map(params![guest_clean], |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, String>(1)?,
                            row.get::<_, f64>(2)?,
                            row.get::<_, i64>(3)?,
                        ))
                    })?
                    .collect::<Result<Vec<_>, _>>()?;

                for (dimension, item_key, weight, updated_at) in entries {
                    tx.execute(
                        "INSERT INTO user_affinity (actor_id, dimension, item_key, weight, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5)
                         ON CONFLICT(actor_id, dimension, item_key) DO UPDATE SET
                            weight = MIN(100.0, user_affinity.weight + excluded.weight),
                            updated_at = MAX(user_affinity.updated_at, excluded.updated_at)",
                        params![user_actor, dimension, item_key, weight, updated_at],
                    )?;
                }
            }

            tx.execute(
                "DELETE FROM user_affinity WHERE actor_id = ?1",
                params![guest_clean],
            )?;
            tx.execute(
                "UPDATE user_events SET actor_id = ?1 WHERE actor_id = ?2",
                params![user_actor, guest_clean],
            )?;

            let user_has_ai: bool = tx
                .query_row(
                    "SELECT 1 FROM ai_connections WHERE owner_key = ?1",
                    params![user_actor],
                    |_| Ok(true),
                )
                .optional()?
                .unwrap_or(false);

            if !user_has_ai {
                tx.execute(
                    "UPDATE ai_connections SET owner_key = ?1 WHERE owner_key = ?2",
                    params![user_actor, guest_clean],
                )?;
            }

            tx.commit()?;
            Ok(())
        })
    }

    pub fn get_subscription(&self, user_id: &str) -> Result<SubscriptionSummary, String> {
        let row = self.with_conn(|conn| {
            conn.query_row(
                "SELECT plan_id, billing_cycle, status, started_at, expires_at
                 FROM subscriptions WHERE user_id = ?1",
                params![user_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                    ))
                },
            )
            .optional()
        })?;

        let Some((plan_id, billing_cycle, status, started_at, expires_at)) = row else {
            return Ok(SubscriptionSummary::default());
        };

        if plan_id == "free" || status != "active" {
            return Ok(SubscriptionSummary::default());
        }

        let is_unexpired = chrono::DateTime::parse_from_rfc3339(&expires_at)
            .map(|dt| dt.with_timezone(&Utc) > Utc::now())
            .unwrap_or(false);
        if !is_unexpired {
            return Ok(SubscriptionSummary::default());
        }

        let is_pro = plan_id == "pro_karier" || plan_id == "pro_max";
        if !is_pro {
            return Ok(SubscriptionSummary::default());
        }

        Ok(SubscriptionSummary {
            plan_name: subscription_plan_name(&plan_id).to_string(),
            plan_id,
            billing_cycle,
            status,
            is_pro,
            started_at: Some(started_at),
            expires_at: Some(expires_at),
        })
    }

    pub fn upsert_subscription(
        &self,
        user_id: &str,
        plan_id: &str,
        plan_name: &str,
        billing_cycle: &str,
        status: &str,
        started_at: &str,
        expires_at: &str,
    ) -> Result<SubscriptionSummary, String> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO subscriptions (
                    user_id, plan_id, billing_cycle, status, started_at, expires_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(user_id) DO UPDATE SET
                    plan_id = excluded.plan_id,
                    billing_cycle = excluded.billing_cycle,
                    status = excluded.status,
                    started_at = excluded.started_at,
                    expires_at = excluded.expires_at,
                    updated_at = excluded.updated_at",
                params![
                    user_id,
                    plan_id,
                    billing_cycle,
                    status,
                    started_at,
                    expires_at,
                    now
                ],
            )?;
            Ok(())
        })?;

        let is_pro = (plan_id == "pro_karier" || plan_id == "pro_max") && status == "active";
        if !is_pro {
            return Ok(SubscriptionSummary::default());
        }

        let resolved_name = match plan_id {
            "free" | "pro_karier" | "pro_max" => subscription_plan_name(plan_id).to_string(),
            _ if !plan_name.trim().is_empty() => plan_name.trim().to_string(),
            _ => subscription_plan_name(plan_id).to_string(),
        };

        Ok(SubscriptionSummary {
            plan_id: plan_id.to_string(),
            plan_name: resolved_name,
            billing_cycle: billing_cycle.to_string(),
            status: status.to_string(),
            is_pro: true,
            started_at: Some(started_at.to_string()),
            expires_at: Some(expires_at.to_string()),
        })
    }

    pub fn create_payment_order(
        &self,
        user_id: &str,
        order: &PaymentOrderSummary,
    ) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO payment_orders (
                    id, user_id, plan_id, plan_name, billing_cycle,
                    payment_method, payment_label, subtotal, tax_ppn, admin_fee,
                    total_amount, va_or_code, qr_payload, status, created_at, expires_at, paid_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                params![
                    order.id,
                    user_id,
                    order.plan_id,
                    order.plan_name,
                    order.billing_cycle,
                    order.payment_method,
                    order.payment_label,
                    order.subtotal as i64,
                    order.tax_ppn as i64,
                    order.admin_fee as i64,
                    order.total_amount as i64,
                    order.va_or_code,
                    order.qr_payload,
                    order.status,
                    order.created_at,
                    order.expires_at,
                    order.paid_at,
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_payment_order(
        &self,
        order_id: &str,
        user_id: &str,
    ) -> Result<Option<PaymentOrderSummary>, String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, plan_id, plan_name, billing_cycle, payment_method, payment_label,
                        subtotal, tax_ppn, admin_fee, total_amount, va_or_code, qr_payload,
                        status, created_at, expires_at, paid_at
                 FROM payment_orders
                 WHERE id = ?1 AND user_id = ?2",
                params![order_id, user_id],
                payment_order_from_row,
            )
            .optional()
        })
    }

    pub fn mark_payment_order_paid(
        &self,
        order_id: &str,
        user_id: &str,
        paid_at: &str,
    ) -> Result<Option<PaymentOrderSummary>, String> {
        self.with_conn(|conn| {
            let changed = conn.execute(
                "UPDATE payment_orders
                 SET status = 'paid', paid_at = COALESCE(paid_at, ?1)
                 WHERE id = ?2 AND user_id = ?3",
                params![paid_at, order_id, user_id],
            )?;
            if changed == 0 {
                return Ok(None);
            }
            conn.query_row(
                "SELECT id, plan_id, plan_name, billing_cycle, payment_method, payment_label,
                        subtotal, tax_ppn, admin_fee, total_amount, va_or_code, qr_payload,
                        status, created_at, expires_at, paid_at
                 FROM payment_orders
                 WHERE id = ?1 AND user_id = ?2",
                params![order_id, user_id],
                payment_order_from_row,
            )
            .optional()
        })
    }

    pub fn list_payment_orders(
        &self,
        user_id: &str,
        limit: usize,
    ) -> Result<Vec<PaymentOrderSummary>, String> {
        let cap = limit.clamp(1, 100) as i64;
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, plan_id, plan_name, billing_cycle, payment_method, payment_label,
                        subtotal, tax_ppn, admin_fee, total_amount, va_or_code, qr_payload,
                        status, created_at, expires_at, paid_at
                 FROM payment_orders
                 WHERE user_id = ?1
                 ORDER BY created_at DESC, rowid DESC
                 LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![user_id, cap], payment_order_from_row)?;
            rows.collect::<Result<Vec<_>, _>>()
        })
    }

    pub fn list_chat_messages(
        &self,
        user_id: &str,
        limit: usize,
    ) -> Result<Vec<ChatMessageRecord>, String> {
        let cap = limit.clamp(1, 200) as i64;
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, role, content, recommended_jobs_json, pinned, created_at
                 FROM ai_chat_messages
                 WHERE user_id = ?1
                 ORDER BY created_at DESC, rowid DESC
                 LIMIT ?2",
            )?;
            let mut rows = stmt
                .query_map(params![user_id, cap], chat_message_from_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows.reverse();
            Ok(rows)
        })
    }

    pub fn insert_chat_message(
        &self,
        user_id: &str,
        msg: &ChatMessageRecord,
    ) -> Result<(), String> {
        let jobs_json =
            serde_json::to_string(&msg.recommended_jobs).unwrap_or_else(|_| "[]".to_string());
        let pinned_int = if msg.pinned { 1i64 } else { 0i64 };
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            if msg.pinned {
                tx.execute(
                    "UPDATE ai_chat_messages SET pinned = 0 WHERE user_id = ?1",
                    params![user_id],
                )?;
            }
            tx.execute(
                "INSERT INTO ai_chat_messages (
                    id, user_id, role, content, recommended_jobs_json, pinned, created_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    msg.id,
                    user_id,
                    msg.role,
                    msg.content,
                    jobs_json,
                    pinned_int,
                    msg.created_at
                ],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn set_chat_message_pinned(
        &self,
        user_id: &str,
        message_id: &str,
        pinned: bool,
    ) -> Result<Option<ChatMessageRecord>, String> {
        self.with_conn(|conn| {
            let tx = conn.unchecked_transaction()?;
            let exists: bool = tx
                .query_row(
                    "SELECT 1 FROM ai_chat_messages WHERE id = ?1 AND user_id = ?2",
                    params![message_id, user_id],
                    |_| Ok(true),
                )
                .optional()?
                .unwrap_or(false);

            if !exists {
                return Ok(None);
            }

            if pinned {
                tx.execute(
                    "UPDATE ai_chat_messages SET pinned = 0 WHERE user_id = ?1",
                    params![user_id],
                )?;
            }

            let pinned_int = if pinned { 1i64 } else { 0i64 };
            tx.execute(
                "UPDATE ai_chat_messages SET pinned = ?1 WHERE id = ?2 AND user_id = ?3",
                params![pinned_int, message_id, user_id],
            )?;

            let updated = tx
                .query_row(
                    "SELECT id, role, content, recommended_jobs_json, pinned, created_at
                     FROM ai_chat_messages
                     WHERE id = ?1 AND user_id = ?2",
                    params![message_id, user_id],
                    chat_message_from_row,
                )
                .optional()?;

            tx.commit()?;
            Ok(updated)
        })
    }

    pub fn clear_chat_messages(&self, user_id: &str) -> Result<(), String> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM ai_chat_messages WHERE user_id = ?1",
                params![user_id],
            )?;
            Ok(())
        })
    }
}

pub fn subscription_plan_name(plan_id: &str) -> &'static str {
    match plan_id {
        "pro_karier" => "Pro Karier",
        "pro_max" => "Pro Max",
        _ => "Gratis",
    }
}

fn payment_order_from_row(row: &Row<'_>) -> Result<PaymentOrderSummary, rusqlite::Error> {
    Ok(PaymentOrderSummary {
        id: row.get(0)?,
        plan_id: row.get(1)?,
        plan_name: row.get(2)?,
        billing_cycle: row.get(3)?,
        payment_method: row.get(4)?,
        payment_label: row.get(5)?,
        subtotal: row.get::<_, i64>(6)?.max(0) as u64,
        tax_ppn: row.get::<_, i64>(7)?.max(0) as u64,
        admin_fee: row.get::<_, i64>(8)?.max(0) as u64,
        total_amount: row.get::<_, i64>(9)?.max(0) as u64,
        va_or_code: row.get(10)?,
        qr_payload: row.get(11)?,
        status: row.get(12)?,
        created_at: row.get(13)?,
        expires_at: row.get(14)?,
        paid_at: row.get(15)?,
    })
}

fn chat_message_from_row(row: &Row<'_>) -> Result<ChatMessageRecord, rusqlite::Error> {
    let jobs_raw: String = row.get(3)?;
    let recommended_jobs: Vec<ChatRecommendedJob> =
        serde_json::from_str(&jobs_raw).unwrap_or_default();
    let pinned_int: i64 = row.get(4)?;
    Ok(ChatMessageRecord {
        id: row.get(0)?,
        role: row.get(1)?,
        content: row.get(2)?,
        recommended_jobs,
        pinned: pinned_int != 0,
        created_at: row.get(5)?,
    })
}

fn user_from_row(row: &Row<'_>) -> Result<UserRecord, rusqlite::Error> {
    let verified_int: i64 = row.get(4)?;
    Ok(UserRecord {
        id: row.get(0)?,
        email: row.get(1)?,
        name: row.get(2)?,
        password_hash: row.get(3)?,
        verified: verified_int != 0,
        created_at: row.get(5)?,
    })
}

fn company_from_row(row: &Row<'_>, offset: usize) -> Result<CompanyRecord, rusqlite::Error> {
    let socials_raw: String = row.get(offset + 9)?;
    let ats_raw: String = row.get(offset + 10)?;
    let socials: CompanySocials = serde_json::from_str(&socials_raw).unwrap_or_default();
    let ats_platforms: Vec<String> = serde_json::from_str(&ats_raw).unwrap_or_default();

    Ok(CompanyRecord {
        id: row.get(offset)?,
        name: row.get(offset + 1)?,
        city: row.get(offset + 2)?,
        region_id: row.get(offset + 3)?,
        sector: row.get(offset + 4)?,
        description: row.get(offset + 5)?,
        website_url: row.get(offset + 6)?,
        career_url: row.get(offset + 7)?,
        logo_url: row.get(offset + 8)?,
        socials,
        ats_platforms,
        updated_at: row.get(offset + 11)?,
        address: row.get(offset + 12)?,
        email: row.get(offset + 13)?,
        phone: row.get(offset + 14)?,
        company_size: row.get(offset + 15)?,
        industry: row.get(offset + 16)?,
    })
}

fn job_from_row(row: &Row<'_>, offset: usize) -> Result<JobRecord, rusqlite::Error> {
    let salary_min = row
        .get::<_, Option<i64>>(offset + 9)?
        .map(|v| v.max(0) as u64);
    let salary_max = row
        .get::<_, Option<i64>>(offset + 10)?
        .map(|v| v.max(0) as u64);
    let skills_raw: String = row.get(offset + 13)?;
    let majors_raw: String = row.get(offset + 14)?;
    let skills_required: Vec<String> = serde_json::from_str(&skills_raw).unwrap_or_default();
    let majors_preferred: Vec<String> = serde_json::from_str(&majors_raw).unwrap_or_default();
    let quota = row.get::<_, i64>(offset + 20)?.max(1) as u32;
    let applicant_count = row.get::<_, i64>(offset + 21)?.max(0) as u32;

    Ok(JobRecord {
        id: row.get(offset)?,
        title: row.get(offset + 1)?,
        company_id: row.get(offset + 2)?,
        city: row.get(offset + 3)?,
        region_id: row.get(offset + 4)?,
        education: row.get(offset + 5)?,
        experience: row.get(offset + 6)?,
        work_mode: row.get(offset + 7)?,
        employment_type: row.get(offset + 8)?,
        salary_min,
        salary_max,
        description: row.get(offset + 11)?,
        task: row.get(offset + 12)?,
        skills_required,
        majors_preferred,
        apply_url: row.get(offset + 15)?,
        source: row.get(offset + 16)?,
        posted_at: row.get(offset + 17)?,
        updated_at: row.get(offset + 18)?,
        expires_at: row.get(offset + 19)?,
        quota,
        applicant_count,
    })
}
