//! Model discovery, download, removal and hardware-aware recommendations.

use crate::commands::{audit, require_role, require_user};
use crate::db::models::{now, HardwareInfo, ModelInfo, StreamEvent};
use crate::state::AppState;
use futures_util::StreamExt;
use std::time::Duration;
use tauri::{ipc::Channel, State};

fn setting(db: &crate::db::Db, key: &str) -> String {
    db.conn
        .query_row("SELECT value FROM settings WHERE scope='global' AND user_id IS NULL AND key=?1 ORDER BY rowid DESC", [key], |r| r.get(0))
        .unwrap_or_default()
}

fn ollama_base(state: &AppState) -> String {
    match state.db.lock() {
        Ok(db) => {
            let v = setting(&db, "ollama_base_url");
            if v.is_empty() { "http://127.0.0.1:11434".into() } else { v }
        }
        Err(_) => "http://127.0.0.1:11434".into(),
    }
}

fn llamacpp_base(state: &AppState) -> String {
    match state.db.lock() {
        Ok(db) => {
            let v = setting(&db, "llamacpp_base_url");
            if v.is_empty() { "http://127.0.0.1:8080".into() } else { v }
        }
        Err(_) => "http://127.0.0.1:8080".into(),
    }
}

fn available_ram_gb() -> f64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(text) = std::fs::read_to_string("/proc/meminfo") {
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("MemAvailable:") {
                    return rest.split_whitespace().next().and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0) / 1_048_576.0;
                }
            }
        }
    }
    0.0
}

/// Every model shown in chat gets a NEXUS product name, never a raw HF/Ollama tag.
fn nexus_display_name(name: &str, family: &str, caps: &[String], size_bytes: i64) -> String {
    let n = name.to_lowercase();
    if n.contains("embed") { return "NEXUS Embed".into(); }
    if n.contains("qwen2.5vl") || n.contains("qwen2-vl") { return if n.contains("7b") { "NEXUS Vision VL Pro".into() } else { "NEXUS Vision VL".into() }; }
    if n.contains("qwen2.5-coder") || n.contains("qwen-coder") { return if n.contains("14b") { "NEXUS Coder Max".into() } else if n.contains("7b") { "NEXUS Coder Pro".into() } else if n.contains("0.5b") { "NEXUS Code Mini".into() } else { "NEXUS Code".into() }; }
    if n.contains("qwen3.5") { return "NEXUS 1.5".into(); }
    if n.contains("qwen3") { return if n.contains("32b") { "NEXUS 3.0 Max".into() } else if n.contains("14b") { "NEXUS 3.0 Pro".into() } else if n.contains("8b") { "NEXUS 3.0 Flash".into() } else if n.contains("0.6b") { "NEXUS 1.0 Micro".into() } else { "NEXUS 3.0".into() }; }
    if n.contains("qwen2.5") { return if n.contains("14b") { "NEXUS 1.0 Pro".into() } else if n.contains("7b") { "NEXUS 1.0 Plus".into() } else { "NEXUS 1.0".into() }; }
    if n.contains("gemma3") { return if n.contains("12b") { "NEXUS Vision 12B".into() } else if n.contains("4b") { "NEXUS Vision 4B".into() } else { "NEXUS Vision Mini".into() }; }
    if n.contains("llava") { return if n.contains("13b") { "NEXUS Vision Pro".into() } else { "NEXUS Vision".into() }; }
    if n.contains("llama3.2") { return if n.contains("3b") { "NEXUS Llama".into() } else { "NEXUS Llama Mini".into() }; }
    if n.contains("deepseek-r1") { return if n.contains("7b") { "NEXUS Reason Pro".into() } else if n.contains("8b") { "NEXUS Reason 8B".into() } else { "NEXUS Reason".into() }; }
    if n.contains("smollm") { return "NEXUS Smol".into(); }
    if n.contains("mistral") { return "NEXUS Mistral".into(); }
    if n.contains("phi") { return "NEXUS Reasoning Mini".into(); }
    if n.contains("granite") { return "NEXUS Granite".into(); }
    let gb = size_bytes as f64 / 1e9;
    if caps.iter().any(|c| c == "vision") { format!("NEXUS Vision {} {:.0}B", if family.is_empty() { "Local" } else { family }, gb.max(1.0)) }
    else { format!("NEXUS {} {:.0}B", if family.is_empty() { "Local" } else { family }, gb.max(1.0)) }
}

