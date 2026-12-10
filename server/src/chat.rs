use std::collections::{HashMap, HashSet};
use std::time::Duration;

use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::auth::{extract_actor_ids, verify_csrf, ApiError};
use crate::learning;
use crate::models::{
    AppState, ChatMessageRecord, ChatRecommendedJob, CompanyRecord, EnrichedJob, FullProfile,
    JobRecord, JobsQuery, MatchBreakdown, SubscriptionSummary,
};
use crate::r_bridge::{
    build_enriched_job, compute_match_breakdown, edu_rank, estimate_chance_fast_with_context,
    ChanceContext,
};

const MAX_CHAT_MESSAGE_CHARS: usize = 1500;
const OFF_TOPIC_REPLY: &str = "Maaf, Gagi AI dikhususkan hanya untuk membantu seputar aplikasi TalentGage, pencarian lowongan Jawa Barat, evaluasi CV, latihan wawancara, kisaran UMK, dan analisis peluang diterima. Silakan ajukan pertanyaan yang berkaitan dengan rencana kariermu.";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStateResponse {
    pub locked: bool,
    pub subscription: SubscriptionSummary,
    pub messages: Vec<ChatMessageRecord>,
    pub pinned_message: Option<ChatMessageRecord>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSendPayload {
    pub message: String,
    #[serde(default)]
    pub mode: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSendResponse {
    pub user_message: ChatMessageRecord,
    pub assistant_message: ChatMessageRecord,
    pub pinned_message: Option<ChatMessageRecord>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPinPayload {
    #[serde(alias = "message_id")]
    pub message_id: String,
    pub pinned: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPinResponse {
    pub message: ChatMessageRecord,
    pub pinned_message: Option<ChatMessageRecord>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SmartAiSeekerPayload {
    pub query: Option<String>,
    pub region: Option<String>,
    pub education: Option<String>,
    pub work_mode: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartAiSeekerItem {
    pub job_id: String,
    pub title: String,
    pub company_id: String,
    pub company_name: String,
    pub logo_url: String,
    pub city: String,
    pub region_id: String,
    pub work_mode: String,
    pub employment_type: String,
    pub salary: Option<[u64; 2]>,
    pub fit_score: u8,
    pub acceptance_chance: u8,
    pub competition_level: String,
    pub applicant_total: u32,
    pub estimated_acceptance_rate: f64,
    pub reason: String,
    pub matched_skills: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartAiSeekerResponse {
    pub summary: String,
    pub profile_completeness: u8,
    pub used_llm: bool,
    pub provider_label: String,
    pub items: Vec<SmartAiSeekerItem>,
}

#[derive(Debug, Serialize)]
struct LlmChatMessage {
    role: String,
    content: String,
}

#[derive(Debug, Serialize)]
struct LlmChatRequest {
    model: String,
    messages: Vec<LlmChatMessage>,
    max_tokens: u32,
    temperature: f32,
}

#[derive(Debug, Deserialize)]
struct LlmChatResponse {
    #[serde(default)]
    choices: Vec<LlmChoice>,
}

#[derive(Debug, Deserialize)]
struct LlmChoice {
    message: Option<LlmChoiceMessage>,
}

#[derive(Debug, Deserialize)]
struct LlmChoiceMessage {
    content: Option<String>,
}

#[derive(Debug, Clone)]
struct RankedJobMatch {
    enriched: EnrichedJob,
    breakdown: MatchBreakdown,
    company_id: String,
    rank_score: f64,
    keyword_hits: usize,
}

#[derive(Debug, Default)]
struct QueryIntent {
    region_ids: Vec<String>,
    wants_remote: bool,
    wants_hybrid: bool,
    wants_onsite: bool,
    wants_intern: bool,
    wants_fulltime: bool,
    keywords: Vec<String>,
    asks_jobs: bool,
    asks_cv_review: bool,
    asks_interview: bool,
    asks_salary: bool,
}

fn sanitize_no_em_dash(text: &str) -> String {
    text.replace('\u{2014}', " - ")
        .replace('\u{2013}', " - ")
}

pub fn is_off_topic_query(message: &str) -> bool {
    let lower = message.trim().to_lowercase();
    if lower.is_empty() {
        return false;
    }

    let tokens: HashSet<&str> = lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|tok| !tok.is_empty())
        .collect();

    const CAREER_TOKEN_KEYWORDS: &[&str] = &[
        "cv", "hrd", "umk", "ump", "pkl", "pt", "s1", "d3", "smk", "sma", "bps", "tpt", "pro",
        "halo", "hai", "hi", "hii", "tes", "usaha", "bisnis",
    ];
    if CAREER_TOKEN_KEYWORDS.iter().any(|kw| tokens.contains(kw)) {
        return false;
    }

    const CAREER_SUBSTR_KEYWORDS: &[&str] = &[
        "lowongan",
        "loker",
        "kerja",
        "pekerjaan",
        "karier",
        "karir",
        "resume",
        "lamar",
        "lamaran",
        "wawancara",
        "interview",
        "gaji",
        "magang",
        "intern",
        "perusahaan",
        "pt ",
        "cv ",
        "startup",
        "bumn",
        "bisnis",
        "pembisnis",
        "pebisnis",
        "wirausaha",
        "entrepreneur",
        "skill",
        "keahlian",
        "jurusan",
        "pendidikan",
        "domisili",
        "jawa barat",
        "jabar",
        "bandung",
        "bekasi",
        "bogor",
        "depok",
        "karawang",
        "cikarang",
        "cirebon",
        "tasikmalaya",
        "garut",
        "sukabumi",
        "cianjur",
        "cimahi",
        "peluang",
        "persaingan",
        "talentgage",
        "gagi",
        "langganan",
        "profil",
        "portofolio",
        "remote",
        "hybrid",
        "onsite",
        "terima kasih",
        "bantu",
        "rekomendasi",
        "posisi",
    ];
    if CAREER_SUBSTR_KEYWORDS
        .iter()
        .any(|kw| lower.contains(kw))
    {
        return false;
    }

    const OFF_TOPIC_PATTERNS: &[&str] = &[
        "resep",
        "masak",
        "goreng",
        "crypto",
        "kripto",
        "bitcoin",
        "slot",
        "togel",
        "judol",
        "judi",
        "pacar",
        "cinta",
        "zodiak",
        "ramalan",
        "politik",
        "pemilu",
        "pr matematika",
        "tugas kuliah fisika",
        "puisi",
        "cerpen",
        "lirik lagu",
        "cheat game",
        "bola",
        "skor pertandingan",
        "cuaca besok",
    ];
    if OFF_TOPIC_PATTERNS.iter().any(|p| lower.contains(p)) {
        return true;
    }

    const OFF_TOPIC_VERBS: &[&str] = &[
        "buatkan cerita",
        "siapa presiden",
        "jelaskan sejarah",
        "hitung integral",
        "buatkan pantun",
        "tuliskan cerpen",
        "apa ibu kota",
        "siapa penemu",
    ];
    if OFF_TOPIC_VERBS.iter().any(|v| lower.contains(v)) {
        return true;
    }

    false
}

fn preview_messages() -> (Vec<ChatMessageRecord>, Option<ChatMessageRecord>) {
    let preview = ChatMessageRecord {
        id: "preview-gagi-welcome".to_string(),
        role: "assistant".to_string(),
        content: concat!(
            "Halo, saya Gagi AI. Aktifkan paket Pro Karier atau Pro Max untuk berkonsultasi ",
            "langsung soal strategi lamaran, evaluasi CV, latihan wawancara, serta pencarian ",
            "lowongan Jawa Barat lewat mode AI Seeker. Anda juga dapat menyematkan pesan penting ",
            "di sini sebagai ringkasan strategi pribadi."
        )
        .to_string(),
        recommended_jobs: Vec::new(),
        pinned: true,
        created_at: Utc::now().to_rfc3339(),
    };
    (vec![preview.clone()], Some(preview))
}

fn extract_query_intent(message: &str) -> QueryIntent {
    let lower = message.to_lowercase();
    let mut intent = QueryIntent::default();

    let region_aliases: &[(&[&str], &[&str])] = &[
        (&["bandung barat", "kbb", "padalarang", "lembang", "ngamprah"], &["3217"]),
        (&["kabupaten bandung", "kab bandung", "soreang", "rancaekek", "dayeuhkolot"], &["3204"]),
        (&["kota bandung", "bandung"], &["3273", "3204"]),
        (&["cimahi"], &["3277"]),
        (&["cikarang", "cibitung", "jababeka", "mm2100", "ejip", "kabupaten bekasi"], &["3216"]),
        (&["kota bekasi", "bekasi"], &["3275", "3216"]),
        (&["cibinong", "sentul", "citeureup", "cileungsi", "kabupaten bogor"], &["3201"]),
        (&["kota bogor", "bogor"], &["3271", "3201"]),
        (&["depok"], &["3276"]),
        (&["karawang"], &["3215"]),
        (&["purwakarta"], &["3214"]),
        (&["subang"], &["3213"]),
        (&["sumedang", "jatinangor"], &["3211"]),
        (&["garut"], &["3205"]),
        (&["tasikmalaya", "tasik"], &["3278", "3206"]),
        (&["sukabumi"], &["3272", "3202"]),
        (&["cianjur"], &["3203"]),
        (&["cirebon"], &["3274", "3209"]),
        (&["indramayu"], &["3212"]),
        (&["majalengka", "kertajati"], &["3210"]),
        (&["kuningan"], &["3208"]),
        (&["ciamis"], &["3207"]),
        (&["banjar"], &["3279"]),
        (&["pangandaran"], &["3218"]),
    ];

    let mut matched_region_words: HashSet<&str> = HashSet::new();
    for (aliases, ids) in region_aliases {
        for alias in *aliases {
            if lower.contains(alias) {
                for id in *ids {
                    if !intent.region_ids.iter().any(|r| r == id) {
                        intent.region_ids.push((*id).to_string());
                    }
                }
                for word in alias.split_whitespace() {
                    matched_region_words.insert(word);
                }
            }
        }
    }

    intent.wants_remote = lower.contains("remote") || lower.contains("wfa") || lower.contains("dari rumah");
    intent.wants_hybrid = lower.contains("hybrid");
    intent.wants_onsite = lower.contains("onsite") || lower.contains("on-site") || lower.contains("wfo");
    intent.wants_intern = lower.contains("magang") || lower.contains("intern") || lower.contains("pkl");
    intent.wants_fulltime = lower.contains("fulltime") || lower.contains("full-time") || lower.contains("penuh waktu");

    let cv_terms = ["cv", "resume", "portofolio", "peluang", "lolos", "cocok", "fit", "kekurangan", "evaluasi", "review"];
    intent.asks_cv_review = cv_terms.iter().any(|t| lower.contains(t));

    let interview_terms = ["wawancara", "interview", "hrd", "pertanyaan", "latihan", "star"];
    intent.asks_interview = interview_terms.iter().any(|t| lower.contains(t));

    let salary_terms = ["gaji", "umk", "ump", "kompensasi", "tunjangan", "nego"];
    intent.asks_salary = salary_terms.iter().any(|t| lower.contains(t));

    let job_terms = [
        "cari", "carikan", "lowongan", "loker", "kerja", "pekerjaan", "posisi", "rekomendasi",
        "magang", "intern", "remote", "hybrid", "onsite", "karier", "perusahaan", "lamar",
    ];
    intent.asks_jobs = !intent.region_ids.is_empty()
        || intent.wants_remote
        || intent.wants_hybrid
        || intent.wants_intern
        || job_terms.iter().any(|t| lower.contains(t));

    let stopwords: HashSet<&str> = [
        "yang", "dan", "atau", "di", "ke", "dari", "untuk", "dengan", "pada", "dalam", "ada",
        "apa", "bisa", "mau", "ingin", "saya", "aku", "kamu", "tolong", "dong", "nih", "ya",
        "cari", "carikan", "lowongan", "loker", "kerja", "pekerjaan", "posisi", "rekomendasi",
        "terbaik", "terbaru", "peluang", "besar", "cocok", "sesuai", "profil", "wilayah", "kota",
        "kabupaten", "jawa", "barat", "jabar", "sekitar", "daerah", "area", "bagaimana", "gimana",
        "tips", "strategi", "buat", "agar", "lebih", "tinggi", "tentang", "soal",
        "kerjaan", "karier", "perusahaan", "kira", "berapa", "apakah",
        "tes", "test", "hai", "hi", "hii", "halo", "hello", "helo", "oke", "ok", "iya",
        "bro", "min", "kak", "pagi", "siang", "sore", "malam", "makasih", "thanks",
        "terima", "kasih", "nih", "lah", "kok", "sih", "ga", "gak", "nggak", "tidak", "jadi",
    ]
    .into_iter()
    .collect();

    for raw in lower.split(|c: char| !c.is_alphanumeric() && c != '+' && c != '#') {
        let tok = raw.trim();
        if tok.len() < 2 {
            continue;
        }
        if stopwords.contains(tok) || matched_region_words.contains(tok) {
            continue;
        }
        if !intent.keywords.iter().any(|k| k == tok) {
            intent.keywords.push(tok.to_string());
        }
    }

    intent
}

fn contains_keyword(haystack: &str, kw: &str) -> bool {
    if kw.chars().count() <= 4 {
        haystack
            .split(|c: char| !c.is_alphanumeric() && c != '+' && c != '#')
            .any(|tok| tok == kw)
    } else {
        haystack.contains(kw)
    }
}

fn rank_matching_jobs(
    pairs: Vec<(JobRecord, CompanyRecord)>,
    profile: Option<&FullProfile>,
    region_tpt: &HashMap<String, f64>,
    intent: &QueryIntent,
) -> Vec<RankedJobMatch> {
    let mut ranked: Vec<RankedJobMatch> = pairs
        .into_iter()
        .map(|(job, company)| {
            let enriched = build_enriched_job(&job, &company, profile, region_tpt);
            let breakdown = compute_match_breakdown(&job, &company, profile, region_tpt);

            let title_lower = job.title.to_lowercase();
            let sector_lower = company.sector.to_lowercase();
            let company_lower = company.name.to_lowercase();
            let desc_lower = job.description.to_lowercase();
            let task_lower = job.task.to_lowercase();
            let skills_lower: Vec<String> = job
                .skills_required
                .iter()
                .map(|s| s.to_lowercase())
                .collect();
            let majors_lower: Vec<String> = job
                .majors_preferred
                .iter()
                .map(|m| m.to_lowercase())
                .collect();
            let work_mode_lower = job.work_mode.to_lowercase();
            let emp_type_lower = job.employment_type.to_lowercase();

            let mut score = (enriched.fit_score as f64) * 0.62
                + (enriched.acceptance_chance as f64) * 0.38;

            if !intent.region_ids.is_empty() {
                if intent.region_ids.iter().any(|r| r == &job.region_id) {
                    score += 36.0;
                } else if work_mode_lower.contains("remote") || work_mode_lower.contains("wfa") {
                    score += 8.0;
                } else {
                    score -= 12.0;
                }
            } else if let Some(prof) = profile {
                let dom = prof.domicile_region.trim();
                if (!dom.is_empty() && dom == job.region_id)
                    || prof.regions.iter().any(|r| r == &job.region_id)
                {
                    score += 10.0;
                }
            }

            if intent.wants_remote {
                if work_mode_lower.contains("remote") || work_mode_lower.contains("wfa") {
                    score += 28.0;
                } else {
                    score -= 6.0;
                }
            }
            if intent.wants_hybrid {
                if work_mode_lower.contains("hybrid") {
                    score += 24.0;
                }
            }
            if intent.wants_onsite {
                if work_mode_lower.contains("onsite")
                    || work_mode_lower.contains("on-site")
                    || work_mode_lower.contains("wfo")
                {
                    score += 20.0;
                }
            }
            if intent.wants_intern {
                if emp_type_lower.contains("magang")
                    || emp_type_lower.contains("intern")
                    || title_lower.contains("magang")
                    || title_lower.contains("intern")
                {
                    score += 30.0;
                } else {
                    score -= 8.0;
                }
            }
            if intent.wants_fulltime
                && (emp_type_lower.contains("full") || emp_type_lower.contains("penuh"))
            {
                score += 12.0;
            }

            let mut keyword_hits = 0usize;
            for kw in &intent.keywords {
                let mut hit = false;
                if contains_keyword(&title_lower, kw) {
                    score += 24.0;
                    hit = true;
                }
                if skills_lower.iter().any(|s| contains_keyword(s, kw)) {
                    score += 18.0;
                    hit = true;
                }
                if contains_keyword(&sector_lower, kw) || contains_keyword(&company_lower, kw) {
                    score += 14.0;
                    hit = true;
                }
                if majors_lower.iter().any(|m| contains_keyword(m, kw))
                    || contains_keyword(&desc_lower, kw)
                    || contains_keyword(&task_lower, kw)
                {
                    score += 7.0;
                    hit = true;
                }
                if hit {
                    keyword_hits += 1;
                }
            }

            if let Some(prof) = profile {
                if !prof.cv_text.trim().is_empty() {
                    let cv_lower = prof.cv_text.to_lowercase();
                    for sk in &skills_lower {
                        if !sk.is_empty() && cv_lower.contains(sk) {
                            score += 3.0;
                        }
                    }
                }
            }

            RankedJobMatch {
                company_id: company.id,
                enriched,
                breakdown,
                rank_score: score,
                keyword_hits,
            }
        })
        .collect();

    ranked.sort_by(|a, b| {
        b.rank_score
            .partial_cmp(&a.rank_score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.enriched.acceptance_chance.cmp(&a.enriched.acceptance_chance))
            .then_with(|| b.enriched.fit_score.cmp(&a.enriched.fit_score))
    });

    ranked
}

fn to_recommended_jobs(matches: &[RankedJobMatch], limit: usize) -> Vec<ChatRecommendedJob> {
    matches
        .iter()
        .take(limit)
        .map(|m| ChatRecommendedJob {
            id: m.enriched.id.clone(),
            title: m.enriched.title.clone(),
            company_name: m.enriched.company_name.clone(),
            company_logo_url: format!("/api/companies/{}/logo", m.company_id),
            city: m.enriched.city.clone(),
            acceptance_chance: m.enriched.acceptance_chance,
            fit_score: m.enriched.fit_score,
            work_mode: m.enriched.work_mode.clone(),
        })
        .collect()
}

fn summarize_profile_for_prompt(profile: Option<&FullProfile>) -> String {
    let Some(prof) = profile else {
        return "Profil pengguna belum dilengkapi.".to_string();
    };
    let mut parts = Vec::new();
    if !prof.roles.is_empty() {
        parts.push(format!("Target peran: {}", prof.roles.join(", ")));
    }
    if !prof.education.is_empty() || !prof.major.is_empty() {
        parts.push(format!(
            "Pendidikan: {} {}",
            prof.education.trim(),
            prof.major.trim()
        ));
    }
    if !prof.skills.is_empty() {
        parts.push(format!("Keterampilan: {}", prof.skills.join(", ")));
    }
    if !prof.experience.is_empty() {
        parts.push(format!("Pengalaman: {}", prof.experience.trim()));
    }
    if !prof.domicile_region.is_empty() {
        parts.push(format!("Kode domisili BPS: {}", prof.domicile_region.trim()));
    }
    if !prof.work_modes.is_empty() {
        parts.push(format!("Preferensi kerja: {}", prof.work_modes.join(", ")));
    }
    if let Some(age) = prof.age {
        parts.push(format!("Usia: {} tahun", age));
    }
    if !prof.gender.is_empty() {
        parts.push(format!("Gender: {}", prof.gender.trim()));
    }
    if !prof.cv_text.trim().is_empty() {
        let snippet: String = prof.cv_text.trim().chars().take(450).collect();
        parts.push(format!("Ringkasan CV: {}", snippet));
    }
    if parts.is_empty() {
        "Profil pengguna masih minimal.".to_string()
    } else {
        parts.join(" | ")
    }
}

fn format_jobs_context_for_prompt(matches: &[RankedJobMatch]) -> String {
    if matches.is_empty() {
        return "Belum ada lowongan yang dimuat di basis data.".to_string();
    }
    matches
        .iter()
        .take(3)
        .enumerate()
        .map(|(idx, m)| {
            let skills = if m.enriched.skills_required.is_empty() {
                "-".to_string()
            } else {
                m.enriched
                    .skills_required
                    .iter()
                    .take(5)
                    .cloned()
                    .collect::<Vec<_>>()
                    .join(", ")
            };
            format!(
                "{}. {} di {} ({}, {}): kecocokan {}%, peluang diterima {}%, keterampilan: {}",
                idx + 1,
                m.enriched.title,
                m.enriched.company_name,
                m.enriched.city,
                m.enriched.work_mode,
                m.enriched.fit_score,
                m.enriched.acceptance_chance,
                skills
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn build_system_prompt(
    mode_label: &str,
    profile: Option<&FullProfile>,
    top_matches: &[RankedJobMatch],
) -> String {
    format!(
        "Kamu adalah Gagi AI, asisten karier cerdas khusus aplikasi TalentGage dan pasar kerja Jawa Barat.\n\
         Mode aktif: {}.\n\
         Batasan topik (WAJIB):\n\
         - HANYA jawab pertanyaan yang relevan dengan fitur TalentGage serta perjalanan karier pencari kerja di Jawa Barat (lowongan, kecocokan profil, evaluasi CV, latihan wawancara, kisaran UMK/gaji, kesiapan wirausaha atau pindah jalur karier, analisis peluang diterima, dan strategi melamar).\n\
         - Jika pengguna hanya menyapa, sapa balik dengan hangat lalu tawarkan bantuan nyata seputar karier atau pencarian lowongan Jawa Barat.\n\
         - Jika pengguna bertanya hal di luar topik karier atau TalentGage (resep masakan, hiburan, politik, kripto/judi, skor olahraga, atau tugas non-karier), tolak dengan sopan lalu arahkan kembali ke topik karier dan TalentGage.\n\
         Aturan penulisan:\n\
         - Jawab secara alami, cerdas, langsung menanggapi pertanyaan pengguna dalam Bahasa Indonesia yang ringkas dan membantu (maksimal 3 paragraf pendek atau poin jelas).\n\
         - DILARANG keras menggunakan tanda em-dash (\u{2014}) atau en-dash (\u{2013}). Gunakan koma, titik, atau titik dua.\n\
         - Rujuk lowongan nyata di bawah ini hanya bila relevan dengan pertanyaan pengguna.\n\
         Ringkasan profil pengguna: {}\n\
         Lowongan teratas yang cocok:\n{}",
        mode_label,
        summarize_profile_for_prompt(profile),
        format_jobs_context_for_prompt(top_matches)
    )
}

async fn try_connected_ai_hub(
    state: &AppState,
    user_id: &str,
    mode: &str,
    user_message: &str,
    profile: Option<&FullProfile>,
    top_matches: &[RankedJobMatch],
    history: &[ChatMessageRecord],
) -> Option<String> {
    let owner_key = format!("user:{}", user_id);
    let creds = crate::ai::resolve_ai_credentials(state, &owner_key)?;

    let endpoint = format!("{}/chat/completions", creds.base_url.trim_end_matches('/'));
    let mode_label = if mode == "seeker" {
        "AI Seeker (fokus kurasi lowongan Jawa Barat, kecocokan, peluang diterima, dan langkah melamar)"
    } else {
        "Asisten Karier Gagi AI (konsultasi karier, CV, kesiapan karier, peluang kerja Jawa Barat, dan wawancara)"
    };

    let system_prompt = build_system_prompt(mode_label, profile, top_matches);

    let mut llm_messages = vec![LlmChatMessage {
        role: "system".to_string(),
        content: system_prompt,
    }];

    for msg in history.iter().rev().take(4).collect::<Vec<_>>().into_iter().rev() {
        if msg.role == "user" || msg.role == "assistant" {
            let trimmed: String = msg.content.trim().chars().take(600).collect();
            if !trimmed.is_empty() {
                llm_messages.push(LlmChatMessage {
                    role: msg.role.clone(),
                    content: trimmed,
                });
            }
        }
    }

    llm_messages.push(LlmChatMessage {
        role: "user".to_string(),
        content: user_message.to_string(),
    });

    let payload = LlmChatRequest {
        model: creds.model,
        messages: llm_messages,
        max_tokens: 1200,
        temperature: 0.4,
    };

    let mut req = state
        .http
        .post(&endpoint)
        .timeout(Duration::from_secs(30))
        .json(&payload);

    if !creds.api_key.trim().is_empty() {
        req = req.bearer_auth(creds.api_key.trim());
    }
    if creds.provider == "openrouter" {
        req = req
            .header("HTTP-Referer", format!("http://127.0.0.1:{}", state.port))
            .header("X-Title", "TalentGage");
    }

    let resp = req.send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }

    let parsed: LlmChatResponse = resp.json().await.ok()?;
    let raw = parsed
        .choices
        .into_iter()
        .filter_map(|c| c.message.and_then(|m| m.content))
        .find(|s| !s.trim().is_empty())?;

    Some(sanitize_no_em_dash(raw.trim()))
}

fn build_builtin_gagi_response(
    mode: &str,
    user_message: &str,
    profile: Option<&FullProfile>,
    intent: &QueryIntent,
    matches: &[RankedJobMatch],
) -> String {
    let top3: Vec<&RankedJobMatch> = matches.iter().take(3).collect();

    if mode == "seeker" {
        if top3.is_empty() {
            return "Saat ini belum ada lowongan aktif di basis data lokal untuk dicocokkan. Jalankan sinkronisasi lowongan terlebih dahulu agar AI Seeker dapat merekomendasikan posisi di Jawa Barat.".to_string();
        }

        let mut lines = Vec::new();
        let focus = if !intent.keywords.is_empty() {
            format!("kata kunci {}", intent.keywords.join(", "))
        } else if let Some(prof) = profile.filter(|p| !p.roles.is_empty()) {
            format!("profil target {}", prof.roles.join(", "))
        } else {
            "profil Anda saat ini".to_string()
        };

        lines.push(format!(
            "Berikut 3 rekomendasi lowongan Jawa Barat paling relevan berdasarkan {}:",
            focus
        ));

        for (idx, m) in top3.iter().enumerate() {
            let reason = m
                .breakdown
                .reasons
                .first()
                .cloned()
                .unwrap_or_else(|| "Kesesuaian lokasi dan kualifikasi posisi terjaga.".to_string());
            lines.push(format!(
                "{}. {} di {} ({}, {}): kecocokan {}%, peluang diterima {}%. {}",
                idx + 1,
                m.enriched.title,
                m.enriched.company_name,
                m.enriched.city,
                m.enriched.work_mode,
                m.enriched.fit_score,
                m.enriched.acceptance_chance,
                reason
            ));
        }

        if let Some(best) = top3.first() {
            if !best.breakdown.missing_skills.is_empty() {
                let gaps: Vec<String> = best.breakdown.missing_skills.iter().take(3).cloned().collect();
                lines.push(format!(
                    "Langkah prioritas: lamar posisi dengan peluang tertinggi lebih dulu, lalu tonjolkan pengalaman terkait {} pada ringkasan CV Anda.",
                    gaps.join(", ")
                ));
            } else {
                lines.push(
                    "Langkah prioritas: kirim lamaran ke posisi dengan peluang tertinggi terlebih dahulu dan sesuaikan ringkasan CV dengan deskripsi tugas utama."
                        .to_string(),
                );
            }
        }

        return sanitize_no_em_dash(&lines.join("\n\n"));
    }

    if intent.asks_interview {
        let target_role = top3
            .first()
            .map(|m| format!("{} di {}", m.enriched.title, m.enriched.company_name))
            .or_else(|| {
                profile
                    .and_then(|p| p.roles.first())
                    .map(|r| r.trim().to_string())
                    .filter(|r| !r.is_empty())
            })
            .unwrap_or_else(|| "posisi target Anda".to_string());

        let focus_skill = top3
            .first()
            .and_then(|m| m.enriched.skills_required.first().cloned())
            .or_else(|| profile.and_then(|p| p.skills.first().cloned()))
            .unwrap_or_else(|| "pemecahan masalah kerja".to_string());

        return sanitize_no_em_dash(&format!(
            "Simulasi latihan wawancara untuk {}:\n\n\
             1. Ceritakan proyek atau tugas paling menantang yang pernah Anda selesaikan terkait {}.\n\
             2. Bagaimana cara Anda memprioritaskan pekerjaan saat tenggat waktu bersamaan dan sumber daya terbatas?\n\
             3. Mengapa Anda tertarik berkarier di sektor ini dan kontribusi apa yang dapat Anda bawa dalam 90 hari pertama?\n\n\
             Tips menjawab: gunakan pola Situasi, Tugas, Aksi, dan Hasil dengan angka atau capaian yang terukur.",
            target_role, focus_skill
        ));
    }

    if intent.asks_cv_review {
        let mut strengths = Vec::new();
        let mut improvements = Vec::new();

        if let Some(prof) = profile {
            if !prof.skills.is_empty() {
                strengths.push(format!(
                    "Daftar keterampilan sudah tercatat ({}).",
                    prof.skills.iter().take(5).cloned().collect::<Vec<_>>().join(", ")
                ));
            } else {
                improvements.push("Tambahkan minimal 5 keterampilan teknis dan nonteknis utama pada profil.".to_string());
            }
            if !prof.major.trim().is_empty() || !prof.education.trim().is_empty() {
                strengths.push(format!(
                    "Latar pendidikan {} {} membantu penyaringan awal posisi.",
                    prof.education.trim(),
                    prof.major.trim()
                ));
            } else {
                improvements.push("Lengkapi jenjang pendidikan dan jurusan agar skor kecocokan lebih akurat.".to_string());
            }
            if prof.cv_text.trim().is_empty() {
                improvements.push("Unggah atau tempel teks CV di halaman Profil agar analisis kata kunci dan peluang diterima bekerja maksimal.".to_string());
            }
        } else {
            improvements.push("Lengkapi profil karier Anda (keahlian, pendidikan, domisili Jawa Barat, dan teks CV) agar peluang diterima dapat dihitung lebih tepat.".to_string());
        }

        if let Some(best) = top3.first() {
            if !best.breakdown.missing_skills.is_empty() {
                improvements.push(format!(
                    "Untuk mendekati syarat posisi seperti {}, perkuat bukti proyek pada: {}.",
                    best.enriched.title,
                    best.breakdown.missing_skills.iter().take(3).cloned().collect::<Vec<_>>().join(", ")
                ));
            }
            strengths.push(format!(
                "Pada posisi contoh {} ({}), estimasi kecocokan Anda {}% dengan peluang diterima {}%.",
                best.enriched.title, best.enriched.city, best.enriched.fit_score, best.enriched.acceptance_chance
            ));
        }

        let mut blocks = vec!["Ringkasan evaluasi CV dan peluang lamaran Anda:".to_string()];
        if !strengths.is_empty() {
            blocks.push(format!("Poin kuat: {}", strengths.join(" ")));
        }
        if !improvements.is_empty() {
            blocks.push(format!("Saran perbaikan cepat: {}", improvements.join(" ")));
        }
        return sanitize_no_em_dash(&blocks.join("\n\n"));
    }

    if intent.asks_salary {
        let mut msg = String::from(
            "Untuk negosiasi gaji di Jawa Barat, perhatikan perbedaan UMK antarwilayah (misalnya Bekasi, Karawang, dan Depok umumnya lebih tinggi dibanding wilayah Priangan Timur) serta skala perusahaan.\n\n",
        );
        if let Some(best) = top3.first() {
            if let Some([min_s, max_s]) = best.enriched.salary {
                msg.push_str(&format!(
                    "Sebagai acuan nyata di katalog saat ini, posisi {} di {} ({}) mencantumkan kisaran Rp{} sampai Rp{}.\n\n",
                    best.enriched.title, best.enriched.company_name, best.enriched.city, min_s, max_s
                ));
            }
        }
        msg.push_str("Tips: siapkan rentang ekspektasi realistis yang didukung portofolio hasil kerja agar posisi tawar tetap kuat.");
        return sanitize_no_em_dash(&msg);
    }

    if intent.asks_jobs && !top3.is_empty() {
        let mut lines = vec!["Saya menemukan beberapa opsi lowongan di Jawa Barat yang patut Anda pertimbangkan:".to_string()];
        for (idx, m) in top3.iter().enumerate() {
            lines.push(format!(
                "{}. {} di {} ({}, {}): kecocokan {}%, peluang diterima {}%.",
                idx + 1,
                m.enriched.title,
                m.enriched.company_name,
                m.enriched.city,
                m.enriched.work_mode,
                m.enriched.fit_score,
                m.enriched.acceptance_chance
            ));
        }
        lines.push("Jika ingin penyaringan lebih spesifik (misalnya hanya remote, magang, atau kota tertentu), sebutkan langsung di pesan berikutnya atau aktifkan mode AI Seeker.".to_string());
        return sanitize_no_em_dash(&lines.join("\n\n"));
    }

    let normalized_greeting = user_message.trim().to_lowercase();
    let clean_tok = normalized_greeting.trim_matches(|c: char| !c.is_alphanumeric());
    if matches!(
        clean_tok,
        "tes" | "test" | "hai" | "hi" | "hii" | "halo" | "hello" | "helo" | "pagi" | "siang" | "sore" | "malam" | "1" | "2"
    ) {
        return sanitize_no_em_dash(
            "Halo! Saya Gagi AI, asisten karier TalentGage. Ceritakan target posisi, wilayah Jawa Barat yang diminati, atau tempel draf CV Anda supaya saya bantu evaluasi peluang diterima dan strategi lamarnya.",
        );
    }

    if ["bisnis", "pebisnis", "pembisnis", "wirausaha", "entrepreneur", "usaha"]
        .iter()
        .any(|kw| normalized_greeting.contains(kw))
    {
        return sanitize_no_em_dash(
            "Peluang menjadi pebisnis sangat terbuka apabila disiapkan secara bertahap. Langkah paling aman di Jawa Barat ialah membangun keahlian komersial (penjualan, pemasaran digital, operasional, atau analisis data), memperluas jejaring industri, serta menyiapkan tabungan modal sambil bekerja pada peran yang dekat dengan bidang usaha incaranmu.\n\nTips: gunakan Smart AI Seeker pada halaman Lowongan untuk mencari posisi pengembangan bisnis, pemasaran, atau operasional di perusahaan Jawa Barat sebagai batu loncatan pengalamanmu.",
        );
    }

    let profile_hint = match profile {
        Some(prof) if !prof.skills.is_empty() => format!(
            "Dengan bekal keahlian {}, fokuskan lamaran pada 3 sampai 5 posisi yang paling selaras daripada melamar acak.",
            prof.skills.iter().take(4).cloned().collect::<Vec<_>>().join(", ")
        ),
        _ => "Lengkapi keahlian, domisili, dan target peran pada halaman Profil agar saran saya lebih terarah ke kondisi Anda.".to_string(),
    };

    let clean_preview: String = user_message.trim().chars().take(90).collect();
    sanitize_no_em_dash(&format!(
        "Terima kasih atas pertanyaannya terkait \"{}\". {}\n\nAnda dapat meminta saya untuk: (1) mencari lowongan paling cocok lewat mode AI Seeker, (2) mengaudit kekurangan CV terhadap posisi target, atau (3) menyusun latihan pertanyaan wawancara.",
        clean_preview, profile_hint
    ))
}

pub async fn messages_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;

    let Some(uid) = user_id else {
        let (messages, pinned_message) = preview_messages();
        return Ok((
            StatusCode::OK,
            Json(ChatStateResponse {
                locked: true,
                subscription: SubscriptionSummary::default(),
                messages,
                pinned_message,
            }),
        ));
    };

    let subscription = state
        .db
        .get_subscription(&uid)
        .map_err(|_| ApiError::internal("Status langganan tidak dapat dimuat saat ini."))?;

    if !subscription.is_pro {
        let (messages, pinned_message) = preview_messages();
        return Ok((
            StatusCode::OK,
            Json(ChatStateResponse {
                locked: true,
                subscription,
                messages,
                pinned_message,
            }),
        ));
    }

    let messages = state
        .db
        .list_chat_messages(&uid, 50)
        .map_err(|_| ApiError::internal("Riwayat percakapan tidak dapat dimuat saat ini."))?;
    let pinned_message = messages.iter().rfind(|m| m.pinned).cloned();

    Ok((
        StatusCode::OK,
        Json(ChatStateResponse {
            locked: false,
            subscription,
            messages,
            pinned_message,
        }),
    ))
}

pub async fn send_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ChatSendPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk terlebih dahulu untuk menggunakan Gagi AI.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let subscription = state
        .db
        .get_subscription(&uid)
        .map_err(|_| ApiError::internal("Status langganan tidak dapat diperiksa saat ini."))?;

    if !subscription.is_pro {
        return Err(ApiError::new(
            StatusCode::PAYMENT_REQUIRED,
            "SUBSCRIPTION_REQUIRED",
            "Aktifkan paket Pro Karier atau Pro Max untuk mulai mengobrol dengan Gagi AI.",
        ));
    }

    let clean_message = payload.message.trim();
    if clean_message.is_empty() {
        return Err(ApiError::bad_request("Pesan tidak boleh kosong."));
    }
    if clean_message.chars().count() > MAX_CHAT_MESSAGE_CHARS {
        return Err(ApiError::bad_request(
            "Pesan terlalu panjang. Maksimal 1500 karakter.",
        ));
    }
    if clean_message
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\r' && c != '\t')
    {
        return Err(ApiError::bad_request(
            "Pesan mengandung karakter yang tidak didukung.",
        ));
    }

    let mode = if payload.mode.trim().eq_ignore_ascii_case("seeker") {
        "seeker"
    } else {
        "assistant"
    };

    let history = state.db.list_chat_messages(&uid, 8).unwrap_or_default();

    let user_message = ChatMessageRecord {
        id: format!("msg-{}", Uuid::new_v4()),
        role: "user".to_string(),
        content: clean_message.to_string(),
        recommended_jobs: Vec::new(),
        pinned: false,
        created_at: Utc::now().to_rfc3339(),
    };

    state
        .db
        .insert_chat_message(&uid, &user_message)
        .map_err(|_| ApiError::internal("Pesan pengguna belum dapat disimpan."))?;

    let off_topic = is_off_topic_query(clean_message);
    let (recommended_jobs, assistant_text) = if off_topic {
        (Vec::new(), OFF_TOPIC_REPLY.to_string())
    } else {
        let profile = state.db.get_profile(&uid).ok().flatten();
        let job_pairs = state
            .db
            .list_jobs(&JobsQuery::default())
            .map_err(|_| ApiError::internal("Katalog lowongan tidak dapat dimuat saat ini."))?;

        let intent = extract_query_intent(clean_message);
        let ranked = rank_matching_jobs(job_pairs, profile.as_ref(), &state.region_tpt, &intent);

        let should_attach_jobs = mode == "seeker"
            || intent.asks_jobs
            || ranked.first().is_some_and(|m| m.keyword_hits > 0);
        let recommended_jobs = if should_attach_jobs {
            to_recommended_jobs(&ranked, 3)
        } else {
            Vec::new()
        };

        let assistant_text = match try_connected_ai_hub(
            &state,
            &uid,
            mode,
            clean_message,
            profile.as_ref(),
            &ranked,
            &history,
        )
        .await
        {
            Some(text) => text,
            None => build_builtin_gagi_response(
                mode,
                clean_message,
                profile.as_ref(),
                &intent,
                &ranked,
            ),
        };

        (recommended_jobs, assistant_text)
    };

    let assistant_message = ChatMessageRecord {
        id: format!("msg-{}", Uuid::new_v4()),
        role: "assistant".to_string(),
        content: sanitize_no_em_dash(&assistant_text),
        recommended_jobs,
        pinned: false,
        created_at: Utc::now().to_rfc3339(),
    };

    state
        .db
        .insert_chat_message(&uid, &assistant_message)
        .map_err(|_| ApiError::internal("Balasan Gagi AI belum dapat disimpan."))?;

    let all_recent = state.db.list_chat_messages(&uid, 100).unwrap_or_default();
    let pinned_message = all_recent.into_iter().rfind(|m| m.pinned);

    Ok((
        StatusCode::OK,
        Json(ChatSendResponse {
            user_message,
            assistant_message,
            pinned_message,
        }),
    ))
}

pub async fn pin_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ChatPinPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk terlebih dahulu untuk menyematkan pesan.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let subscription = state
        .db
        .get_subscription(&uid)
        .map_err(|_| ApiError::internal("Status langganan tidak dapat diperiksa saat ini."))?;

    if !subscription.is_pro {
        return Err(ApiError::new(
            StatusCode::PAYMENT_REQUIRED,
            "SUBSCRIPTION_REQUIRED",
            "Aktifkan paket Pro Karier atau Pro Max untuk menyematkan pesan Gagi AI.",
        ));
    }

    let msg_id = payload.message_id.trim();
    if msg_id.is_empty() || msg_id.len() > 128 || msg_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Identitas pesan tidak valid."));
    }

    let Some(updated) = state
        .db
        .set_chat_message_pinned(&uid, msg_id, payload.pinned)
        .map_err(|_| ApiError::internal("Status sematan pesan belum dapat diperbarui."))?
    else {
        return Err(ApiError::not_found("Pesan tidak ditemukan."));
    };

    let pinned_message = if updated.pinned {
        Some(updated.clone())
    } else {
        state
            .db
            .list_chat_messages(&uid, 100)
            .ok()
            .and_then(|msgs| msgs.into_iter().rfind(|m| m.pinned))
    };

    Ok((
        StatusCode::OK,
        Json(ChatPinResponse {
            message: updated,
            pinned_message,
        }),
    ))
}

pub async fn clear_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk terlebih dahulu untuk menghapus riwayat percakapan.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    state
        .db
        .clear_chat_messages(&uid)
        .map_err(|_| ApiError::internal("Riwayat percakapan belum dapat dihapus."))?;

    Ok((StatusCode::OK, Json(serde_json::json!({ "ok": true }))))
}

fn compute_profile_completeness(profile: Option<&FullProfile>) -> u8 {
    let Some(p) = profile else {
        return 0;
    };
    let mut score: u16 = 0;
    if !p.roles.is_empty() {
        score += 12;
    }
    if !p.skills.is_empty() {
        score += 15;
    }
    if !p.education.trim().is_empty() {
        score += 10;
    }
    if !p.major.trim().is_empty() {
        score += 8;
    }
    if !p.experience.trim().is_empty() || p.experience_years.is_some() {
        score += 10;
    }
    if !p.domicile_region.trim().is_empty() {
        score += 10;
    }
    if !p.regions.is_empty() {
        score += 8;
    }
    if !p.work_modes.is_empty() {
        score += 7;
    }
    if p.salary.is_some() {
        score += 5;
    }
    if !p.cv_text.trim().is_empty() {
        score += 15;
    }
    score.min(100) as u8
}

fn format_rupiah_dotted(amount: u64) -> String {
    let s = amount.to_string();
    let mut out = String::with_capacity(s.len() + s.len() / 3);
    for (idx, ch) in s.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    out.chars().rev().collect()
}

fn build_seeker_item_reason(m: &RankedJobMatch) -> String {
    let skill_part = if !m.breakdown.matched_skills.is_empty() {
        let joined = m
            .breakdown
            .matched_skills
            .iter()
            .take(3)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ");
        format!("Cocok pada keahlian {}", joined)
    } else {
        format!("Posisi {} selaras dengan profil", m.enriched.title)
    };

    let salary_part = match m.enriched.salary {
        Some([min_s, max_s]) if min_s > 0 && max_s >= min_s => format!(
            " dengan kisaran gaji Rp{} sampai Rp{}",
            format_rupiah_dotted(min_s),
            format_rupiah_dotted(max_s)
        ),
        _ => String::new(),
    };

    let raw = format!(
        "{} di {}{}, dengan peluang diterima {}% (persaingan {}).",
        skill_part,
        m.enriched.city,
        salary_part,
        m.enriched.acceptance_chance,
        m.enriched.competition_level.to_lowercase()
    );
    sanitize_no_em_dash(&raw)
}

async fn try_seeker_summary_llm(
    state: &AppState,
    user_id: &str,
    query_text: &str,
    profile: Option<&FullProfile>,
    top_matches: &[RankedJobMatch],
) -> Option<(String, String)> {
    if top_matches.is_empty() {
        return None;
    }
    if !query_text.trim().is_empty() && is_off_topic_query(query_text) {
        return None;
    }
    let owner_key = format!("user:{}", user_id);
    let creds = crate::ai::resolve_ai_credentials(state, &owner_key)?;

    let endpoint = format!("{}/chat/completions", creds.base_url.trim_end_matches('/'));
    let system_prompt = format!(
        "Kamu adalah Smart AI Seeker di aplikasi TalentGage untuk pencari kerja Jawa Barat.\n\
         Tugas: tulis tepat 2 kalimat ringkas dalam Bahasa Indonesia natural yang merangkum kecocokan lowongan terbaik berikut dan langkah melamar paling prioritas.\n\
         Aturan: hanya bahas lowongan dan kesiapan karier Jawa Barat, tolak permintaan di luar karier, dan DILARANG memakai tanda em-dash (\u{2014}) atau en-dash (\u{2013}).\n\
         Profil: {}\n\
         Lowongan teratas:\n{}",
        summarize_profile_for_prompt(profile),
        format_jobs_context_for_prompt(top_matches)
    );
    let user_prompt = if query_text.trim().is_empty() {
        "Susun ringkasan rekomendasi lowongan paling relevan untuk profil saya saat ini.".to_string()
    } else {
        format!("Fokus pencarian: {}", query_text.trim())
    };

    let payload = LlmChatRequest {
        model: creds.model.clone(),
        messages: vec![
            LlmChatMessage {
                role: "system".to_string(),
                content: system_prompt,
            },
            LlmChatMessage {
                role: "user".to_string(),
                content: user_prompt,
            },
        ],
        max_tokens: 600,
        temperature: 0.3,
    };

    let mut req = state
        .http
        .post(&endpoint)
        .timeout(Duration::from_secs(22))
        .json(&payload);
    if !creds.api_key.trim().is_empty() {
        req = req.bearer_auth(creds.api_key.trim());
    }
    if creds.provider == "openrouter" {
        req = req
            .header("HTTP-Referer", format!("http://127.0.0.1:{}", state.port))
            .header("X-Title", "TalentGage");
    }

    let resp = req.send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let parsed: LlmChatResponse = resp.json().await.ok()?;
    let raw = parsed
        .choices
        .into_iter()
        .filter_map(|c| c.message.and_then(|m| m.content))
        .find(|s| !s.trim().is_empty())?;
    Some((
        sanitize_no_em_dash(raw.trim()),
        "Smart AI Seeker aktif".to_string(),
    ))
}

fn build_deterministic_seeker_summary(
    items: &[SmartAiSeekerItem],
    profile_completeness: u8,
) -> String {
    let Some(top) = items.first() else {
        return "Belum ada lowongan aktif yang cocok di katalog saat ini. Jalankan sinkronisasi lowongan atau longgarkan filter pencarian untuk melihat peluang kerja Jawa Barat.".to_string();
    };
    let second_sentence = if profile_completeness < 70 {
        format!(
            "Kelengkapan profil kamu saat ini {}%, lengkapi keterampilan dan teks CV agar skor kecocokan serta peluang diterima makin presisi.",
            profile_completeness
        )
    } else {
        format!(
            "Prioritaskan lamaran ke {} pilihan teratas yang selaras dengan profilmu (kelengkapan {}%) dan sesuaikan ringkasan CV dengan kebutuhan posisi.",
            items.len().min(3),
            profile_completeness
        )
    };
    sanitize_no_em_dash(&format!(
        "Smart AI Seeker memprioritaskan {} di {} ({}) dengan kecocokan {}% dan peluang diterima {}%. {}",
        top.title,
        top.company_name,
        top.city,
        top.fit_score,
        top.acceptance_chance,
        second_sentence
    ))
}

pub async fn smart_ai_seeker_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<SmartAiSeekerPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk terlebih dahulu untuk menggunakan Smart AI Seeker.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let subscription = state
        .db
        .get_subscription(&uid)
        .map_err(|_| ApiError::internal("Status langganan tidak dapat diperiksa saat ini."))?;

    if !subscription.is_pro {
        return Err(ApiError::new(
            StatusCode::PAYMENT_REQUIRED,
            "SUBSCRIPTION_REQUIRED",
            "Fitur Smart AI Seeker tersedia untuk pelanggan Pro Karier atau Pro Max.",
        ));
    }

    let query_text = payload.query.as_deref().unwrap_or("").trim().to_string();
    let region_filter = payload.region.as_deref().unwrap_or("").trim().to_string();
    let edu_filter = payload.education.as_deref().unwrap_or("").trim().to_string();
    let wm_filter = payload.work_mode.as_deref().unwrap_or("").trim().to_string();
    let limit = payload.limit.unwrap_or(5).clamp(1, 8);

    let profile = state.db.get_profile(&uid).ok().flatten();
    let owner_actor = format!("user:{}", uid);
    let affinity = state.db.get_affinity(&owner_actor).unwrap_or_default();
    let dismissed: HashSet<String> = state
        .db
        .get_dismissed_jobs(&owner_actor)
        .unwrap_or_default()
        .into_iter()
        .collect();

    let all_pairs = state
        .db
        .list_jobs(&JobsQuery::default())
        .map_err(|_| ApiError::internal("Katalog lowongan tidak dapat dimuat saat ini."))?;
    let active_pairs: Vec<(JobRecord, CompanyRecord)> = all_pairs
        .into_iter()
        .filter(|(job, _)| !dismissed.contains(&job.id))
        .collect();

    let pair_lookup: HashMap<String, (JobRecord, CompanyRecord)> = active_pairs
        .iter()
        .map(|(j, c)| (j.id.clone(), (j.clone(), c.clone())))
        .collect();

    let mut intent = extract_query_intent(&query_text);
    intent.asks_jobs = true;

    if !region_filter.is_empty() && !region_filter.eq_ignore_ascii_case("semua") {
        let reg_intent = extract_query_intent(&region_filter);
        for rid in reg_intent.region_ids {
            if !intent.region_ids.iter().any(|existing| existing == &rid) {
                intent.region_ids.push(rid);
            }
        }
        if region_filter.len() == 4 && region_filter.chars().all(|c| c.is_ascii_digit()) {
            if !intent
                .region_ids
                .iter()
                .any(|existing| existing == &region_filter)
            {
                intent.region_ids.push(region_filter.clone());
            }
        }
    } else if intent.region_ids.is_empty() {
        if let Some(ref prof) = profile {
            let dom = prof.domicile_region.trim();
            if !dom.is_empty() {
                intent.region_ids.push(dom.to_string());
            }
            for r in &prof.regions {
                let rt = r.trim();
                if !rt.is_empty() && !intent.region_ids.iter().any(|x| x == rt) {
                    intent.region_ids.push(rt.to_string());
                }
            }
        }
    }

    if !wm_filter.is_empty() && !wm_filter.eq_ignore_ascii_case("semua") {
        let wm_lower = wm_filter.to_lowercase();
        if wm_lower.contains("remote") || wm_lower.contains("wfa") {
            intent.wants_remote = true;
        }
        if wm_lower.contains("hybrid") {
            intent.wants_hybrid = true;
        }
        if wm_lower.contains("onsite") || wm_lower.contains("on-site") || wm_lower.contains("wfo") {
            intent.wants_onsite = true;
        }
    } else if !intent.wants_remote && !intent.wants_hybrid && !intent.wants_onsite {
        if let Some(ref prof) = profile {
            for mode in &prof.work_modes {
                let m_lower = mode.to_lowercase();
                if m_lower.contains("remote") || m_lower.contains("wfa") {
                    intent.wants_remote = true;
                } else if m_lower.contains("hybrid") {
                    intent.wants_hybrid = true;
                } else if m_lower.contains("onsite") || m_lower.contains("on-site") || m_lower.contains("wfo") {
                    intent.wants_onsite = true;
                }
            }
        }
    }

    if intent.keywords.is_empty() {
        if let Some(ref prof) = profile {
            for raw in prof.roles.iter().chain(prof.skills.iter()) {
                for tok in raw
                    .to_lowercase()
                    .split(|c: char| !c.is_alphanumeric() && c != '+' && c != '#')
                {
                    let t = tok.trim();
                    if t.len() >= 2 && !intent.keywords.iter().any(|k| k == t) {
                        intent.keywords.push(t.to_string());
                    }
                    if intent.keywords.len() >= 8 {
                        break;
                    }
                }
                if intent.keywords.len() >= 8 {
                    break;
                }
            }
        }
    }

    let mut ranked = rank_matching_jobs(active_pairs, profile.as_ref(), &state.region_tpt, &intent);
    let now_ts = Utc::now().timestamp();
    let user_edu_opt = if !edu_filter.is_empty() && !edu_filter.eq_ignore_ascii_case("semua") {
        Some(edu_filter.as_str())
    } else {
        None
    };
    let user_edu_rank = user_edu_opt.and_then(edu_rank);
    let wm_filter_lower = if !wm_filter.is_empty() && !wm_filter.eq_ignore_ascii_case("semua") {
        Some(wm_filter.to_lowercase())
    } else {
        None
    };

    for m in &mut ranked {
        if let Some((job, company)) = pair_lookup.get(&m.enriched.id) {
            if !affinity.is_empty() {
                let prev_fit = m.enriched.fit_score;
                let aff_fit = learning::score_job_with_affinity(
                    job,
                    company,
                    profile.as_ref(),
                    &affinity,
                    &state.region_tpt,
                    now_ts,
                );
                m.enriched.fit_score = aff_fit;
                let tpt_pct = state.region_tpt.get(&job.region_id).copied().unwrap_or(6.67);
                let eff_gender = profile.as_ref().map(|p| p.gender.as_str()).unwrap_or("");
                let eff_age = profile.as_ref().and_then(|p| p.age);
                let eff_edu = user_edu_opt
                    .or_else(|| {
                        profile
                            .as_ref()
                            .map(|p| p.education.as_str())
                            .filter(|s| !s.trim().is_empty())
                    })
                    .unwrap_or("");
                let eff_domicile = profile
                    .as_ref()
                    .map(|p| p.domicile_region.as_str())
                    .unwrap_or("");
                let (chance, level, total_app, rate) = estimate_chance_fast_with_context(
                    job,
                    aff_fit,
                    tpt_pct,
                    ChanceContext {
                        major_match: m.breakdown.major_match,
                        gender: eff_gender,
                        age: eff_age,
                        user_education: eff_edu,
                        domicile_region: eff_domicile,
                        preserve_applicant_count: false,
                    },
                );
                m.enriched.acceptance_chance = chance;
                m.enriched.competition_level = level;
                m.enriched.applicant_total = total_app;
                m.enriched.estimated_acceptance_rate = rate;
                m.rank_score += (aff_fit as f64 - prev_fit as f64) * 0.62;
            }

            if let Some(edu_str) = user_edu_opt {
                match (user_edu_rank, edu_rank(&job.education)) {
                    (Some(u_r), Some(j_r)) => {
                        if j_r == u_r {
                            m.rank_score += 14.0;
                        } else if j_r < u_r {
                            m.rank_score += 8.0;
                        } else {
                            m.rank_score -= 24.0;
                        }
                    }
                    _ => {
                        if job
                            .education
                            .to_lowercase()
                            .contains(&edu_str.to_lowercase())
                        {
                            m.rank_score += 10.0;
                        }
                    }
                }
            }

            if let Some(ref wm_req) = wm_filter_lower {
                let j_wm = job.work_mode.to_lowercase();
                if j_wm.contains(wm_req)
                    || (wm_req.contains("onsite") && (j_wm.contains("on-site") || j_wm.contains("wfo")))
                {
                    m.rank_score += 16.0;
                } else {
                    m.rank_score -= 15.0;
                }
            }
        }
    }

    ranked.sort_by(|a, b| {
        b.rank_score
            .partial_cmp(&a.rank_score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.enriched.acceptance_chance.cmp(&a.enriched.acceptance_chance))
            .then_with(|| b.enriched.fit_score.cmp(&a.enriched.fit_score))
    });

    let top_ranked: Vec<RankedJobMatch> = ranked.into_iter().take(limit).collect();
    let profile_completeness = compute_profile_completeness(profile.as_ref());

    let items: Vec<SmartAiSeekerItem> = top_ranked
        .iter()
        .map(|m| SmartAiSeekerItem {
            job_id: m.enriched.id.clone(),
            title: m.enriched.title.clone(),
            company_id: m.company_id.clone(),
            company_name: m.enriched.company_name.clone(),
            logo_url: format!("/api/companies/{}/logo", m.company_id),
            city: m.enriched.city.clone(),
            region_id: m.enriched.region_id.clone(),
            work_mode: m.enriched.work_mode.clone(),
            employment_type: m.enriched.employment_type.clone(),
            salary: m.enriched.salary,
            fit_score: m.enriched.fit_score,
            acceptance_chance: m.enriched.acceptance_chance,
            competition_level: m.enriched.competition_level.clone(),
            applicant_total: m.enriched.applicant_total,
            estimated_acceptance_rate: m.enriched.estimated_acceptance_rate,
            reason: build_seeker_item_reason(m),
            matched_skills: m.breakdown.matched_skills.clone(),
        })
        .collect();

    let (summary, used_llm, provider_label) = match try_seeker_summary_llm(
        &state,
        &uid,
        &query_text,
        profile.as_ref(),
        &top_ranked,
    )
    .await
    {
        Some((llm_summary, label)) => (llm_summary, true, label),
        None => (
            build_deterministic_seeker_summary(&items, profile_completeness),
            false,
            "Analisis Smart AI Seeker".to_string(),
        ),
    };

    Ok((
        StatusCode::OK,
        Json(SmartAiSeekerResponse {
            summary: sanitize_no_em_dash(&summary),
            profile_completeness,
            used_llm,
            provider_label: sanitize_no_em_dash(&provider_label),
            items,
        }),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;
    use axum::body::to_bytes;
    use axum::http::header::COOKIE;
    use axum::http::HeaderValue;
    use chrono::Duration as ChronoDuration;

    use crate::db::Database;
    use crate::models::CompanySocials;

    fn test_state() -> (AppState, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "talentgage_chat_handler_test_{}",
            Uuid::new_v4()
        ));
        let db = Arc::new(Database::open(&dir).expect("open temp db"));
        let mut region_tpt = HashMap::new();
        region_tpt.insert("3273".to_string(), 6.8);
        region_tpt.insert("3275".to_string(), 7.9);
        region_tpt.insert("3271".to_string(), 7.2);

        let state = AppState {
            db,
            http: reqwest::Client::new(),
            root: dir.clone(),
            data_dir: dir.clone(),
            master_key: [7u8; 32],
            region_tpt,
            sync_running: Arc::new(AtomicBool::new(false)),
            port: 8765,
            r_available: false,
        };
        (state, dir)
    }

    fn seed_west_java_jobs(db: &Database) {
        let now = Utc::now().to_rfc3339();
        let companies = vec![
            CompanyRecord {
                id: "comp-bdg".to_string(),
                name: "PT Data Priangan".to_string(),
                city: "Kota Bandung".to_string(),
                region_id: "3273".to_string(),
                sector: "Teknologi".to_string(),
                description: "Analitik data dan produk digital di Bandung".to_string(),
                website_url: "https://datapriangan.example".to_string(),
                career_url: "https://datapriangan.example/karier".to_string(),
                logo_url: "".to_string(),
                socials: CompanySocials::default(),
                ats_platforms: vec![],
                updated_at: now.clone(),
                address: "Jl. Dago No. 10".to_string(),
                email: "hr@datapriangan.example".to_string(),
                phone: "022123456".to_string(),
                company_size: "50-200".to_string(),
                industry: "Teknologi Informasi".to_string(),
            },
            CompanyRecord {
                id: "comp-bks".to_string(),
                name: "PT Manufaktur Bekasi".to_string(),
                city: "Kota Bekasi".to_string(),
                region_id: "3275".to_string(),
                sector: "Manufaktur".to_string(),
                description: "Otomasi pabrik di Bekasi".to_string(),
                website_url: "https://manufakturbekasi.example".to_string(),
                career_url: "https://manufakturbekasi.example/karier".to_string(),
                logo_url: "".to_string(),
                socials: CompanySocials::default(),
                ats_platforms: vec![],
                updated_at: now.clone(),
                address: "Kawasan Industri Bekasi".to_string(),
                email: "rekrut@manufakturbekasi.example".to_string(),
                phone: "021987654".to_string(),
                company_size: "200-500".to_string(),
                industry: "Manufaktur".to_string(),
            },
            CompanyRecord {
                id: "comp-bgr".to_string(),
                name: "Studio Kreatif Bogor".to_string(),
                city: "Kota Bogor".to_string(),
                region_id: "3271".to_string(),
                sector: "Desain & Produk".to_string(),
                description: "Studio desain produk digital".to_string(),
                website_url: "https://kreatifbogor.example".to_string(),
                career_url: "https://kreatifbogor.example/karier".to_string(),
                logo_url: "".to_string(),
                socials: CompanySocials::default(),
                ats_platforms: vec![],
                updated_at: now.clone(),
                address: "Jl. Pajajaran Bogor".to_string(),
                email: "hello@kreatifbogor.example".to_string(),
                phone: "0251112233".to_string(),
                company_size: "10-50".to_string(),
                industry: "Kreatif".to_string(),
            },
        ];

        for c in companies {
            db.upsert_company(&c).expect("upsert company");
        }

        let jobs = vec![
            JobRecord {
                id: "job-bdg-data".to_string(),
                title: "Data Analyst".to_string(),
                company_id: "comp-bdg".to_string(),
                city: "Kota Bandung".to_string(),
                region_id: "3273".to_string(),
                education: "S1".to_string(),
                experience: "0-2 tahun".to_string(),
                work_mode: "Hybrid".to_string(),
                employment_type: "Full-time".to_string(),
                salary_min: Some(7_000_000),
                salary_max: Some(10_500_000),
                description: "Mengolah data bisnis dan dashboard analitik di Bandung.".to_string(),
                task: "Menyusun kueri SQL, skrip Python, dan laporan mingguan.".to_string(),
                skills_required: vec!["SQL".to_string(), "Python".to_string(), "Tableau".to_string()],
                majors_preferred: vec!["Informatika".to_string(), "Statistika".to_string()],
                apply_url: "https://datapriangan.example/jobs/data-analyst".to_string(),
                source: "kalibrr".to_string(),
                posted_at: now.clone(),
                updated_at: now.clone(),
                expires_at: None,
                quota: 3,
                applicant_count: 14,
            },
            JobRecord {
                id: "job-bks-backend".to_string(),
                title: "Backend Engineer".to_string(),
                company_id: "comp-bks".to_string(),
                city: "Kota Bekasi".to_string(),
                region_id: "3275".to_string(),
                education: "S1".to_string(),
                experience: "1-3 tahun".to_string(),
                work_mode: "On-site".to_string(),
                employment_type: "Full-time".to_string(),
                salary_min: Some(9_000_000),
                salary_max: Some(13_000_000),
                description: "Membangun layanan API logistik pabrik di Bekasi.".to_string(),
                task: "Mengelola API Rust dan PostgreSQL.".to_string(),
                skills_required: vec!["Rust".to_string(), "PostgreSQL".to_string(), "Docker".to_string()],
                majors_preferred: vec!["Teknik Informatika".to_string()],
                apply_url: "https://manufakturbekasi.example/jobs/backend".to_string(),
                source: "glints".to_string(),
                posted_at: now.clone(),
                updated_at: now.clone(),
                expires_at: None,
                quota: 2,
                applicant_count: 25,
            },
            JobRecord {
                id: "job-bgr-intern".to_string(),
                title: "Magang UI/UX Designer".to_string(),
                company_id: "comp-bgr".to_string(),
                city: "Kota Bogor".to_string(),
                region_id: "3271".to_string(),
                education: "S1".to_string(),
                experience: "Fresh Graduate".to_string(),
                work_mode: "Remote".to_string(),
                employment_type: "Magang".to_string(),
                salary_min: Some(2_500_000),
                salary_max: Some(3_500_000),
                description: "Program magang desain antarmuka aplikasi mobile.".to_string(),
                task: "Merancang prototipe Figma dan riset pengguna.".to_string(),
                skills_required: vec!["Figma".to_string(), "UI/UX".to_string()],
                majors_preferred: vec!["Desain Komunikasi Visual".to_string(), "Sistem Informasi".to_string()],
                apply_url: "https://kreatifbogor.example/jobs/intern-uiux".to_string(),
                source: "kalibrr".to_string(),
                posted_at: now.clone(),
                updated_at: now,
                expires_at: None,
                quota: 4,
                applicant_count: 10,
            },
        ];

        for j in jobs {
            db.upsert_job(&j).expect("upsert job");
        }
    }

    fn auth_headers(token: &str, csrf: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(
            COOKIE,
            HeaderValue::from_str(&format!("talentgage_sid={}", token)).unwrap(),
        );
        headers.insert("x-csrf-token", HeaderValue::from_str(csrf).unwrap());
        headers
    }

    #[tokio::test]
    async fn locked_preview_for_guest_and_free_user() {
        let (state, dir) = test_state();

        let guest_resp = messages_handler(State(state.clone()), HeaderMap::new())
            .await
            .expect("guest messages_handler ok")
            .into_response();
        assert_eq!(guest_resp.status(), StatusCode::OK);
        let guest_bytes = to_bytes(guest_resp.into_body(), usize::MAX).await.unwrap();
        let guest_json: serde_json::Value = serde_json::from_slice(&guest_bytes).unwrap();
        assert_eq!(guest_json["locked"], true);
        assert_eq!(guest_json["subscription"]["isPro"], false);
        assert_eq!(guest_json["messages"].as_array().unwrap().len(), 1);
        assert!(guest_json["pinnedMessage"].is_object());
        assert!(!guest_bytes.windows(3).any(|w| w == "\u{2014}".as_bytes()));

        let user = state
            .db
            .create_user("free@example.com", "User Gratis", "hash")
            .expect("create user");
        let sess = state
            .db
            .create_session(Some(&user.id), 3600)
            .expect("create session");
        let free_headers = auth_headers(&sess.token, &sess.csrf);

        let free_resp = messages_handler(State(state.clone()), free_headers)
            .await
            .expect("free messages_handler ok")
            .into_response();
        assert_eq!(free_resp.status(), StatusCode::OK);
        let free_bytes = to_bytes(free_resp.into_body(), usize::MAX).await.unwrap();
        let free_json: serde_json::Value = serde_json::from_slice(&free_bytes).unwrap();
        assert_eq!(free_json["locked"], true);
        assert_eq!(free_json["subscription"]["isPro"], false);
        assert!(state.db.list_chat_messages(&user.id, 10).unwrap().is_empty());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn send_returns_402_subscription_required_for_free_user() {
        let (state, dir) = test_state();

        let guest_err = send_handler(
            State(state.clone()),
            HeaderMap::new(),
            Json(ChatSendPayload {
                message: "Halo Gagi".to_string(),
                mode: "assistant".to_string(),
            }),
        )
        .await
        .err()
        .expect("guest must be rejected");
        assert_eq!(guest_err.status, StatusCode::UNAUTHORIZED);

        let user = state
            .db
            .create_user("free2@example.com", "Free Two", "hash")
            .expect("create user");
        let sess = state
            .db
            .create_session(Some(&user.id), 3600)
            .expect("create session");
        let headers = auth_headers(&sess.token, &sess.csrf);

        let free_err = send_handler(
            State(state.clone()),
            headers,
            Json(ChatSendPayload {
                message: "Cari lowongan Bandung".to_string(),
                mode: "seeker".to_string(),
            }),
        )
        .await
        .err()
        .expect("free user must receive 402");
        assert_eq!(free_err.status, StatusCode::PAYMENT_REQUIRED);
        assert_eq!(free_err.code, "SUBSCRIPTION_REQUIRED");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn pro_seeker_returns_200_job_recommendations_and_pin_toggle() {
        let (state, dir) = test_state();
        seed_west_java_jobs(&state.db);

        let user = state
            .db
            .create_user("pro@example.com", "User Pro", "hash")
            .expect("create user");
        let profile = FullProfile {
            roles: vec!["Data Analyst".to_string()],
            regions: vec!["3273".to_string()],
            skills: vec!["SQL".to_string(), "Python".to_string()],
            education: "S1".to_string(),
            major: "Statistika".to_string(),
            domicile_region: "3273".to_string(),
            cv_text: "Berpengalaman membuat dashboard SQL dan Python di Bandung.".to_string(),
            ..FullProfile::default()
        };
        state.db.save_profile(&user.id, &profile).expect("save profile");

        let now = Utc::now();
        let exp = (now + ChronoDuration::days(30)).to_rfc3339();
        state
            .db
            .upsert_subscription(
                &user.id,
                "pro_karier",
                "Pro Karier",
                "monthly",
                "active",
                &now.to_rfc3339(),
                &exp,
            )
            .expect("activate pro");

        let sess = state
            .db
            .create_session(Some(&user.id), 3600)
            .expect("create session");
        let headers = auth_headers(&sess.token, &sess.csrf);

        let send_resp = send_handler(
            State(state.clone()),
            headers.clone(),
            Json(ChatSendPayload {
                message: "Carikan posisi data analyst di Bandung".to_string(),
                mode: "seeker".to_string(),
            }),
        )
        .await
        .expect("pro seeker send ok")
        .into_response();
        assert_eq!(send_resp.status(), StatusCode::OK);
        let send_bytes = to_bytes(send_resp.into_body(), usize::MAX).await.unwrap();
        let send_json: serde_json::Value = serde_json::from_slice(&send_bytes).unwrap();
        assert!(!send_bytes.windows(3).any(|w| w == "\u{2014}".as_bytes()));

        let rec_jobs = send_json["assistantMessage"]["recommendedJobs"]
            .as_array()
            .expect("recommendedJobs array");
        assert!(!rec_jobs.is_empty());
        assert!(rec_jobs.len() <= 3);
        assert_eq!(rec_jobs[0]["id"], "job-bdg-data");
        assert_eq!(rec_jobs[0]["companyLogoUrl"], "/api/companies/comp-bdg/logo");
        assert!(rec_jobs[0]["fitScore"].as_u64().unwrap() > 0);
        assert!(rec_jobs[0]["acceptanceChance"].as_u64().unwrap() > 0);

        let assistant_id = send_json["assistantMessage"]["id"]
            .as_str()
            .unwrap()
            .to_string();

        let pin_resp = pin_handler(
            State(state.clone()),
            headers.clone(),
            Json(ChatPinPayload {
                message_id: assistant_id.clone(),
                pinned: true,
            }),
        )
        .await
        .expect("pin ok")
        .into_response();
        assert_eq!(pin_resp.status(), StatusCode::OK);
        let pin_bytes = to_bytes(pin_resp.into_body(), usize::MAX).await.unwrap();
        let pin_json: serde_json::Value = serde_json::from_slice(&pin_bytes).unwrap();
        assert_eq!(pin_json["message"]["pinned"], true);
        assert_eq!(pin_json["pinnedMessage"]["id"], assistant_id);

        let state_resp = messages_handler(State(state.clone()), headers.clone())
            .await
            .expect("pro messages ok")
            .into_response();
        let state_bytes = to_bytes(state_resp.into_body(), usize::MAX).await.unwrap();
        let state_json: serde_json::Value = serde_json::from_slice(&state_bytes).unwrap();
        assert_eq!(state_json["locked"], false);
        assert_eq!(state_json["messages"].as_array().unwrap().len(), 2);
        assert_eq!(state_json["pinnedMessage"]["id"], assistant_id);

        let unpin_resp = pin_handler(
            State(state.clone()),
            headers.clone(),
            Json(ChatPinPayload {
                message_id: assistant_id,
                pinned: false,
            }),
        )
        .await
        .expect("unpin ok")
        .into_response();
        let unpin_bytes = to_bytes(unpin_resp.into_body(), usize::MAX).await.unwrap();
        let unpin_json: serde_json::Value = serde_json::from_slice(&unpin_bytes).unwrap();
        assert_eq!(unpin_json["message"]["pinned"], false);
        assert!(unpin_json["pinnedMessage"].is_null());

        let clear_resp = clear_handler(State(state.clone()), headers.clone())
            .await
            .expect("clear ok")
            .into_response();
        assert_eq!(clear_resp.status(), StatusCode::OK);
        assert!(state.db.list_chat_messages(&user.id, 10).unwrap().is_empty());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn off_topic_guardrail_filters_unrelated_queries_and_allows_career() {
        assert!(is_off_topic_query("resep nasi goreng spesial"));
        assert!(is_off_topic_query("prediksi harga bitcoin dan crypto minggu ini"));
        assert!(is_off_topic_query("tolong buatkan cerita horor pendek"));
        assert!(is_off_topic_query("siapa presiden indonesia ke 4"));
        assert!(is_off_topic_query("jelaskan sejarah perang diponegoro"));
        assert!(is_off_topic_query("hitung integral dari x kuadrat"));
        assert!(is_off_topic_query("berikan lirik lagu galau dan puisi cinta"));

        assert!(!is_off_topic_query("Carikan lowongan data analyst di Bandung"));
        assert!(!is_off_topic_query("Halo Gagi, bantu review CV saya untuk S1"));
        assert!(!is_off_topic_query("Berapa kisaran UMK Bekasi dan Karawang?"));
        assert!(!is_off_topic_query("Latihan wawancara HRD untuk posisi magang"));
        assert!(!is_off_topic_query("Apa kelebihan paket Pro TalentGage?"));
        assert!(!is_off_topic_query("Terima kasih"));
    }

    #[tokio::test]
    async fn off_topic_send_returns_guardrail_reply_without_em_dash() {
        let (state, dir) = test_state();
        let user = state
            .db
            .create_user("guard@example.com", "Guard User", "hash")
            .expect("create user");
        let now = Utc::now();
        let exp = (now + ChronoDuration::days(30)).to_rfc3339();
        state
            .db
            .upsert_subscription(
                &user.id,
                "pro_karier",
                "Pro Karier",
                "monthly",
                "active",
                &now.to_rfc3339(),
                &exp,
            )
            .expect("activate pro");

        let sess = state
            .db
            .create_session(Some(&user.id), 3600)
            .expect("create session");
        let headers = auth_headers(&sess.token, &sess.csrf);

        let resp = send_handler(
            State(state.clone()),
            headers,
            Json(ChatSendPayload {
                message: "Berikan resep nasi goreng kampung paling enak".to_string(),
                mode: "seeker".to_string(),
            }),
        )
        .await
        .expect("guardrail reply ok")
        .into_response();
        assert_eq!(resp.status(), StatusCode::OK);
        let bytes = to_bytes(resp.into_body(), usize::MAX).await.unwrap();
        let json: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(json["assistantMessage"]["content"], OFF_TOPIC_REPLY);
        assert!(json["assistantMessage"]["recommendedJobs"]
            .as_array()
            .unwrap()
            .is_empty());
        assert!(!bytes.windows(3).any(|w| w == "\u{2014}".as_bytes()));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn smart_ai_seeker_rejects_free_with_402_and_succeeds_for_pro() {
        let (state, dir) = test_state();
        seed_west_java_jobs(&state.db);

        let guest_err = smart_ai_seeker_handler(
            State(state.clone()),
            HeaderMap::new(),
            Json(SmartAiSeekerPayload::default()),
        )
        .await
        .err()
        .expect("guest must receive 401");
        assert_eq!(guest_err.status, StatusCode::UNAUTHORIZED);

        let free_user = state
            .db
            .create_user("seeker-free@example.com", "Seeker Free", "hash")
            .expect("create free user");
        let free_sess = state
            .db
            .create_session(Some(&free_user.id), 3600)
            .expect("create free session");
        let free_headers = auth_headers(&free_sess.token, &free_sess.csrf);
        let free_err = smart_ai_seeker_handler(
            State(state.clone()),
            free_headers,
            Json(SmartAiSeekerPayload::default()),
        )
        .await
        .err()
        .expect("free user must receive 402");
        assert_eq!(free_err.status, StatusCode::PAYMENT_REQUIRED);
        assert_eq!(free_err.code, "SUBSCRIPTION_REQUIRED");

        let pro_user = state
            .db
            .create_user("seeker-pro@example.com", "Seeker Pro", "hash")
            .expect("create pro user");
        let profile = FullProfile {
            roles: vec!["Data Analyst".to_string()],
            regions: vec!["3273".to_string()],
            skills: vec!["SQL".to_string(), "Python".to_string()],
            education: "S1".to_string(),
            major: "Statistika".to_string(),
            domicile_region: "3273".to_string(),
            cv_text: "Berpengalaman SQL dan Python.".to_string(),
            ..FullProfile::default()
        };
        state
            .db
            .save_profile(&pro_user.id, &profile)
            .expect("save profile");

        let now = Utc::now();
        let exp = (now + ChronoDuration::days(30)).to_rfc3339();
        state
            .db
            .upsert_subscription(
                &pro_user.id,
                "pro_max",
                "Pro Max",
                "monthly",
                "active",
                &now.to_rfc3339(),
                &exp,
            )
            .expect("activate pro");

        let pro_sess = state
            .db
            .create_session(Some(&pro_user.id), 3600)
            .expect("create pro session");
        let pro_headers = auth_headers(&pro_sess.token, &pro_sess.csrf);

        let resp = smart_ai_seeker_handler(
            State(state.clone()),
            pro_headers,
            Json(SmartAiSeekerPayload {
                query: Some("Data Analyst".to_string()),
                region: Some("Bandung".to_string()),
                education: Some("S1".to_string()),
                work_mode: Some("Hybrid".to_string()),
                limit: Some(3),
            }),
        )
        .await
        .expect("pro seeker ok")
        .into_response();
        assert_eq!(resp.status(), StatusCode::OK);

        let bytes = to_bytes(resp.into_body(), usize::MAX).await.unwrap();
        assert!(!bytes.windows(3).any(|w| w == "\u{2014}".as_bytes()));
        let json: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert!(json["profileCompleteness"].as_u64().unwrap() > 50);
        assert_eq!(json["usedLlm"], false);
        assert_eq!(json["providerLabel"], "Analisis Smart AI Seeker");
        let items = json["items"].as_array().expect("items array");
        assert!(!items.is_empty());
        assert!(items.len() <= 3);
        assert_eq!(items[0]["jobId"], "job-bdg-data");
        assert_eq!(items[0]["companyId"], "comp-bdg");
        assert_eq!(items[0]["logoUrl"], "/api/companies/comp-bdg/logo");
        assert!(items[0]["fitScore"].as_u64().unwrap() > 0);
        assert!(items[0]["acceptanceChance"].as_u64().unwrap() > 0);
        assert!(!items[0]["reason"].as_str().unwrap().is_empty());

        let intent_tes = extract_query_intent("tes");
        assert!(intent_tes.keywords.is_empty());
        assert!(!is_off_topic_query("kira kira saya bisa ga jadi pembisnis?"));
        assert!(!is_off_topic_query("hii"));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
