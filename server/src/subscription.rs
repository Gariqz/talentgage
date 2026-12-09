use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use chrono::{Duration, Utc};
use rand::Rng;
use serde::{Deserialize, Serialize};

use crate::auth::{extract_actor_ids, verify_csrf, ApiError};
use crate::crypto::random_hex;
use crate::db::subscription_plan_name;
use crate::models::{
    AppState, PaymentMethodInfo, PaymentOrderSummary, SubscriptionPlanInfo, SubscriptionSummary,
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionPlansResponse {
    pub plans: Vec<SubscriptionPlanInfo>,
    pub tax_rate_percent: u8,
    pub payment_methods: Vec<PaymentMethodInfo>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionMeResponse {
    pub subscription: SubscriptionSummary,
    pub orders: Vec<PaymentOrderSummary>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutPayload {
    #[serde(alias = "plan_id")]
    pub plan_id: String,
    #[serde(alias = "billing_cycle")]
    pub billing_cycle: String,
    #[serde(alias = "payment_method")]
    pub payment_method: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutResponse {
    pub order: PaymentOrderSummary,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfirmDemoPayload {
    #[serde(alias = "order_id")]
    pub order_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfirmDemoResponse {
    pub order: PaymentOrderSummary,
    pub subscription: SubscriptionSummary,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelSubscriptionResponse {
    pub subscription: SubscriptionSummary,
}

pub fn compute_order_totals(subtotal: u64, admin_fee: u64) -> (u64, u64) {
    let tax_ppn = ((subtotal as f64) * 0.11).round() as u64;
    let total_amount = subtotal + tax_ppn + admin_fee;
    (tax_ppn, total_amount)
}

pub fn plans_catalog() -> Vec<SubscriptionPlanInfo> {
    vec![
        SubscriptionPlanInfo {
            id: "free".to_string(),
            name: "Gratis".to_string(),
            tagline: "Eksplorasi penuh lowongan dan data pasar kerja Jawa Barat".to_string(),
            monthly_price: 0,
            yearly_price: 0,
            yearly_monthly_equivalent: 0,
            highlighted: false,
            badge: "Paket Dasar".to_string(),
            features: vec![
                "Pencarian lowongan penuh di seluruh 27 wilayah Jawa Barat".to_string(),
                "Filter lengkap sektor, pendidikan, pengalaman, gaji, dan mode kerja".to_string(),
                "Direktori perusahaan lengkap dengan profil, kontak, dan tautan karier".to_string(),
                "Matriks pelamar, kuota posisi, dan data ketenagakerjaan BPS".to_string(),
                "Simpan lowongan favorit dan pantau kecocokan dasar profil".to_string(),
            ],
            excluded: vec![
                "Asisten AI Karier interaktif dengan konteks lowongan dan profil".to_string(),
                "Rekomendasi lowongan langsung di ruang chat dengan pin strategi".to_string(),
                "Analisis CV mendalam serta draf surat lamaran personal".to_string(),
            ],
        },
        SubscriptionPlanInfo {
            id: "pro_karier".to_string(),
            name: "Pro Karier".to_string(),
            tagline: "Asisten AI karier pribadi dan analisis kecocokan mendalam".to_string(),
            monthly_price: 39_000,
            yearly_price: 348_000,
            yearly_monthly_equivalent: 29_000,
            highlighted: true,
            badge: "Paling Populer".to_string(),
            features: vec![
                "Semua fitur paket Gratis tetap aktif tanpa batas pencarian".to_string(),
                "Asisten AI Karier untuk konsultasi peluang dan strategi lamaran".to_string(),
                "Kartu rekomendasi lowongan langsung di chat dengan fitur pin pesan".to_string(),
                "Analisis kesenjangan keterampilan dan kecocokan CV terstruktur".to_string(),
                "Draf surat lamaran ringkas yang disesuaikan dengan target perusahaan".to_string(),
            ],
            excluded: vec![
                "Audit strategi lintas 27 wilayah dan simulasi tanya jawab khusus".to_string(),
                "Prioritas akses pembaruan analitik karier generasi terbaru".to_string(),
            ],
        },
        SubscriptionPlanInfo {
            id: "pro_max".to_string(),
            name: "Pro Max".to_string(),
            tagline: "Pendampingan AI penuh untuk akselerasi karier dan pindah jalur".to_string(),
            monthly_price: 79_000,
            yearly_price: 708_000,
            yearly_monthly_equivalent: 59_000,
            highlighted: false,
            badge: "Lengkap".to_string(),
            features: vec![
                "Semua fitur Pro Karier dengan kedalaman analisis maksimal".to_string(),
                "Kurasi lowongan berpeluang diterima tertinggi berdasarkan profil dan BPS".to_string(),
                "Evaluasi menyeluruh kesesuaian jurusan, ekspektasi gaji, dan daya saing".to_string(),
                "Penyusunan poin CV dan skrip persiapan wawancara per posisi target".to_string(),
                "Prioritas akses awal untuk fitur analitik karier terbaru".to_string(),
            ],
            excluded: vec![],
        },
    ]
}

pub fn payment_methods_catalog() -> Vec<PaymentMethodInfo> {
    vec![
        PaymentMethodInfo {
            id: "qris".to_string(),
            category: "QRIS".to_string(),
            label: "QRIS Instan".to_string(),
            subtitle: "Scan QR dengan mobile banking atau e-wallet".to_string(),
            admin_fee: 0,
        },
        PaymentMethodInfo {
            id: "va_bca".to_string(),
            category: "Bank VA".to_string(),
            label: "BCA Virtual Account".to_string(),
            subtitle: "Konfirmasi otomatis via myBCA / KlikBCA".to_string(),
            admin_fee: 4_000,
        },
        PaymentMethodInfo {
            id: "va_mandiri".to_string(),
            category: "Bank VA".to_string(),
            label: "Mandiri Virtual Account".to_string(),
            subtitle: "Bayar cepat via Livin' by Mandiri".to_string(),
            admin_fee: 4_000,
        },
        PaymentMethodInfo {
            id: "va_bni".to_string(),
            category: "Bank VA".to_string(),
            label: "BNI Virtual Account".to_string(),
            subtitle: "Bayar mudah via BNI Mobile Banking".to_string(),
            admin_fee: 4_000,
        },
        PaymentMethodInfo {
            id: "va_bri".to_string(),
            category: "Bank VA".to_string(),
            label: "BRI Virtual Account".to_string(),
            subtitle: "Bayar melalui BRImo atau ATM BRI".to_string(),
            admin_fee: 4_000,
        },
        PaymentMethodInfo {
            id: "va_permata".to_string(),
            category: "Bank VA".to_string(),
            label: "Permata Virtual Account".to_string(),
            subtitle: "Mendukung jaringan ATM Prima & Bersama".to_string(),
            admin_fee: 4_000,
        },
        PaymentMethodInfo {
            id: "va_bjb".to_string(),
            category: "Bank VA".to_string(),
            label: "Bank BJB Virtual Account".to_string(),
            subtitle: "Bayar langsung lewat DIGI bank bjb".to_string(),
            admin_fee: 4_000,
        },
        PaymentMethodInfo {
            id: "ewallet_gopay".to_string(),
            category: "E-Wallet".to_string(),
            label: "GoPay".to_string(),
            subtitle: "Bayar instan dengan aplikasi Gojek".to_string(),
            admin_fee: 0,
        },
        PaymentMethodInfo {
            id: "ewallet_ovo".to_string(),
            category: "E-Wallet".to_string(),
            label: "OVO".to_string(),
            subtitle: "Verifikasi notifikasi pada aplikasi OVO".to_string(),
            admin_fee: 0,
        },
        PaymentMethodInfo {
            id: "ewallet_dana".to_string(),
            category: "E-Wallet".to_string(),
            label: "DANA".to_string(),
            subtitle: "Selesaikan pembayaran via dompet DANA".to_string(),
            admin_fee: 0,
        },
        PaymentMethodInfo {
            id: "ewallet_shopeepay".to_string(),
            category: "E-Wallet".to_string(),
            label: "ShopeePay".to_string(),
            subtitle: "Konfirmasi cepat lewat aplikasi Shopee".to_string(),
            admin_fee: 0,
        },
        PaymentMethodInfo {
            id: "card".to_string(),
            category: "Kartu".to_string(),
            label: "Kartu Kredit / Debit".to_string(),
            subtitle: "Visa atau Mastercard (mode demo)".to_string(),
            admin_fee: 2_500,
        },
    ]
}

fn plan_subtotal(plan_id: &str, billing_cycle: &str) -> Result<u64, ApiError> {
    let price = match (plan_id, billing_cycle) {
        ("pro_karier", "monthly") => 39_000,
        ("pro_karier", "yearly") => 348_000,
        ("pro_max", "monthly") => 79_000,
        ("pro_max", "yearly") => 708_000,
        ("pro_karier", _) | ("pro_max", _) => {
            return Err(ApiError::bad_request(
                "Siklus penagihan harus monthly atau yearly.",
            ));
        }
        _ => {
            return Err(ApiError::bad_request(
                "Paket berlangganan tidak valid. Pilih pro_karier atau pro_max.",
            ));
        }
    };
    Ok(price)
}

fn generate_va_or_code(payment_method: &str, order_id: &str) -> String {
    let mut rng = rand::thread_rng();
    let suffix_12: u64 = rng.gen_range(100_000_000_000..999_999_999_999);
    let suffix_11: u64 = rng.gen_range(10_000_000_000..99_999_999_999);
    let short_code = order_id.strip_prefix("TG-SUB-").unwrap_or(order_id);

    match payment_method {
        "va_bca" => format!("3901{}", suffix_12),
        "va_mandiri" => format!("89508{}", suffix_11),
        "va_bni" => format!("8277{}", suffix_12),
        "va_bri" => format!("26215{}", suffix_11),
        "va_permata" => format!("8569{}", suffix_12),
        "va_bjb" => format!("1108{}", suffix_12),
        "qris" => order_id.to_string(),
        "card" => format!("CARD-{}", short_code),
        _ => format!("EW-{}", short_code),
    }
}

fn build_qr_payload(total_amount: u64, order_id: &str) -> String {
    let amount_str = total_amount.to_string();
    let merchant_ref = format!("05{:02}{}", order_id.len(), order_id);
    format!(
        "00020101021226580014ID.CO.TALENTGAGE.DEMO52048999530336054{:02}{}5802ID5910TALENTGAGE6007BANDUNG62{:02}{}6304DEMO",
        amount_str.len(),
        amount_str,
        merchant_ref.len(),
        merchant_ref
    )
}

pub fn create_pending_order(
    plan_id: &str,
    billing_cycle: &str,
    payment_method: &str,
) -> Result<PaymentOrderSummary, ApiError> {
    let plan_clean = plan_id.trim();
    let cycle_clean = billing_cycle.trim();
    let method_clean = payment_method.trim();

    let subtotal = plan_subtotal(plan_clean, cycle_clean)?;
    let method = payment_methods_catalog()
        .into_iter()
        .find(|m| m.id == method_clean)
        .ok_or_else(|| ApiError::bad_request("Metode pembayaran tidak dikenali."))?;

    let (tax_ppn, total_amount) = compute_order_totals(subtotal, method.admin_fee);
    let order_id = format!("TG-SUB-{}", random_hex(4).to_ascii_uppercase());
    let va_or_code = generate_va_or_code(&method.id, &order_id);
    let qr_payload = build_qr_payload(total_amount, &order_id);

    let now = Utc::now();
    let expires = now + Duration::minutes(15);

    Ok(PaymentOrderSummary {
        id: order_id,
        plan_id: plan_clean.to_string(),
        plan_name: subscription_plan_name(plan_clean).to_string(),
        billing_cycle: cycle_clean.to_string(),
        payment_method: method.id,
        payment_label: method.label,
        subtotal,
        tax_ppn,
        admin_fee: method.admin_fee,
        total_amount,
        va_or_code,
        qr_payload,
        status: "pending".to_string(),
        created_at: now.to_rfc3339(),
        expires_at: expires.to_rfc3339(),
        paid_at: None,
    })
}

pub async fn plans_handler() -> impl IntoResponse {
    let body = SubscriptionPlansResponse {
        plans: plans_catalog(),
        tax_rate_percent: 11,
        payment_methods: payment_methods_catalog(),
    };
    (StatusCode::OK, Json(body))
}

pub async fn me_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, _csrf) = extract_actor_ids(&headers, &state.db)?;
    let (subscription, orders) = if let Some(uid) = user_id {
        let sub = state
            .db
            .get_subscription(&uid)
            .map_err(|_| ApiError::internal("Status langganan tidak dapat dimuat saat ini."))?;
        let history = state
            .db
            .list_payment_orders(&uid, 10)
            .map_err(|_| ApiError::internal("Riwayat pesanan belum dapat dimuat saat ini."))?;
        (sub, history)
    } else {
        (SubscriptionSummary::default(), Vec::new())
    };

    Ok((
        StatusCode::OK,
        Json(SubscriptionMeResponse {
            subscription,
            orders,
        }),
    ))
}

pub async fn checkout_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<CheckoutPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk ke akun terlebih dahulu untuk melakukan checkout paket.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let order = create_pending_order(
        &payload.plan_id,
        &payload.billing_cycle,
        &payload.payment_method,
    )?;

    state
        .db
        .create_payment_order(&uid, &order)
        .map_err(|_| ApiError::internal("Pesanan pembayaran belum dapat disimpan."))?;

    Ok((StatusCode::OK, Json(CheckoutResponse { order })))
}

pub async fn confirm_demo_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<ConfirmDemoPayload>,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk ke akun terlebih dahulu untuk mengonfirmasi pembayaran.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let order_id = payload.order_id.trim();
    if order_id.is_empty() || order_id.len() > 64 || order_id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("Nomor pesanan tidak valid."));
    }

    let now = Utc::now();
    let now_iso = now.to_rfc3339();
    let Some(order) = state
        .db
        .mark_payment_order_paid(order_id, &uid, &now_iso)
        .map_err(|_| ApiError::internal("Status pembayaran belum dapat diperbarui."))?
    else {
        return Err(ApiError::not_found("Pesanan pembayaran tidak ditemukan."));
    };

    let duration_days = if order.billing_cycle == "yearly" {
        365
    } else {
        30
    };
    let expires_iso = (now + Duration::days(duration_days)).to_rfc3339();

    let subscription = state
        .db
        .upsert_subscription(
            &uid,
            &order.plan_id,
            &order.plan_name,
            &order.billing_cycle,
            "active",
            &now_iso,
            &expires_iso,
        )
        .map_err(|_| ApiError::internal("Paket langganan belum dapat diaktifkan."))?;

    Ok((
        StatusCode::OK,
        Json(ConfirmDemoResponse {
            order,
            subscription,
        }),
    ))
}

pub async fn cancel_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let (user_id, _actor_id, _token, csrf) = extract_actor_ids(&headers, &state.db)?;
    let Some(uid) = user_id else {
        return Err(ApiError::unauthorized(
            "Masuk ke akun terlebih dahulu untuk mengubah paket langganan.",
        ));
    };
    verify_csrf(&headers, &csrf)?;

    let now_iso = Utc::now().to_rfc3339();
    let subscription = state
        .db
        .upsert_subscription(&uid, "free", "Gratis", "monthly", "active", &now_iso, &now_iso)
        .map_err(|_| ApiError::internal("Paket langganan belum dapat diatur ulang."))?;

    Ok((
        StatusCode::OK,
        Json(CancelSubscriptionResponse { subscription }),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Database;
    use crate::models::{ChatMessageRecord, ChatRecommendedJob};

    #[test]
    fn compute_order_totals_calculates_11_percent_ppn() {
        assert_eq!(compute_order_totals(39_000, 0), (4_290, 43_290));
        assert_eq!(compute_order_totals(79_000, 4_000), (8_690, 91_690));
        assert_eq!(compute_order_totals(348_000, 2_500), (38_280, 388_780));
    }

    #[test]
    fn subscription_checkout_confirm_and_cancel_roundtrip() {
        let tmp = std::env::temp_dir().join(format!(
            "talentgage_sub_test_{}",
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let db = Database::open(&tmp).expect("temp db must open");
        let user = db
            .create_user("subtest@example.com", "Tester", "hash")
            .expect("user create ok");

        let initial = db.get_subscription(&user.id).expect("read initial sub");
        assert!(!initial.is_pro);
        assert_eq!(initial.plan_id, "free");

        let pending = create_pending_order("pro_karier", "monthly", "va_bca")
            .expect("pending order must build");
        assert!(pending.id.starts_with("TG-SUB-"));
        assert!(pending.va_or_code.starts_with("3901"));
        assert!(pending
            .qr_payload
            .starts_with("00020101021226580014ID.CO.TALENTGAGE.DEMO52048999530336054"));
        assert_eq!(pending.subtotal, 39_000);
        assert_eq!(pending.tax_ppn, 4_290);
        assert_eq!(pending.admin_fee, 4_000);
        assert_eq!(pending.total_amount, 47_290);

        db.create_payment_order(&user.id, &pending)
            .expect("create_payment_order ok");

        let now = Utc::now();
        let paid_at = now.to_rfc3339();
        let paid_order = db
            .mark_payment_order_paid(&pending.id, &user.id, &paid_at)
            .expect("mark paid ok")
            .expect("order exists");
        assert_eq!(paid_order.status, "paid");
        assert!(paid_order.paid_at.is_some());

        let expires_at = (now + Duration::days(30)).to_rfc3339();
        let activated = db
            .upsert_subscription(
                &user.id,
                &paid_order.plan_id,
                &paid_order.plan_name,
                &paid_order.billing_cycle,
                "active",
                &paid_at,
                &expires_at,
            )
            .expect("upsert active sub ok");
        assert!(activated.is_pro);
        assert_eq!(activated.plan_id, "pro_karier");
        assert_eq!(activated.plan_name, "Pro Karier");

        let fetched_active = db.get_subscription(&user.id).expect("fetch active sub");
        assert!(fetched_active.is_pro);
        assert_eq!(fetched_active.plan_id, "pro_karier");

        let cancelled = db
            .upsert_subscription(
                &user.id,
                "free",
                "Gratis",
                "monthly",
                "active",
                &paid_at,
                &paid_at,
            )
            .expect("reset to free ok");
        assert!(!cancelled.is_pro);
        assert_eq!(cancelled.plan_id, "free");

        let fetched_after_cancel = db
            .get_subscription(&user.id)
            .expect("fetch sub after cancel");
        assert!(!fetched_after_cancel.is_pro);
        assert_eq!(fetched_after_cancel.plan_id, "free");

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn chat_messages_pin_is_exclusive_and_chronological() {
        let tmp = std::env::temp_dir().join(format!(
            "talentgage_chat_test_{}",
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let db = Database::open(&tmp).expect("temp db must open");
        let user = db
            .create_user("chattest@example.com", "Chat Tester", "hash")
            .expect("user create ok");

        let m1 = ChatMessageRecord {
            id: "msg-1".to_string(),
            role: "user".to_string(),
            content: "Cari posisi data analyst di Bandung".to_string(),
            recommended_jobs: vec![],
            pinned: false,
            created_at: "2026-01-01T10:00:00Z".to_string(),
        };
        let m2 = ChatMessageRecord {
            id: "msg-2".to_string(),
            role: "assistant".to_string(),
            content: "Berikut rekomendasi teratas untukmu.".to_string(),
            recommended_jobs: vec![ChatRecommendedJob {
                id: "job-1".to_string(),
                title: "Data Analyst".to_string(),
                company_name: "PT Contoh".to_string(),
                company_logo_url: "".to_string(),
                city: "Bandung".to_string(),
                acceptance_chance: 74,
                fit_score: 86,
                work_mode: "Hybrid".to_string(),
            }],
            pinned: false,
            created_at: "2026-01-01T10:00:05Z".to_string(),
        };
        let m3 = ChatMessageRecord {
            id: "msg-3".to_string(),
            role: "assistant".to_string(),
            content: "Strategi portofolio SQL dan Python.".to_string(),
            recommended_jobs: vec![],
            pinned: false,
            created_at: "2026-01-01T10:00:10Z".to_string(),
        };

        db.insert_chat_message(&user.id, &m1).unwrap();
        db.insert_chat_message(&user.id, &m2).unwrap();
        db.insert_chat_message(&user.id, &m3).unwrap();

        let pinned2 = db
            .set_chat_message_pinned(&user.id, "msg-2", true)
            .unwrap()
            .unwrap();
        assert!(pinned2.pinned);

        let pinned3 = db
            .set_chat_message_pinned(&user.id, "msg-3", true)
            .unwrap()
            .unwrap();
        assert!(pinned3.pinned);

        let latest2 = db.list_chat_messages(&user.id, 2).unwrap();
        assert_eq!(latest2.len(), 2);
        assert_eq!(latest2[0].id, "msg-2");
        assert!(!latest2[0].pinned);
        assert_eq!(latest2[1].id, "msg-3");
        assert!(latest2[1].pinned);

        db.clear_chat_messages(&user.id).unwrap();
        assert!(db.list_chat_messages(&user.id, 10).unwrap().is_empty());

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
