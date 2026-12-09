use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::db::Database;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FullProfile {
    pub roles: Vec<String>,
    pub regions: Vec<String>,
    pub skills: Vec<String>,
    pub experience: String,
    pub experience_years: Option<u32>,
    pub education: String,
    pub education_status: String,
    pub institution: String,
    pub major: String,
    pub semester_or_grad_year: String,
    pub gpa: String,
    pub work_modes: Vec<String>,
    pub employment_types: Vec<String>,
    pub certifications: Vec<String>,
    pub portfolio_url: String,
    pub bio: String,
    pub salary: Option<u64>,
    pub age: Option<u8>,
    pub gender: String,
    pub domicile_region: String,
    pub phone: String,
    pub cv_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionSummary {
    pub provider: String,
    pub base_url: String,
    pub model: String,
    pub key_hint: String,
    pub connected: bool,
    pub auth_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiPreset {
    pub id: String,
    pub label: String,
    pub base_url: String,
    pub default_model: String,
    pub models: Vec<String>,
    pub requires_key: bool,
    pub docs_url: String,
    pub help_text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub accounts: bool,
    #[serde(rename = "openrouterOAuth")]
    pub openrouter_oauth: bool,
    #[serde(rename = "openaiOAuth")]
    pub openai_oauth: bool,
    pub ai_configured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionSummary {
    pub plan_id: String,
    pub plan_name: String,
    pub billing_cycle: String,
    pub status: String,
    pub is_pro: bool,
    pub started_at: Option<String>,
    pub expires_at: Option<String>,
}

impl Default for SubscriptionSummary {
    fn default() -> Self {
        Self {
            plan_id: "free".to_string(),
            plan_name: "Gratis".to_string(),
            billing_cycle: "monthly".to_string(),
            status: "active".to_string(),
            is_pro: false,
            started_at: None,
            expires_at: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthUser {
    pub id: String,
    pub email: String,
    pub name: String,
    pub verified: bool,
    pub profile: Option<FullProfile>,
    pub saved_jobs: Vec<String>,
    pub ai_connection: Option<AiConnectionSummary>,
    pub subscription: SubscriptionSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionResponse {
    pub user: Option<AuthUser>,
    pub csrf: String,
    pub capabilities: Capabilities,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CompanySocials {
    pub linkedin: Option<String>,
    pub instagram: Option<String>,
    pub tiktok: Option<String>,
    pub x: Option<String>,
    pub youtube: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnrichedCompany {
    pub id: String,
    pub name: String,
    pub city: String,
    pub region_id: String,
    pub sector: String,
    pub description: String,
    pub logo_url: String,
    pub website_url: String,
    pub career_url: String,
    pub socials: CompanySocials,
    pub job_count: i64,
    pub address: String,
    pub email: String,
    pub phone: String,
    pub company_size: String,
    pub industry: String,
    pub applicant_total: u32,
    pub total_quota: u32,
    pub estimated_acceptance_rate: f64,
    pub acceptance_chance: u8,
    pub competition_level: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trends: Option<TrendsData>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnrichedJob {
    pub id: String,
    pub title: String,
    pub company_id: String,
    pub company_name: String,
    pub company_logo_url: String,
    pub company_sector: String,
    pub city: String,
    pub region_id: String,
    pub education: String,
    pub experience: String,
    pub work_mode: String,
    pub employment_type: String,
    pub salary: Option<[u64; 2]>,
    pub description: String,
    pub task: String,
    pub skills_required: Vec<String>,
    pub majors_preferred: Vec<String>,
    pub apply_url: String,
    pub source: String,
    pub posted_at: String,
    pub updated_at: String,
    pub expires_at: Option<String>,
    pub freshness_label: String,
    pub fit_score: u8,
    pub acceptance_chance: u8,
    pub competition_level: String,
    pub applicant_total: u32,
    pub estimated_acceptance_rate: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendPoint {
    pub label: String,
    pub applicants: u32,
    pub accepted_estimate: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendsData {
    pub daily: Vec<TrendPoint>,
    pub weekly: Vec<TrendPoint>,
    pub monthly: Vec<TrendPoint>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchBreakdown {
    pub overall: u8,
    pub skill_score: u8,
    pub education_score: u8,
    pub experience_score: u8,
    pub location_score: u8,
    pub salary_score: u8,
    pub matched_skills: Vec<String>,
    pub missing_skills: Vec<String>,
    pub major_match: bool,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobDetailResponse {
    pub job: EnrichedJob,
    pub company: EnrichedCompany,
    pub trends: TrendsData,
    pub match_breakdown: MatchBreakdown,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct JobsQuery {
    pub q: Option<String>,
    pub region_id: Option<String>,
    pub education: Option<String>,
    pub experience: Option<String>,
    pub work_mode: Option<String>,
    pub employment_type: Option<String>,
    pub sector: Option<String>,
    pub company_id: Option<String>,
    pub source: Option<String>,
    pub salary_min: Option<u64>,
    pub salary_max: Option<u64>,
    pub sort: Option<String>,
    pub page: Option<usize>,
    pub limit: Option<usize>,
    pub age: Option<u8>,
    pub gender: Option<String>,
    pub education_mode: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobsListResponse {
    pub jobs: Vec<EnrichedJob>,
    pub total: usize,
    pub page: usize,
    pub limit: usize,
    pub total_pages: usize,
    pub synced_at: Option<String>,
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompaniesResponse {
    pub companies: Vec<EnrichedCompany>,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanyDetailResponse {
    pub company: EnrichedCompany,
    pub jobs: Vec<EnrichedJob>,
    pub ats_platforms: Vec<String>,
    pub trends: TrendsData,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UserEventInput {
    pub event_type: String,
    pub job_id: Option<String>,
    pub query: Option<String>,
    pub region_id: Option<String>,
    pub sector: Option<String>,
    pub work_mode: Option<String>,
    pub skills: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedChip {
    pub label: String,
    pub kind: String,
    pub value: String,
    pub reason: String,
    pub score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecommendationResponse {
    pub jobs: Vec<EnrichedJob>,
    pub chips: Vec<SuggestedChip>,
    pub recent_searches: Vec<String>,
    pub personalized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchSuggestResponse {
    pub suggestions: Vec<SuggestedChip>,
    pub recent_searches: Vec<String>,
    pub popular_roles: Vec<String>,
    pub popular_skills: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRunRecord {
    pub id: i64,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub status: String,
    pub total_jobs: i64,
    pub total_companies: i64,
    pub sources: Vec<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatusResponse {
    pub running: bool,
    pub last_run: Option<SyncRunRecord>,
    pub total_jobs: i64,
    pub total_companies: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMatchResponse {
    pub summary: String,
    pub strengths: Vec<String>,
    pub gaps: Vec<String>,
    pub action_items: Vec<String>,
    pub cover_letter_draft: Option<String>,
    pub provider: String,
    pub model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCvResponse {
    pub profile: FullProfile,
    pub summary: String,
    pub extracted_skills: Vec<String>,
    pub provider: String,
    pub model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionPlanInfo {
    pub id: String,
    pub name: String,
    pub tagline: String,
    pub monthly_price: u64,
    pub yearly_price: u64,
    pub yearly_monthly_equivalent: u64,
    pub highlighted: bool,
    pub badge: String,
    pub features: Vec<String>,
    pub excluded: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentMethodInfo {
    pub id: String,
    pub category: String,
    pub label: String,
    pub subtitle: String,
    pub admin_fee: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentOrderSummary {
    pub id: String,
    pub plan_id: String,
    pub plan_name: String,
    pub billing_cycle: String,
    pub payment_method: String,
    pub payment_label: String,
    pub subtotal: u64,
    pub tax_ppn: u64,
    pub admin_fee: u64,
    pub total_amount: u64,
    pub va_or_code: String,
    pub qr_payload: String,
    pub status: String,
    pub created_at: String,
    pub expires_at: String,
    pub paid_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRecommendedJob {
    pub id: String,
    pub title: String,
    pub company_name: String,
    pub company_logo_url: String,
    pub city: String,
    pub acceptance_chance: u8,
    pub fit_score: u8,
    pub work_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageRecord {
    pub id: String,
    pub role: String,
    pub content: String,
    pub recommended_jobs: Vec<ChatRecommendedJob>,
    pub pinned: bool,
    pub created_at: String,
}

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Database>,
    pub http: reqwest::Client,
    pub root: PathBuf,
    pub data_dir: PathBuf,
    pub master_key: [u8; 32],
    pub region_tpt: HashMap<String, f64>,
    pub sync_running: Arc<AtomicBool>,
    pub port: u16,
    pub r_available: bool,
}

// Internal database record models shared across server modules.

#[derive(Debug, Clone)]
pub struct UserRecord {
    pub id: String,
    pub email: String,
    pub name: String,
    pub password_hash: String,
    pub verified: bool,
    pub created_at: String,
}

#[derive(Debug, Clone)]
pub struct SessionRecord {
    pub token: String,
    pub user_id: Option<String>,
    pub csrf: String,
    pub expires_at: i64,
    pub created_at: String,
}

#[derive(Debug, Clone)]
pub struct AiConnectionRecord {
    pub owner_key: String,
    pub provider: String,
    pub base_url: String,
    pub model: String,
    pub encrypted_key: String,
    pub key_hint: String,
    pub auth_mode: String,
    pub updated_at: String,
}

#[derive(Debug, Clone)]
pub struct PkceStateRecord {
    pub state_key: String,
    pub owner_key: String,
    pub code_verifier: String,
    pub callback_url: String,
    pub expires_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanyRecord {
    pub id: String,
    pub name: String,
    pub city: String,
    pub region_id: String,
    pub sector: String,
    pub description: String,
    pub website_url: String,
    pub career_url: String,
    pub logo_url: String,
    pub socials: CompanySocials,
    pub ats_platforms: Vec<String>,
    pub updated_at: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub company_size: String,
    #[serde(default)]
    pub industry: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobRecord {
    pub id: String,
    pub title: String,
    pub company_id: String,
    pub city: String,
    pub region_id: String,
    pub education: String,
    pub experience: String,
    pub work_mode: String,
    pub employment_type: String,
    pub salary_min: Option<u64>,
    pub salary_max: Option<u64>,
    pub description: String,
    pub task: String,
    pub skills_required: Vec<String>,
    pub majors_preferred: Vec<String>,
    pub apply_url: String,
    pub source: String,
    pub posted_at: String,
    pub updated_at: String,
    pub expires_at: Option<String>,
    pub quota: u32,
    pub applicant_count: u32,
}

#[derive(Debug, Clone)]
pub struct JobDailyActivity {
    pub job_id: String,
    pub day: String,
    pub views: u32,
    pub saves: u32,
    pub applies: u32,
}

#[derive(Debug, Clone)]
pub struct AffinityEntry {
    pub actor_id: String,
    pub dimension: String,
    pub item_key: String,
    pub weight: f64,
    pub updated_at: i64,
}

#[derive(Debug, Clone)]
pub struct LogoCacheEntry {
    pub company_id: String,
    pub content_type: String,
    pub bytes: Vec<u8>,
    pub fetched_at: i64,
}