fn capabilities_for(name: &str) -> Vec<String> {
    let n = name.to_lowercase();
    let vision = ["vl", "llava", "vision", "pixtral", "internvl", "gemma3", "qwen2.5-vl", "bakllava"];
    if vision.iter().any(|v| n.contains(v)) {
        vec!["text".into(), "vision".into()]
    } else {
        vec!["text".into()]
    }
}

fn upsert_model(state: &AppState, m: &ModelInfo) -> Result<(), String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let caps = serde_json::to_string(&m.capabilities).map_err(|e| e.to_string())?;
    db.conn
        .execute(
            "INSERT INTO models (id,name,display_name,provider_id,family,context_window,capabilities,is_local,installed,size_bytes,quant,params_json,description,updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)
             ON CONFLICT(id) DO UPDATE SET
               display_name=CASE WHEN models.display_name=models.name OR models.display_name='' THEN excluded.display_name ELSE models.display_name END,
               family=excluded.family,
               context_window=excluded.context_window, capabilities=excluded.capabilities,
               installed=excluded.installed,
               size_bytes=CASE WHEN excluded.size_bytes>0 THEN excluded.size_bytes ELSE models.size_bytes END,
               quant=excluded.quant, updated_at=excluded.updated_at",
            rusqlite::params![
                m.id, m.name, m.display_name, m.provider_id, m.family, m.context_window,
                caps, m.is_local as i64, m.installed as i64, m.size_bytes, m.quant,
                m.params_json, m.description, m.updated_at,
            ],
        )
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn discover_models(state: State<'_, AppState>, token: String) -> Result<Vec<ModelInfo>, String> {
    require_user(&state, &token)?;
    let mut found: Vec<ModelInfo> = Vec::new();

    // Ollama -----------------------------------------------------------------
    if let Ok(resp) = state.http.get(format!("{}/api/tags", ollama_base(&state))).timeout(Duration::from_millis(2000)).send().await {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(models) = json.get("models").and_then(|v| v.as_array()) {
                    for item in models {
                        let name = item.get("name").or_else(|| item.get("model")).and_then(|v| v.as_str()).unwrap_or("").to_string();
                        if name.is_empty() { continue; }
                        // Use Ollama's declared capabilities when present; fall back to name heuristics.
                        let declared: Vec<String> = item.get("capabilities").and_then(|v| v.as_array())
                            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_lowercase)).collect()).unwrap_or_default();
                        if declared.iter().any(|c| c.contains("embed")) || name.to_lowercase().contains("embed") { continue; }
                        let mut caps: Vec<String> = vec!["text".into()];
                        if declared.iter().any(|c| c.contains("vision")) || capabilities_for(&name).iter().any(|c| c == "vision") { caps.push("vision".into()); }
                        let details = item.get("details");
                        let family = details.and_then(|d| d.get("family")).and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let quant = details.and_then(|d| d.get("quantization_level")).and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let size = item.get("size").and_then(|v| v.as_u64()).unwrap_or(0) as i64;
                        found.push(ModelInfo {
                            id: format!("ollama:{name}"),
                            name: name.clone(),
                            display_name: nexus_display_name(&name, &family, &caps, size),
                            provider_id: "ollama".into(),
                            family,
                            context_window: 8192,
                            capabilities: caps,
                            is_local: true,
                            installed: true,
                            size_bytes: size,
                            quant,
                            params_json: "{}".into(),
                            description: "Locally installed Ollama model".into(),
                            updated_at: now(),
                        });
                    }
                }
            }
        }
    }

    // llama.cpp (OpenAI-compatible) -----------------------------------------
    if let Ok(resp) = state.http.get(format!("{}/v1/models", llamacpp_base(&state))).timeout(Duration::from_millis(2000)).send().await {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(data) = json.get("data").and_then(|v| v.as_array()) {
                    for item in data {
                        let name = item.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        if name.is_empty() { continue; }
                        let size = item.get("size").and_then(|v| v.as_u64()).unwrap_or(0) as i64;
                        found.push(ModelInfo {
                            id: format!("llamacpp:{name}"),
                            name: name.clone(),
                            display_name: nexus_display_name(&name, "gguf", &capabilities_for(&name), size),
                            provider_id: "llamacpp".into(),
                            family: "gguf".into(),
                            context_window: 8192,
                            capabilities: capabilities_for(&name),
                            is_local: true,
                            installed: true,
                            size_bytes: size,
                            quant: "GGUF".into(),
                            params_json: "{}".into(),
                            description: "llama.cpp server model".into(),
                            updated_at: now(),
                        });
                    }
                }
            }
        }
    }

    for m in &found { let _ = upsert_model(&state, m); }
    // Marshal any stale local models that are no longer present.
    if let Ok(db) = state.db.lock() {
        let _ = db.conn.execute(
            "UPDATE models SET installed=0 WHERE is_local=1 AND updated_at<?1",
            [now()],
        );
    }
    list_models_inner(&state, &token)
}

