//! Inspectability layer: exact prompt assembly, inference timing and a privacy ledger.
//! Nothing here stores credentials or raw API keys.

use crate::commands::require_user;
use crate::db::models::{now, ChatMessage};
use crate::state::AppState;
use serde::Serialize;
use tauri::State;

#[derive(Debug, Serialize)]
pub struct PromptTrace {
    pub id: String,
    pub message_id: Option<String>,
    pub conversation_id: String,
    pub model_id: Option<String>,
    pub provider: String,
    pub provider_path: String,
    pub system_prompt: String,
    pub prompt_messages_json: String,
    pub context_tokens: i64,
    pub ttft_ms: i64,
    pub elapsed_ms: i64,
    pub prompt_tokens: i64,
    pub completion_tokens: i64,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
pub struct PrivacyEvent {
    pub id: String,
    pub user_id: String,
    pub kind: String,
    pub target: String,
    pub details: String,
    pub created_at: String,
}

pub fn record_trace(
    state: &AppState,
    message_id: &str,
    conversation_id: &str,
    model_id: &str,
    provider: &str,
    local: bool,
    system: &str,
    messages: &[ChatMessage],
    context: i64,
    prompt_tokens: i64,
    completion_tokens: i64,
    ttft_ms: i64,
    elapsed_ms: i64,
) {
    if let Ok(db) = state.db.lock() {
        let prompt_json = serde_json::to_string(messages).unwrap_or_else(|_| "[]".into());
        let _ = db.conn.execute(
            "INSERT INTO inference_traces (id,message_id,conversation_id,model_id,provider,provider_path,system_prompt,prompt_messages_json,context_tokens,ttft_ms,elapsed_ms,prompt_tokens,completion_tokens,created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            rusqlite::params![
                uuid::Uuid::new_v4().to_string(), message_id, conversation_id, model_id, provider,
                if local { "local" } else { "cloud" }, system, prompt_json, context, ttft_ms,
                elapsed_ms, prompt_tokens, completion_tokens, now(),
            ],
        );
    }
}

pub fn record_privacy(state: &AppState, user_id: &str, kind: &str, target: &str, details: &str) {
    if let Ok(db) = state.db.lock() {
        let _ = db.conn.execute(
            "INSERT INTO privacy_events (id,user_id,kind,target,details,created_at) VALUES (?1,?2,?3,?4,?5,?6)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), user_id, kind, target, details, now()],
        );
    }
}

