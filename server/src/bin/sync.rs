#![allow(dead_code)]

#[path = "../crypto.rs"]
mod crypto;
#[path = "../db.rs"]
mod db;
#[path = "../models.rs"]
mod models;
#[path = "../sources.rs"]
mod sources;
#[path = "../sync.rs"]
mod sync;

use std::path::{Path, PathBuf};
use std::time::Duration;

use db::Database;

fn looks_like_repo_root(dir: &Path) -> bool {
    dir.join("data/portal/real_companies_jabar.json").is_file()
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

#[tokio::main]
async fn main() {
    let root = resolve_repo_root();
    let env_path = root.join(".env");
    if env_path.exists() {
        let _ = dotenvy::from_path(&env_path);
    } else {
        let _ = dotenvy::dotenv();
    }

    let data_dir = resolve_data_dir(&root);
    let database = match Database::open(&data_dir) {
        Ok(db) => db,
        Err(err) => {
            eprintln!("Gagal membuka basis data di {}: {}", data_dir.display(), err);
            std::process::exit(1);
        }
    };

    let http = match reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
    {
        Ok(client) => client,
        Err(err) => {
            eprintln!("Gagal membuat klien HTTP: {}", err);
            std::process::exit(1);
        }
    };

    match sync::run_sync_standalone(&database, &http, &root).await {
        Ok(run) => {
            println!(
                "Sinkronisasi selesai (status={}, perusahaan={}, lowongan={}, sumber={}). {}",
                run.status,
                run.total_companies,
                run.total_jobs,
                run.sources.join(", "),
                run.note
            );
        }
        Err(err) => {
            eprintln!("Sinkronisasi gagal: {}", err);
            std::process::exit(1);
        }
    }
}