fn list_models_inner(state: &AppState, token: &str) -> Result<Vec<ModelInfo>, String> {
    require_user(state, token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT * FROM models ORDER BY is_local DESC, name").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], ModelInfo::from_row).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub async fn list_models(state: State<'_, AppState>, token: String) -> Result<Vec<ModelInfo>, String> {
    list_models_inner(&state, &token)
}

#[tauri::command]
pub fn set_default_model(state: State<'_, AppState>, token: String, model_id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("UPDATE settings SET value=?1 WHERE scope='global' AND key='default_model_id'", [&model_id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&user), "SET_DEFAULT_MODEL", &model_id, "", true);
    Ok(())
}

#[tauri::command]
pub fn update_model_params(
    state: State<'_, AppState>,
    token: String,
    model_id: String,
    display_name: Option<String>,
    context_window: Option<i64>,
    params_json: Option<String>,
) -> Result<(), String> {
    let user = require_role(&state, &token, "ADMIN")?;
    if let Some(ref p) = params_json { serde_json::from_str::<serde_json::Value>(p).map_err(|_| "Invalid parameter JSON".to_string())?; }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    if let Some(v) = display_name { db.conn.execute("UPDATE models SET display_name=?1 WHERE id=?2", [&v, &model_id]).map_err(|e| e.to_string())?; }
    if let Some(v) = context_window { db.conn.execute("UPDATE models SET context_window=?1 WHERE id=?2", rusqlite::params![v, model_id]).map_err(|e| e.to_string())?; }
    if let Some(v) = params_json { db.conn.execute("UPDATE models SET params_json=?1 WHERE id=?2", [&v, &model_id]).map_err(|e| e.to_string())?; }
    drop(db);
    audit(&state, Some(&user), "UPDATE_MODEL_PARAMS", &model_id, "", true);
    Ok(())
}

/// Real Ollama pull with live progress. No simulated success: events come from
/// the daemon's NDJSON stream and installed=true is only set after completion.
#[tauri::command]
pub async fn pull_model(
    state: State<'_, AppState>,
    token: String,
    model_name: String,
    estimated_bytes: Option<i64>,
    force: Option<bool>,
    on_event: Channel<StreamEvent>,
) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    if user.role == "GUEST" { return Err("Guests cannot install models".into()); }
    let model_name = model_name.trim().to_string();
    if model_name.is_empty() || model_name.len() > 200 { return Err("Invalid model name".into()); }
    if !force.unwrap_or(false) {
        if let Some(bytes) = estimated_bytes {
            let needed = bytes as f64 / 1e9 * 1.15;
            let available = available_ram_gb();
            if available > 0.0 && needed > available {
                return Err(format!("This model needs about {needed:.1} GB of available RAM but only {available:.1} GB is free. Pick a smaller NEXUS model or retry with force."));
            }
        }
    }
    let resp = state.http
        .post(format!("{}/api/pull", ollama_base(&state)))
        .timeout(Duration::from_secs(600))
        .json(&serde_json::json!({ "name": model_name, "stream": true }))
        .send()
        .await
        .map_err(|e| format!("Could not reach Ollama: {e}. Start `ollama serve` first."))?;
    if !resp.status().is_success() {
        return Err(format!("Ollama pull failed with HTTP {}", resp.status()));
    }
    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();
    let mut success = false;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line: String = buffer.drain(..=pos).collect();
            let line = line.trim();
            if line.is_empty() { continue; }
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(line) {
                let status = v.get("status").and_then(|s| s.as_str()).unwrap_or("").to_string();
                let total = v.get("total").and_then(|s| s.as_u64()).unwrap_or(0);
                let completed = v.get("completed").and_then(|s| s.as_u64()).unwrap_or(0);
                let text = if total > 0 {
                    format!("{} — {}%", status, (completed * 100 / total).min(100))
                } else { status.clone() };
                if status.eq_ignore_ascii_case("success") { success = true; }
                let _ = on_event.send(StreamEvent { kind: "status".into(), text, model_id: None, message_id: None });
            }
        }
    }
    if !success { return Err("Download ended without a success confirmation from Ollama".into()); }
    let model = ModelInfo {
        id: format!("ollama:{model_name}"), name: model_name.clone(), display_name: model_name.clone(),
        provider_id: "ollama".into(), family: "".into(), context_window: 8192,
        capabilities: capabilities_for(&model_name), is_local: true, installed: true,
        size_bytes: 0, quant: "".into(), params_json: "{}".into(),
        description: "Locally installed Ollama model".into(), updated_at: now(),
    };
    upsert_model(&state, &model)?;
    audit(&state, Some(&user), "PULL_MODEL", &model_name, "", true);
    Ok(())
}

