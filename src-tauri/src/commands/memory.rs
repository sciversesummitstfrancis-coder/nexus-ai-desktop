//! Optional local semantic memory. Uses Ollama's real embedding endpoint;
//! if no embedding model is available, commands return an honest error.

use crate::commands::require_user;
use crate::db::models::{now, Memory};
use crate::state::AppState;
use serde::Serialize;
use std::time::Duration;
use tauri::State;

#[derive(Debug, Serialize)]
pub struct MemoryHit {
    pub memory: Memory,
    pub score: f64,
}

fn embedding_base(state: &AppState) -> String {
    match state.db.lock() {
        Ok(db) => {
            let v: String = db.conn.query_row("SELECT value FROM settings WHERE scope='global' AND key='ollama_base_url'", [], |r| r.get(0)).unwrap_or_default();
            if v.is_empty() { "http://127.0.0.1:11434".into() } else { v }
        }
        Err(_) => "http://127.0.0.1:11434".into(),
    }
}

async fn embed(state: &AppState, text: &str) -> Result<Vec<f64>, String> {
    let resp = reqwest::Client::builder().timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())?
        .post(format!("{}/api/embed", embedding_base(state)))
        .json(&serde_json::json!({ "model": "nomic-embed-text", "input": text }))
        .send().await.map_err(|e| format!("Embedding model unavailable: {e}"))?;
    if !resp.status().is_success() { return Err(format!("Embedding endpoint returned HTTP {}", resp.status())); }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let vec = json.get("embeddings").and_then(|v| v.as_array()).and_then(|a| a.first())
        .and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_f64()).collect::<Vec<_>>())
        .ok_or_else(|| "Embedding model returned no vector".to_string())?;
    if vec.is_empty() { return Err("Empty embedding vector".into()); }
    Ok(vec)
}

fn cosine(a: &[f64], b: &[f64]) -> f64 {
    let n = a.len().min(b.len());
    let mut dot = 0.0; let mut na = 0.0; let mut nb = 0.0;
    for i in 0..n { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    if na == 0.0 || nb == 0.0 { 0.0 } else { dot / (na.sqrt() * nb.sqrt()) }
}

#[tauri::command]
pub async fn index_memory(state: State<'_, AppState>, token: String, memory_id: String, text: String) -> Result<bool, String> {
    require_user(&state, &token)?;
    let vector = match embed(&state, &text).await { Ok(v) => v, Err(_) => return Ok(false) };
    let json = serde_json::to_string(&vector).map_err(|e| e.to_string())?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute(
        "INSERT INTO memory_embeddings (memory_id,model,vector,created_at) VALUES (?1,'nomic-embed-text',?2,?3)
         ON CONFLICT(memory_id) DO UPDATE SET vector=excluded.vector,created_at=excluded.created_at",
        rusqlite::params![memory_id, json, now()],
    ).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn search_memories_semantic(state: State<'_, AppState>, token: String, query: String, limit: Option<i64>) -> Result<Vec<MemoryHit>, String> {
    let user = require_user(&state, &token)?;
    let q = embed(&state, &query).await?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare(
        "SELECT m.*,e.vector FROM memories m JOIN memory_embeddings e ON e.memory_id=m.id WHERE m.user_id=?1",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map([&user.id], |r| {
        let memory = Memory::from_row(r)?;
        let vector: String = r.get("vector")?;
        Ok((memory, vector))
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    let mut hits: Vec<MemoryHit> = rows.into_iter().filter_map(|(memory, v)| {
        let vec: Vec<f64> = serde_json::from_str(&v).ok()?;
        Some(MemoryHit { score: cosine(&q, &vec), memory })
    }).collect();
    hits.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    hits.truncate(limit.unwrap_or(6).clamp(1, 20) as usize);
    Ok(hits)
}