#[tauri::command]
pub fn get_prompt_trace(state: State<'_, AppState>, token: String, message_id: String) -> Result<Option<PromptTrace>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare(
        "SELECT t.* FROM inference_traces t JOIN conversations c ON c.id=t.conversation_id
         WHERE t.message_id=?1 AND c.user_id=?2 ORDER BY t.created_at DESC LIMIT 1",
    ).map_err(|e| e.to_string())?;
    let row = stmt.query_row(rusqlite::params![message_id, user.id], |r| {
        let sys: String = r.get("system_prompt")?;
        let prompt: String = r.get("prompt_messages_json")?;
        Ok(PromptTrace {
            id: r.get("id")?, message_id: r.get("message_id")?, conversation_id: r.get("conversation_id")?,
            model_id: r.get("model_id")?, provider: r.get("provider")?, provider_path: r.get("provider_path")?,
            system_prompt: sys.chars().take(20000).collect(),
            prompt_messages_json: prompt.chars().take(40000).collect(),
            context_tokens: r.get("context_tokens")?, ttft_ms: r.get("ttft_ms")?, elapsed_ms: r.get("elapsed_ms")?,
            prompt_tokens: r.get("prompt_tokens")?, completion_tokens: r.get("completion_tokens")?,
            created_at: r.get("created_at")?,
        })
    });
    match row {
        Ok(t) => Ok(Some(t)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn list_traces(state: State<'_, AppState>, token: String, conversation_id: String) -> Result<Vec<PromptTrace>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare(
        "SELECT t.* FROM inference_traces t JOIN conversations c ON c.id=t.conversation_id
         WHERE t.conversation_id=?1 AND c.user_id=?2 ORDER BY t.created_at DESC LIMIT 50",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map(rusqlite::params![conversation_id, user.id], |r| Ok(PromptTrace {
        id: r.get("id")?, message_id: r.get("message_id")?, conversation_id: r.get("conversation_id")?,
        model_id: r.get("model_id")?, provider: r.get("provider")?, provider_path: r.get("provider_path")?,
        system_prompt: r.get::<_, String>("system_prompt")?.chars().take(20000).collect(),
        prompt_messages_json: r.get::<_, String>("prompt_messages_json")?.chars().take(40000).collect(),
        context_tokens: r.get("context_tokens")?, ttft_ms: r.get("ttft_ms")?, elapsed_ms: r.get("elapsed_ms")?,
        prompt_tokens: r.get("prompt_tokens")?, completion_tokens: r.get("completion_tokens")?,
        created_at: r.get("created_at")?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn privacy_ledger(state: State<'_, AppState>, token: String, limit: Option<i64>) -> Result<Vec<PrivacyEvent>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT * FROM privacy_events WHERE user_id=?1 ORDER BY created_at DESC LIMIT ?2").map_err(|e| e.to_string())?;
    let rows = stmt.query_map(rusqlite::params![user.id, limit.unwrap_or(100).clamp(1, 500)], |r| Ok(PrivacyEvent {
        id: r.get(0)?, user_id: r.get(1)?, kind: r.get(2)?, target: r.get(3)?, details: r.get(4)?, created_at: r.get(5)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn export_trace(state: State<'_, AppState>, token: String, conversation_id: String) -> Result<String, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let count: i64 = db.conn.query_row("SELECT COUNT(*) FROM conversations WHERE id=?1 AND user_id=?2", rusqlite::params![conversation_id, user.id], |r| r.get(0)).map_err(|e| e.to_string())?;
    if count == 0 { return Err("Conversation not found".into()); }
    let mut traces = Vec::new();
    if let Ok(mut stmt) = db.conn.prepare("SELECT * FROM inference_traces WHERE conversation_id=?1 ORDER BY created_at") {
        if let Ok(rows) = stmt.query_map([&conversation_id], |r| Ok(serde_json::json!({
            "id": r.get::<_, String>(0)?,
            "model_id": r.get::<_, Option<String>>(3)?,
            "provider": r.get::<_, String>(4)?,
            "provider_path": r.get::<_, String>(5)?,
            "system_prompt": r.get::<_, String>(6)?,
            "prompt_messages": r.get::<_, String>(7)?,
            "context_tokens": r.get::<_, i64>(8)?,
            "ttft_ms": r.get::<_, i64>(9)?,
            "elapsed_ms": r.get::<_, i64>(10)?,
            "prompt_tokens": r.get::<_, i64>(11)?,
            "completion_tokens": r.get::<_, i64>(12)?,
            "created_at": r.get::<_, String>(13)?,
        }))) {
            for row in rows.flatten() { traces.push(row); }
        }
    }
    let mut events = Vec::new();
    if let Ok(mut stmt) = db.conn.prepare("SELECT kind,target,details,created_at FROM privacy_events WHERE user_id=?1 ORDER BY created_at") {
        if let Ok(rows) = stmt.query_map([&user.id], |r| Ok(serde_json::json!({
            "kind": r.get::<_, String>(0)?, "target": r.get::<_, String>(1)?,
            "details": r.get::<_, String>(2)?, "created_at": r.get::<_, String>(3)?,
        }))) {
            for row in rows.flatten() { events.push(row); }
        }
    }
    Ok(serde_json::to_string_pretty(&serde_json::json!({
        "format": "nexus-inference-trace",
        "conversation_id": conversation_id,
        "traces": traces,
        "privacy_ledger": events,
    })).map_err(|e| e.to_string())?)
}