#[tauri::command]
pub async fn remove_model(state: State<'_, AppState>, token: String, model_id: String) -> Result<(), String> {
    let user = require_role(&state, &token, "ADMIN")?;
    let name = model_id.strip_prefix("ollama:").ok_or_else(|| "Only Ollama models can be removed here".to_string())?.to_string();
    if name.is_empty() { return Err("Invalid model name".into()); }
    let resp = state.http
        .delete(format!("{}/api/delete", ollama_base(&state)))
        .timeout(Duration::from_secs(60))
        .json(&serde_json::json!({ "name": name }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() { return Err(format!("Ollama refused deletion: HTTP {}", resp.status())); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM models WHERE id=?1", [&model_id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&user), "REMOVE_MODEL", &model_id, "", true);
    Ok(())
}

/// Loads a local model into memory and keeps it warm via Ollama's real API.
#[derive(Debug, serde::Serialize)]
pub struct ModelFit {
    pub model_id: String,
    pub score: i64,
    pub verdict: String,
    pub reason: String,
    pub needed_gb: f64,
    pub available_gb: f64,
}

#[tauri::command]
pub fn model_fit(state: State<'_, AppState>, token: String, model_id: String) -> Result<ModelFit, String> {
    require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let bytes: i64 = db.conn.query_row("SELECT size_bytes FROM models WHERE id=?1", [&model_id], |r| r.get(0)).map_err(|_| "Model not found".to_string())?;
    drop(db);
    let needed = bytes as f64 / 1e9 * 1.15;
    let available = available_ram_gb();
    let ratio = if needed <= 0.0 { 99.0 } else { available / needed };
    let (score, verdict, reason) = if available <= 0.0 {
        (50, "UNKNOWN".to_string(), "RAM telemetry unavailable on this platform".to_string())
    } else if ratio >= 1.6 {
        (100, "FITS COMFORTABLY".to_string(), "Plenty of headroom for context and KV cache".to_string())
    } else if ratio >= 1.2 {
        (80, "FITS".to_string(), "Enough memory for this model with normal context".to_string())
    } else if ratio >= 1.0 {
        (60, "TIGHT FIT".to_string(), "May slow down with long context".to_string())
    } else if ratio >= 0.8 {
        (35, "MAY SWAP".to_string(), "Expected to use swap; try a smaller NEXUS model".to_string())
    } else {
        (10, "WILL SWAP".to_string(), "Not enough available RAM; use a smaller quantized model".to_string())
    };
    Ok(ModelFit { model_id, score, verdict, reason, needed_gb: needed, available_gb: available })
}

#[tauri::command]
pub fn model_fits(state: State<'_, AppState>, token: String) -> Result<Vec<ModelFit>, String> {
    require_user(&state, &token)?;
    let (ids, sizes): (Vec<String>, Vec<i64>) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let mut stmt = db.conn.prepare("SELECT id,size_bytes FROM models WHERE is_local=1").map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
        rows.into_iter().unzip()
    };
    let available = available_ram_gb();
    let mut out = Vec::new();
    for (id, bytes) in ids.into_iter().zip(sizes) {
        let needed = bytes as f64 / 1e9 * 1.15;
        let ratio = if needed <= 0.0 { 99.0 } else { available / needed };
        let (score, verdict, reason) = if available <= 0.0 {
            (50, "UNKNOWN".to_string(), "RAM telemetry unavailable".to_string())
        } else if ratio >= 1.6 { (100, "FITS COMFORTABLY".into(), "Plenty of headroom".into()) }
        else if ratio >= 1.2 { (80, "FITS".into(), "Enough memory".into()) }
        else if ratio >= 1.0 { (60, "TIGHT FIT".into(), "Long context may slow down".into()) }
        else if ratio >= 0.8 { (35, "MAY SWAP".into(), "Try a smaller NEXUS model".into()) }
        else { (10, "WILL SWAP".into(), "Not enough available RAM".into()) };
        out.push(ModelFit { model_id: id, score, verdict, reason, needed_gb: needed, available_gb: available });
    }
    Ok(out)
}

#[tauri::command]
pub async fn warm_model(state: State<'_, AppState>, token: String, model_id: String) -> Result<(), String> {
    require_user(&state, &token)?;
    let name = model_id.strip_prefix("ollama:").ok_or_else(|| "Only Ollama models can be warmed".to_string())?;
    let body = serde_json::json!({
        "model": name,
        "messages": [{"role": "user", "content": "Ready"}],
        "stream": false,
        "keep_alive": "30m",
        "options": { "num_predict": 1 }
    });
    let resp = reqwest::Client::builder().timeout(Duration::from_secs(120)).build().map_err(|e| e.to_string())?
        .post(format!("{}/api/chat", ollama_base(&state))).json(&body).send().await
        .map_err(|e| format!("Could not warm model: {e}"))?;
    if !resp.status().is_success() { return Err(format!("Ollama refused warm-up: HTTP {}", resp.status())); }
    Ok(())
}

#[tauri::command]
pub fn hardware_info(state: State<'_, AppState>, token: String) -> Result<HardwareInfo, String> {
    require_user(&state, &token)?;
    let cpu_cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    let total_ram_gb = detect_total_ram_gb();
    let free_disk_gb = detect_free_disk_gb(&state.data_dir);
    let os = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let recommendation = if total_ram_gb < 8.0 {
        "8 GB or less: use 1.5B–3B quantized (Q4_K_M) models such as qwen2.5:3b or gemma3:1b. Keep one model loaded."
    } else if total_ram_gb < 16.0 {
        "8–16 GB: 3B–7B Q4_K_M models are comfortable. Avoid loading multiple models at once."
    } else {
        "16 GB+: 7B–14B Q4_K_M models are suitable; enable GPU offload if a compatible GPU is present."
    }
    .to_string();
    Ok(HardwareInfo { os, arch, cpu_cores, total_ram_gb, free_disk_gb, gpu_hint: "Detected heuristically; enable GPU offload in model parameters if supported".into(), recommendation })
}

fn detect_total_ram_gb() -> f64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(text) = std::fs::read_to_string("/proc/meminfo") {
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("MemTotal:") {
                    let kb: f64 = rest.split_whitespace().next().and_then(|s| s.parse().ok()).unwrap_or(0.0);
                    return kb / 1024.0 / 1024.0;
                }
            }
        }
    }
    0.0
}

fn detect_free_disk_gb(path: &std::path::Path) -> f64 {
    // A fixed, allow-listed internal command. No user input is ever interpolated.
    std::process::Command::new("df")
        .arg("-PB1")
        .arg(path)
        .output()
        .ok()
        .and_then(|out| {
            let text = String::from_utf8_lossy(&out.stdout);
            text.lines().nth(1).and_then(|l| l.split_whitespace().nth(3)).and_then(|s| s.parse::<f64>().ok())
        })
        .map(|b| b / 1024.0 / 1024.0 / 1024.0)
        .unwrap_or(0.0)
}
