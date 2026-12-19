//! Lightweight, honest resource telemetry. Only reports what the OS / Ollama
//! actually provide; unavailable metrics are labelled, never invented.

use crate::commands::require_user;
use crate::db::models::now;
use crate::state::AppState;
use serde::Serialize;
use std::time::Duration;
use tauri::State;

#[derive(Debug, Serialize)]
pub struct ModelMemory {
    pub name: String,
    pub size_gb: f64,
    pub vram_gb: f64,
    pub processor: String,
}

#[derive(Debug, Serialize)]
pub struct ResourceStatus {
    pub app_rss_mb: f64,
    pub system_total_gb: f64,
    pub system_available_gb: f64,
    pub cpu_percent: f64,
    pub model_memory: Vec<ModelMemory>,
    pub active_model: String,
    pub execution: String,
    pub inference_status: String,
    pub vram_note: String,
    pub pressure_percent: f64,
    pub checked_at: String,
}

fn meminfo() -> (f64, f64) {
    #[cfg(target_os = "linux")]
    {
        if let Ok(text) = std::fs::read_to_string("/proc/meminfo") {
            let mut total = 0.0;
            let mut available = 0.0;
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("MemTotal:") {
                    total = rest.split_whitespace().next().and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0) / 1_048_576.0;
                }
                if let Some(rest) = line.strip_prefix("MemAvailable:") {
                    available = rest.split_whitespace().next().and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0) / 1_048_576.0;
                }
            }
            return (total, available);
        }
    }
    (0.0, 0.0)
}

fn app_rss_mb() -> f64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(text) = std::fs::read_to_string("/proc/self/statm") {
            // statm fields: size, resident, shared, ... — RSS is the SECOND field.
            let pages: f64 = text.split_whitespace().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0.0);
            return pages * 4096.0 / 1_000_000.0;
        }
    }
    0.0
}

fn cpu_sample() -> Option<(f64, f64)> {
    #[cfg(target_os = "linux")]
    {
        let text = std::fs::read_to_string("/proc/stat").ok()?;
        let line = text.lines().next()?;
        let vals: Vec<f64> = line.split_whitespace().skip(1).filter_map(|s| s.parse().ok()).collect();
        if vals.len() < 5 { return None; }
        let idle = vals[3] + vals[4];
        let total: f64 = vals.iter().sum();
        return Some((idle, total));
    }
    #[cfg(not(target_os = "linux"))]
    None
}

async fn cpu_percent() -> f64 {
    let (i1, t1) = match cpu_sample() { Some(v) => v, None => return 0.0 };
    tokio::time::sleep(Duration::from_millis(120)).await;
    let (i2, t2) = match cpu_sample() { Some(v) => v, None => return 0.0 };
    let di = i2 - i1;
    let dt = t2 - t1;
    if dt <= 0.0 { 0.0 } else { ((1.0 - di / dt) * 100.0).clamp(0.0, 100.0) }
}

#[derive(Debug, Serialize)]
pub struct BenchmarkSnapshot {
    pub startup_ms: u64,
    pub uptime_s: u64,
    pub app_rss_mb: f64,
    pub peak_rss_mb: f64,
    pub system_total_gb: f64,
    pub system_available_gb: f64,
    pub cpu_percent: f64,
    pub database_bytes: u64,
    pub conversations: i64,
    pub messages: i64,
    pub models: i64,
    pub tokens_per_sec: f64,
}

fn peak_rss_mb() -> f64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(text) = std::fs::read_to_string("/proc/self/status") {
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("VmHWM:") {
                    return rest.split_whitespace().next().and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0) / 1024.0;
                }
            }
        }
    }
    0.0
}

