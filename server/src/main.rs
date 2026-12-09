mod ai;
mod auth;
mod chat;
mod crypto;
mod db;
mod learning;
mod logos;
mod models;
mod r_bridge;
mod routes;
mod scheduler;
mod sources;
mod subscription;
mod sync;

use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;

use tokio::net::TcpListener;

use crate::crypto::load_or_create_master_key;
use crate::db::Database;
use crate::models::AppState;
use crate::r_bridge::{check_r_available, load_region_tpt};

fn looks_like_repo_root(dir: &Path) -> bool {
    dir.join("frontend").is_dir() && dir.join("server").is_dir()
}

fn resolve_repo_root() -> PathBuf {
    if let Ok(env_root) = std::env::var("TALENTGAGE_ROOT") {
        let candidate = PathBuf::from(env_root.trim());
        if looks_like_repo_root(&candidate) {
            return candidate;
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            if looks_like_repo_root(ancestor) {
                return ancestor.to_path_buf();
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors() {
            if looks_like_repo_root(ancestor) {
                return ancestor.to_path_buf();
            }
        }
    }

    let manifest_parent = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(Path::to_path_buf);
    if let Some(parent) = manifest_parent {
        if looks_like_repo_root(&parent) {
            return parent;
        }
    }

    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn resolve_data_dir(root: &Path) -> PathBuf {
    if let Ok(raw) = std::env::var("TALENTGAGE_DATA_DIR") {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            let candidate = PathBuf::from(trimmed);
            return if candidate.is_absolute() {
                candidate
            } else {
                root.join(candidate)
            };
        }
    }
    root.join(".talentgage-data")
}

fn resolve_port() -> u16 {
    std::env::var("TALENTGAGE_PORT")
        .ok()
        .and_then(|s| s.trim().parse::<u16>().ok())
        .filter(|&p| p > 0)
        .unwrap_or(8765)
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    let port = resolve_port();
    let root = resolve_repo_root();
    let data_dir = resolve_data_dir(&root);

    let master_key = match load_or_create_master_key(&data_dir) {
        Ok(key) => key,
        Err(err) => {
            eprintln!("Gagal menyiapkan kunci enkripsi lokal: {}", err);
            std::process::exit(1);
        }
    };

    let db = match Database::open(&data_dir) {
        Ok(db) => Arc::new(db),
        Err(err) => {
            eprintln!("Gagal membuka basis data SQLite: {}", err);
            std::process::exit(1);
        }
    };

    if let Err(err) = sync::ensure_baseline_seeded(&db, &root) {
        eprintln!("[startup] Katalog dasar belum dapat dimuat: {}", err);
    }

    let region_tpt = load_region_tpt(&root);
    let r_available = check_r_available();

    let http = reqwest::Client::builder()
        .user_agent("TalentGage/0.2 (+http://127.0.0.1)")
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(25))
        .build()
        .expect("reqwest client harus dapat dibuat");

    let state = AppState {
        db,
        http,
        root: root.clone(),
        data_dir: data_dir.clone(),
        master_key,
        region_tpt,
        sync_running: Arc::new(AtomicBool::new(false)),
        port,
        r_available,
    };

    scheduler::spawn_daily_sync(state.clone());

    let app = routes::build_router(state.clone());
    let addr = format!("127.0.0.1:{}", port);
    let listener = match TcpListener::bind(&addr).await {
        Ok(l) => l,
        Err(err) => {
            eprintln!("Gagal menjalankan server pada {}: {}", addr, err);
            std::process::exit(1);
        }
    };

    let (total_jobs, total_companies) = state.db.count_totals().unwrap_or((0, 0));
    println!("TalentGage siap digunakan.");
    println!("Buka di browser: http://127.0.0.1:{} (atau http://localhost:{})", port, port);
    println!(
        "Basis data aktif: {} lowongan dari {} perusahaan | R statistik: {}",
        total_jobs,
        total_companies,
        if r_available { "aktif" } else { "cadangan Rust" }
    );

    if let Err(err) = axum::serve(listener, app).await {
        eprintln!("Server berhenti dengan kesalahan: {}", err);
        std::process::exit(1);
    }
}
