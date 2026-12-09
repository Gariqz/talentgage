use std::time::Duration;

use chrono::{DateTime, Utc};

use crate::models::AppState;
use crate::sync::run_full_sync;

const SYNC_INTERVAL_HOURS: i64 = 24;
const SYNC_INTERVAL_SECS: u64 = 24 * 60 * 60;

fn needs_initial_sync(state: &AppState) -> bool {
    if let Ok((total_jobs, _)) = state.db.count_totals() {
        if total_jobs == 0 {
            return true;
        }
    }

    match state.db.get_latest_sync() {
        Ok(None) => true,
        Ok(Some(latest)) => {
            if latest.status != "success" {
                return true;
            }
            let ts_str = latest
                .finished_at
                .as_deref()
                .unwrap_or(latest.started_at.as_str());
            match DateTime::parse_from_rfc3339(ts_str) {
                Ok(dt) => {
                    let age = Utc::now() - dt.with_timezone(&Utc);
                    age >= chrono::Duration::hours(SYNC_INTERVAL_HOURS)
                }
                Err(_) => true,
            }
        }
        Err(_) => true,
    }
}

/// Spawns the non-blocking daily job sync background scheduler.
/// Runs immediately after boot if the database has no recent sync within 24 hours,
/// then repeats every 24 hours.
pub fn spawn_daily_sync(state: AppState) {
    tokio::spawn(async move {
        if needs_initial_sync(&state) {
            if let Err(err) = run_full_sync(&state).await {
                eprintln!("[scheduler] Sinkronisasi awal selesai dengan catatan: {}", err);
            }
        }

        loop {
            tokio::time::sleep(Duration::from_secs(SYNC_INTERVAL_SECS)).await;
            if let Err(err) = run_full_sync(&state).await {
                eprintln!("[scheduler] Sinkronisasi harian dilewati: {}", err);
            }
        }
    });
}