#[tauri::command]
pub async fn benchmark_snapshot(state: State<'_, AppState>, token: String) -> Result<BenchmarkSnapshot, String> {
    require_user(&state, &token)?;
    let (total, available) = meminfo();
    let db_file = state.data_dir.join("nexus.db");
    let database_bytes = std::fs::metadata(&db_file).map(|m| m.len()).unwrap_or(0);
    let (conversations, messages, models, tps) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let count = |sql: &str| db.conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap_or(0);
        let tps: f64 = db.conn.query_row(
            "SELECT CASE WHEN elapsed_ms>0 THEN (completion_tokens*1000.0/elapsed_ms) ELSE 0 END FROM inference_stats ORDER BY created_at DESC LIMIT 1",
            [], |r| r.get(0),
        ).unwrap_or(0.0);
        (count("SELECT COUNT(*) FROM conversations"), count("SELECT COUNT(*) FROM messages"), count("SELECT COUNT(*) FROM models"), tps)
    };
    let cpu = cpu_percent().await;
    Ok(BenchmarkSnapshot {
        startup_ms: state.startup_ms,
        uptime_s: state.started.elapsed().as_secs(),
        app_rss_mb: app_rss_mb(),
        peak_rss_mb: peak_rss_mb(),
        system_total_gb: total,
        system_available_gb: available,
        cpu_percent: cpu,
        database_bytes,
        conversations,
        messages,
        models,
        tokens_per_sec: tps,
    })
}

#[tauri::command]
pub async fn resource_status(state: State<'_, AppState>, token: String) -> Result<ResourceStatus, String> {
    require_user(&state, &token)?;
    let (total, available) = meminfo();
    let rss = app_rss_mb();
    let cpu = cpu_percent().await;

    let base = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.conn.query_row("SELECT value FROM settings WHERE scope='global' AND key='ollama_base_url'", [], |r| r.get::<_, String>(0)).unwrap_or_else(|_| "http://127.0.0.1:11434".into())
    };
    let base = if base.is_empty() { "http://127.0.0.1:11434".to_string() } else { base };

    let mut model_memory = Vec::new();
    if let Ok(resp) = state
        .http
        .get(format!("{base}/api/ps"))
        .timeout(Duration::from_millis(700))
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                    for m in models {
                        model_memory.push(ModelMemory {
                            name: m.get("name").and_then(|v| v.as_str()).unwrap_or("unknown").to_string(),
                            size_gb: m.get("size").and_then(|v| v.as_u64()).unwrap_or(0) as f64 / 1e9,
                            vram_gb: m.get("size_vram").and_then(|v| v.as_u64()).unwrap_or(0) as f64 / 1e9,
                            processor: m.get("processor").and_then(|v| v.as_str()).unwrap_or("unknown").to_string(),
                        });
                    }
                }
            }
        }
    }

    let (active_model, execution) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let id: String = db.conn.query_row("SELECT value FROM settings WHERE scope='global' AND key='default_model_id'", [], |r| r.get(0)).unwrap_or_default();
        let row: Option<(String, i64)> = if id.is_empty() { None } else {
            db.conn.query_row("SELECT display_name,is_local FROM models WHERE id=?1", [&id], |r| Ok((r.get(0)?, r.get(1)?))).ok()
        };
        match row {
            Some((name, local)) => (name, if local != 0 { "LOCAL" } else { "CLOUD" }.to_string()),
            None => ("—".to_string(), "NONE".to_string()),
        }
    };

    let model_gb: f64 = model_memory.iter().map(|m| m.size_gb).sum();
    let pressure = if total > 0.0 { (((rss / 1000.0) + model_gb) / total) * 100.0 } else { 0.0 };
    let vram_total: f64 = model_memory.iter().map(|m| m.vram_gb).sum();
    let vram_note = if vram_total > 0.0 { format!("{vram_total:.1} GB reported by Ollama") } else { "No VRAM telemetry available".into() };
    let inference_status = if state.inferring.load(std::sync::atomic::Ordering::SeqCst) { "STREAMING".to_string() } else { "IDLE".to_string() };

    Ok(ResourceStatus {
        app_rss_mb: rss,
        system_total_gb: total,
        system_available_gb: available,
        cpu_percent: cpu,
        model_memory,
        active_model,
        execution,
        inference_status,
        vram_note,
        pressure_percent: pressure.clamp(0.0, 100.0),
        checked_at: now(),
    })
}
