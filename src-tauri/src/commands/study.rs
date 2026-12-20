//! NEXUS Study — notes, generated flashcards/quizzes/mind maps and deadlines.
//! Generation uses the selected LOCAL model. No provider key is ever required.

use crate::commands::{audit, require_user};
use crate::db::models::{now, User};
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::State;

#[derive(Debug, Serialize)]
pub struct Note {
    pub id: String, pub user_id: String, pub project_id: Option<String>, pub title: String,
    pub content: String, pub created_at: String, pub updated_at: String,
}
#[derive(Debug, Serialize)]
pub struct Flashcard {
    pub id: String, pub project_id: Option<String>, pub front: String, pub back: String,
    pub ease: f64, pub interval_days: f64, pub reps: i64, pub due_at: String,
}
#[derive(Debug, Serialize)]
pub struct Quiz {
    pub id: String, pub project_id: Option<String>, pub title: String,
    pub questions_json: String, pub created_at: String,
}
#[derive(Debug, Serialize)]
pub struct Mindmap {
    pub id: String, pub project_id: Option<String>, pub title: String,
    pub mermaid: String, pub outline: String, pub updated_at: String,
}
#[derive(Debug, Serialize)]
pub struct CalendarEvent {
    pub id: String, pub project_id: Option<String>, pub title: String,
    pub due_at: String, pub source: String,
}
#[derive(Debug, Serialize)]
pub struct StudyPackResult {
    pub cards: usize, pub questions: usize, pub deadlines: usize, pub mindmap: String,
}

#[derive(Debug, Deserialize, Serialize)]
struct GeneratedPack {
    #[serde(default)]
    flashcards: Vec<GeneratedCard>,
    #[serde(default)]
    quiz: Vec<GeneratedQuestion>,
    #[serde(default)]
    outline: String,
    #[serde(default)]
    mindmap: String,
    #[serde(default)]
    deadlines: Vec<GeneratedDeadline>,
}
#[derive(Debug, Deserialize, Serialize)]
struct GeneratedCard { front: String, back: String }
#[derive(Debug, Deserialize, Serialize)]
struct GeneratedQuestion { q: String, #[serde(default)] options: Vec<String>, answer: String }
#[derive(Debug, Deserialize, Serialize)]
struct GeneratedDeadline { title: String, due_at: String }

fn setting(db: &crate::db::Db, key: &str) -> String {
    db.conn.query_row("SELECT value FROM settings WHERE scope='global' AND user_id IS NULL AND key=?1 ORDER BY rowid DESC", [key], |r| r.get(0)).unwrap_or_default()
}

fn source_text(state: &AppState, user: &User, source_type: &str, source_id: &str) -> Result<String, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut text = String::new();
    match source_type {
        "note" => {
            text = db.conn.query_row("SELECT content FROM notes WHERE id=?1 AND user_id=?2", rusqlite::params![source_id, user.id], |r| r.get(0)).map_err(|_| "Note not found".to_string())?;
        }
        "conversation" => {
            let mut stmt = db.conn.prepare("SELECT content FROM messages WHERE conversation_id=?1 AND branch='main' ORDER BY rowid DESC LIMIT 20").map_err(|e| e.to_string())?;
            let rows = stmt.query_map([source_id], |r| r.get::<_, String>(0)).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
            text = rows.into_iter().rev().collect::<Vec<_>>().join("\n\n");
        }
        "document" => {
            let mut stmt = db.conn.prepare("SELECT stored_path FROM attachments WHERE conversation_id=?1 LIMIT 20").map_err(|e| e.to_string())?;
            let paths = stmt.query_map([source_id], |r| r.get::<_, String>(0)).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
            for p in paths { if let Ok(t) = std::fs::read_to_string(p) { text.push_str(&t); text.push_str("\n\n"); } }
        }
        other => return Err(format!("Unknown study source: {other}")),
    }
    if text.trim().is_empty() { return Err("This source has no text to study".into()); }
    Ok(text.chars().take(24000).collect())
}

fn field_str(v: &serde_json::Value, keys: &[&str]) -> String {
    for k in keys {
        if let Some(s) = v.get(*k).and_then(|x| x.as_str()) { return s.to_string(); }
    }
    String::new()
}

fn any_string(v: Option<&serde_json::Value>) -> String {
    match v {
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Array(a)) => a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect::<Vec<_>>().join("\n- "),
        Some(other) => serde_json::to_string_pretty(other).unwrap_or_default(),
        None => String::new(),
    }
}

fn mermaid_from_value(v: Option<&serde_json::Value>) -> String {
    match v {
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Object(_)) => {
            let mut lines = vec!["flowchart TD".to_string()];
            fn walk(node: &serde_json::Value, parent: Option<&str>, lines: &mut Vec<String>) {
                let name = field_str(node, &["name", "title", "label", "root"]);
                if name.is_empty() { return; }
                let id = name.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>();
                lines.push(format!("  {id}[\"{name}\"]"));
                if let Some(p) = parent { lines.push(format!("  {p} --> {id}")); }
                if let Some(children) = node.get("children").and_then(|c| c.as_array()) {
                    for child in children { walk(child, Some(&id), lines); }
                }
            }
            walk(v.unwrap(), None, &mut lines);
            lines.join("\n")
        }
        _ => String::new(),
    }
}

fn parse_pack(raw: &str) -> Result<GeneratedPack, String> {
    let clean = raw.trim().trim_start_matches("```json").trim_start_matches("```").trim_end_matches("```").trim();
    let start = clean.find('{').ok_or_else(|| "Model did not return JSON".to_string())?;
    let end = clean.rfind('}').ok_or_else(|| "Model did not return JSON".to_string())?;
    let v: serde_json::Value = serde_json::from_str(&clean[start..=end]).map_err(|e| format!("Could not parse study pack: {e}"))?;
    let arr = |key: &str| v.get(key).and_then(|x| x.as_array()).cloned().unwrap_or_default();
    let flashcards = arr("flashcards").into_iter().map(|c| GeneratedCard {
        front: field_str(&c, &["front", "question", "q"]),
        back: field_str(&c, &["back", "answer", "a"]),
    }).filter(|c| !c.front.is_empty()).collect();
    let quiz = arr("quiz").into_iter().map(|q| GeneratedQuestion {
        q: field_str(&q, &["q", "question", "front"]),
        options: q.get("options").and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default(),
        answer: field_str(&q, &["answer", "a", "back"]),
    }).filter(|q| !q.q.is_empty()).collect();
    let deadlines = arr("deadlines").into_iter().map(|d| GeneratedDeadline {
        title: field_str(&d, &["title", "name"]),
        due_at: field_str(&d, &["due_at", "date", "due"]),
    }).filter(|d| !d.title.is_empty()).collect();
    Ok(GeneratedPack {
        flashcards,
        quiz,
        outline: any_string(v.get("outline")),
        mindmap: mermaid_from_value(v.get("mindmap")),
        deadlines,
    })
}

#[tauri::command]
pub async fn generate_study_pack(
    state: State<'_, AppState>, token: String, source_type: String,
    source_id: String, project_id: Option<String>, title: Option<String>,
) -> Result<StudyPackResult, String> {
    let user = require_user(&state, &token)?;
    let text = source_text(&state, &user, &source_type, &source_id)?;
    let (model_name, base) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let id = setting(&db, "default_model_id");
        let row: Option<(String, i64)> = if id.is_empty() { None } else {
            db.conn.query_row("SELECT name,is_local FROM models WHERE id=?1", [&id], |r| Ok((r.get(0)?, r.get(1)?))).ok()
        };
        let row = row.or_else(|| db.conn.query_row("SELECT name,is_local FROM models WHERE is_local=1 AND installed=1 ORDER BY name LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?))).ok())
            .ok_or_else(|| "Install and select a local NEXUS model first".to_string())?;
        if row.1 == 0 { return Err("Study generation requires a local model".into()); }
        (row.0, setting(&db, "ollama_base_url"))
    };
    let base = if base.is_empty() { "http://127.0.0.1:11434".into() } else { base };
    let system = "You are a study assistant. Return ONLY valid JSON with keys: flashcards (array of {front,back}), quiz (array of {q,options,answer}), outline (string), mindmap (Mermaid flowchart string), deadlines (array of {title,due_at} where due_at is YYYY-MM-DD or empty). Do not include markdown fences.";
    let mut body = serde_json::json!({
        "model": model_name, "stream": false, "format": "json",
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": format!("Create a compact study pack from this material:\n\n{text}")}
        ],
        "options": { "temperature": 0.2, "num_ctx": 8192, "num_predict": 2048 }
    });
    let client = reqwest::Client::builder().timeout(Duration::from_secs(180)).build().map_err(|e| e.to_string())?;
    let mut response = client.post(format!("{base}/api/chat")).json(&body).send().await;
    // Some local endpoints do not support JSON mode — retry without it.
    if response.as_ref().map(|r| !r.status().is_success()).unwrap_or(false) {
        body.as_object_mut().and_then(|o| o.remove("format"));
        response = client.post(format!("{base}/api/chat")).json(&body).send().await;
    }
    let raw = response.map_err(|e| format!("Ollama request failed: {e}"))?
        .json::<serde_json::Value>().await.map_err(|e| e.to_string())?;
    let content = raw.get("message").and_then(|m| m.get("content")).and_then(|c| c.as_str()).unwrap_or("");
    if content.trim().is_empty() {
        return Err("Local model returned an empty response. Retry, or select a different NEXUS model.".into());
    }
    let pack = parse_pack(content)?;

    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let ts = now();
    let pack_title = title.unwrap_or_else(|| format!("Study pack · {}", chrono::Utc::now().format("%Y-%m-%d")));
    for c in &pack.flashcards {
        let _ = db.conn.execute("INSERT INTO flashcards (id,user_id,project_id,source_type,source_id,front,back,ease,interval_days,reps,due_at,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,2.5,0,0,?8,?8)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, project_id, source_type, source_id, c.front, c.back, ts]);
    }
    let questions = serde_json::to_string(&pack.quiz).map_err(|e| e.to_string())?;
    let quiz_id = uuid::Uuid::new_v4().to_string();
    let _ = db.conn.execute("INSERT INTO quizzes (id,user_id,project_id,title,questions_json,created_at) VALUES (?1,?2,?3,?4,?5,?6)",
        rusqlite::params![quiz_id, user.id, project_id, pack_title, questions, ts]);
    let map_id = uuid::Uuid::new_v4().to_string();
    let _ = db.conn.execute("INSERT INTO mindmaps (id,user_id,project_id,title,mermaid,outline,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)",
        rusqlite::params![map_id, user.id, project_id, pack_title, pack.mindmap, pack.outline, ts]);
    let mut deadlines = 0usize;
    for d in &pack.deadlines {
        let date = chrono::NaiveDate::parse_from_str(&d.due_at, "%Y-%m-%d").ok();
        if let Some(date) = date {
            let due = date.and_hms_opt(9, 0, 0).unwrap().and_utc().to_rfc3339();
            let _ = db.conn.execute("INSERT INTO calendar_events (id,user_id,project_id,title,due_at,source,created_at) VALUES (?1,?2,?3,?4,?5,'generated',?6)",
                rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, project_id, d.title, due, ts]);
            deadlines += 1;
        }
    }
    drop(db);
    audit(&state, Some(&user), "GENERATE_STUDY_PACK", &source_id, &source_type, true);
    Ok(StudyPackResult { cards: pack.flashcards.len(), questions: pack.quiz.len(), deadlines, mindmap: pack.mindmap })
}

#[derive(Debug, Serialize)]
pub struct Sketch {
    pub id: String,
    pub project_id: Option<String>,
    pub name: String,
    pub data: String,
    pub updated_at: String,
}

#[tauri::command]
pub fn save_sketch(state: State<'_, AppState>, token: String, id: Option<String>, name: String, data: String, project_id: Option<String>) -> Result<Sketch, String> {
    let user = require_user(&state, &token)?;
    if data.len() > 8 * 1024 * 1024 { return Err("Sketch is too large".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let id = id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let ts = now();
    db.conn.execute("INSERT INTO sketches (id,user_id,project_id,name,data,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6) ON CONFLICT(id) DO UPDATE SET name=excluded.name,data=excluded.data,updated_at=excluded.updated_at",
        rusqlite::params![id, user.id, project_id, name, data, ts]).map_err(|e| e.to_string())?;
    db.conn.query_row("SELECT id,project_id,name,data,updated_at FROM sketches WHERE id=?1", [&id], |r| Ok(Sketch { id: r.get(0)?, project_id: r.get(1)?, name: r.get(2)?, data: r.get(3)?, updated_at: r.get(4)? })).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_sketches(state: State<'_, AppState>, token: String) -> Result<Vec<Sketch>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,project_id,name,data,updated_at FROM sketches WHERE user_id=?1 ORDER BY updated_at DESC LIMIT 50").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([user.id], |r| Ok(Sketch { id: r.get(0)?, project_id: r.get(1)?, name: r.get(2)?, data: r.get(3)?, updated_at: r.get(4)? })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn delete_sketch(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM sketches WHERE id=?1 AND user_id=?2", rusqlite::params![id, user.id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn compare_documents(
    state: State<'_, AppState>, token: String,
    title_a: String, content_a: String, title_b: String, content_b: String,
) -> Result<String, String> {
    require_user(&state, &token)?;
    let (model_name, base) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let id: String = setting(&db, "default_model_id");
        let row: Option<(String, i64)> = if id.is_empty() { None } else {
            db.conn.query_row("SELECT name,is_local FROM models WHERE id=?1", [&id], |r| Ok((r.get(0)?, r.get(1)?))).ok()
        };
        let row = row.or_else(|| db.conn.query_row("SELECT name,is_local FROM models WHERE is_local=1 AND installed=1 ORDER BY name LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?))).ok())
            .ok_or_else(|| "Select a local NEXUS model first".to_string())?;
        if row.1 == 0 { return Err("Document comparison requires a local model".into()); }
        (row.0, setting(&db, "ollama_base_url"))
    };
    let base = if base.is_empty() { "http://127.0.0.1:11434".into() } else { base };
    let body = serde_json::json!({
        "model": model_name, "stream": false,
        "system": "Compare two documents. Return concise Markdown with: Shared points, Differences, Contradictions, Unique to A, Unique to B. Cite the document title for each claim. Do not invent content.",
        "prompt": format!("DOCUMENT A — {title_a}:\n{}\n\nDOCUMENT B — {title_b}:\n{}", content_a.chars().take(12000).collect::<String>(), content_b.chars().take(12000).collect::<String>()),
        "options": { "temperature": 0.2, "num_ctx": 8192, "num_predict": 1600 }
    });
    let raw = reqwest::Client::builder().timeout(Duration::from_secs(180)).build().map_err(|e| e.to_string())?
        .post(format!("{base}/api/chat")).json(&body).send().await.map_err(|e| format!("Ollama request failed: {e}"))?
        .json::<serde_json::Value>().await.map_err(|e| e.to_string())?;
    let text = raw.get("message").and_then(|m| m.get("content")).and_then(|c| c.as_str()).unwrap_or("").to_string();
    if text.trim().is_empty() { return Err("Local model returned an empty comparison".into()); }
    Ok(text)
}

#[tauri::command]
pub fn list_notes(state: State<'_, AppState>, token: String, project_id: Option<String>) -> Result<Vec<Note>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let sql = if project_id.is_some() { "SELECT * FROM notes WHERE user_id=?1 AND project_id=?2 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200" } else { "SELECT * FROM notes WHERE user_id=?1 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200" };
    let mut stmt = db.conn.prepare(sql).map_err(|e| e.to_string())?;
    let rows = if let Some(pid) = project_id { stmt.query_map(rusqlite::params![user.id, pid], row_note) } else { stmt.query_map([user.id], row_note) }.map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

fn row_note(r: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
    Ok(Note { id: r.get(0)?, user_id: r.get(1)?, project_id: r.get(2)?, title: r.get(3)?, content: r.get(4)?, created_at: r.get(5)?, updated_at: r.get(6)? })
}

#[tauri::command]
pub fn save_note(state: State<'_, AppState>, token: String, id: Option<String>, title: String, content: String, project_id: Option<String>) -> Result<Note, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let id = id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let ts = now();
    db.conn.execute("INSERT INTO notes (id,user_id,project_id,title,content,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6) ON CONFLICT(id) DO UPDATE SET title=excluded.title,content=excluded.content,updated_at=excluded.updated_at",
        rusqlite::params![id, user.id, project_id, title, content, ts]).map_err(|e| e.to_string())?;
    db.conn.query_row("SELECT * FROM notes WHERE id=?1", [&id], row_note).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_note(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("UPDATE notes SET deleted_at=?1 WHERE id=?2 AND user_id=?3", rusqlite::params![now(), id, user.id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_flashcards(state: State<'_, AppState>, token: String, due_only: Option<bool>) -> Result<Vec<Flashcard>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let sql = if due_only.unwrap_or(false) { "SELECT id,project_id,front,back,ease,interval_days,reps,due_at FROM flashcards WHERE user_id=?1 AND due_at<=?2 ORDER BY due_at LIMIT 300" } else { "SELECT id,project_id,front,back,ease,interval_days,reps,due_at FROM flashcards WHERE user_id=?1 ORDER BY due_at LIMIT 300" };
    let mut stmt = db.conn.prepare(sql).map_err(|e| e.to_string())?;
    let rows = if due_only.unwrap_or(false) { stmt.query_map(rusqlite::params![user.id, now()], row_card) } else { stmt.query_map([user.id], row_card) }.map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}
fn row_card(r: &rusqlite::Row<'_>) -> rusqlite::Result<Flashcard> {
    Ok(Flashcard { id: r.get(0)?, project_id: r.get(1)?, front: r.get(2)?, back: r.get(3)?, ease: r.get(4)?, interval_days: r.get(5)?, reps: r.get(6)?, due_at: r.get(7)? })
}

#[tauri::command]
pub fn review_flashcard(state: State<'_, AppState>, token: String, id: String, quality: i64) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let q = quality.clamp(0, 5) as f64;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let (ease, interval, reps): (f64, f64, i64) = db.conn.query_row("SELECT ease,interval_days,reps FROM flashcards WHERE id=?1 AND user_id=?2", rusqlite::params![id, user.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(|_| "Card not found".to_string())?;
    let ease = (ease + 0.1 - (5.0 - q) * (0.08 + (5.0 - q) * 0.02)).max(1.3);
    let (interval, reps) = if q >= 3.0 { (if reps == 0 { 1.0 } else { (interval * ease).max(1.0) }, reps + 1) } else { (1.0, 0) };
    let due = chrono::Utc::now() + chrono::Duration::days(interval as i64);
    db.conn.execute("UPDATE flashcards SET ease=?1,interval_days=?2,reps=?3,due_at=?4 WHERE id=?5", rusqlite::params![ease, interval, reps, due.to_rfc3339(), id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_quizzes(state: State<'_, AppState>, token: String) -> Result<Vec<Quiz>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,project_id,title,questions_json,created_at FROM quizzes WHERE user_id=?1 ORDER BY created_at DESC LIMIT 50").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([user.id], |r| Ok(Quiz { id: r.get(0)?, project_id: r.get(1)?, title: r.get(2)?, questions_json: r.get(3)?, created_at: r.get(4)? })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn list_mindmaps(state: State<'_, AppState>, token: String) -> Result<Vec<Mindmap>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,project_id,title,mermaid,outline,updated_at FROM mindmaps WHERE user_id=?1 ORDER BY updated_at DESC LIMIT 50").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([user.id], |r| Ok(Mindmap { id: r.get(0)?, project_id: r.get(1)?, title: r.get(2)?, mermaid: r.get(3)?, outline: r.get(4)?, updated_at: r.get(5)? })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn list_calendar_events(state: State<'_, AppState>, token: String) -> Result<Vec<CalendarEvent>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,project_id,title,due_at,source FROM calendar_events WHERE user_id=?1 ORDER BY due_at LIMIT 100").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([user.id], |r| Ok(CalendarEvent { id: r.get(0)?, project_id: r.get(1)?, title: r.get(2)?, due_at: r.get(3)?, source: r.get(4)? })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn add_calendar_event(state: State<'_, AppState>, token: String, title: String, due_at: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let date = chrono::NaiveDate::parse_from_str(&due_at, "%Y-%m-%d").map_err(|_| "Use YYYY-MM-DD".to_string())?;
    let due = date.and_hms_opt(9, 0, 0).unwrap().and_utc().to_rfc3339();
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("INSERT INTO calendar_events (id,user_id,project_id,title,due_at,source,created_at) VALUES (?1,?2,NULL,?3,?4,'manual',?5)",
        rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, title, due, now()]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_calendar_event(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM calendar_events WHERE id=?1 AND user_id=?2", rusqlite::params![id, user.id]).map_err(|e| e.to_string())?;
    Ok(())
}


#[tauri::command]
pub fn list_trashed_notes(state: State<'_, AppState>, token: String) -> Result<Vec<Note>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT * FROM notes WHERE user_id=?1 AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 200").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([user.id], row_note).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn restore_note(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("UPDATE notes SET deleted_at=NULL WHERE id=?1 AND user_id=?2", rusqlite::params![id, user.id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct CanvasNode { pub id: String, pub note_id: String, pub x: f64, pub y: f64 }

#[tauri::command]
pub fn list_canvas_nodes(state: State<'_, AppState>, token: String) -> Result<Vec<CanvasNode>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,note_id,x,y FROM canvas_nodes WHERE user_id=?1").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([user.id], |r| Ok(CanvasNode { id: r.get(0)?, note_id: r.get(1)?, x: r.get(2)?, y: r.get(3)? })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn save_canvas_node(state: State<'_, AppState>, token: String, note_id: String, x: f64, y: f64) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("INSERT INTO canvas_nodes (id,user_id,note_id,x,y,updated_at) VALUES (?1,?2,?3,?4,?5,?6) ON CONFLICT(note_id) DO UPDATE SET x=excluded.x,y=excluded.y,updated_at=excluded.updated_at",
        rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, note_id, x, y, now()]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn export_workspace(state: State<'_, AppState>, token: String) -> Result<String, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut out = serde_json::json!({ "format": "nexus-workspace", "version": 1, "exported_at": now() });
    let tables = [("notes", "SELECT id,title,content,created_at,updated_at FROM notes WHERE user_id=?1"),
                  ("flashcards", "SELECT front,back,ease,interval_days,reps,due_at FROM flashcards WHERE user_id=?1"),
                  ("quizzes", "SELECT title,questions_json,created_at FROM quizzes WHERE user_id=?1"),
                  ("mindmaps", "SELECT title,mermaid,outline,created_at FROM mindmaps WHERE user_id=?1"),
                  ("sketches", "SELECT name,data,created_at FROM sketches WHERE user_id=?1"),
                  ("events", "SELECT title,due_at,source FROM calendar_events WHERE user_id=?1")];
    for (key, sql) in tables {
        let mut stmt = db.conn.prepare(sql).map_err(|e| e.to_string())?;
        let cols = stmt.column_count();
        let rows: Vec<serde_json::Value> = stmt.query_map([&user.id], |r| {
            let mut arr = Vec::new();
            for i in 0..cols { arr.push(serde_json::Value::String(r.get::<_, String>(i)?)); }
            Ok(serde_json::Value::Array(arr))
        }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
        out[key] = serde_json::Value::Array(rows);
    }
    drop(db);
    Ok(serde_json::to_string_pretty(&out).map_err(|e| e.to_string())?)
}

#[tauri::command]
pub fn import_workspace(state: State<'_, AppState>, token: String, json: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let v: serde_json::Value = serde_json::from_str(&json).map_err(|e| format!("Invalid workspace file: {e}"))?;
    if v.get("format").and_then(|x| x.as_str()) != Some("nexus-workspace") { return Err("Not a NEXUS workspace bundle".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let ts = now();
    let get = |key: &str| v.get(key).and_then(|x| x.as_array()).cloned().unwrap_or_default();
    for row in get("notes") {
        let empty: Vec<serde_json::Value> = Vec::new();
        let a = row.as_array().unwrap_or(&empty);
        if a.len() < 3 { continue; }
        let _ = db.conn.execute("INSERT INTO notes (id,user_id,title,content,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, a[1].as_str().unwrap_or(""), a[2].as_str().unwrap_or(""), ts, ts]);
    }
    for row in get("flashcards") {
        let empty: Vec<serde_json::Value> = Vec::new();
        let a = row.as_array().unwrap_or(&empty);
        if a.len() < 6 { continue; }
        let _ = db.conn.execute("INSERT INTO flashcards (id,user_id,front,back,ease,interval_days,reps,due_at,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?8)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, a[0].as_str().unwrap_or(""), a[1].as_str().unwrap_or(""),
                a[2].as_str().unwrap_or("2.5").parse::<f64>().unwrap_or(2.5), a[3].as_str().unwrap_or("0").parse::<f64>().unwrap_or(0.0),
                a[4].as_str().unwrap_or("0").parse::<i64>().unwrap_or(0), a[5].as_str().unwrap_or(&ts), ts]);
    }
    for (key, sql) in [("mindmaps", "INSERT INTO mindmaps (id,user_id,title,mermaid,outline,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6)"),
                       ("sketches", "INSERT INTO sketches (id,user_id,name,data,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?5)")] {
        for row in get(key) {
            let empty: Vec<serde_json::Value> = Vec::new();
        let a = row.as_array().unwrap_or(&empty);
            if a.len() < 3 { continue; }
            let _ = db.conn.execute(sql, rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, a[0].as_str().unwrap_or(""), a[1].as_str().unwrap_or(""), ts]);
        }
    }
    for row in get("events") {
        let empty: Vec<serde_json::Value> = Vec::new();
        let a = row.as_array().unwrap_or(&empty);
        if a.len() < 3 { continue; }
        let _ = db.conn.execute("INSERT INTO calendar_events (id,user_id,title,due_at,source,created_at) VALUES (?1,?2,?3,?4,?5,?6)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, a[0].as_str().unwrap_or(""), a[1].as_str().unwrap_or(&ts), a[2].as_str().unwrap_or("imported"), ts]);
    }
    Ok(())
}
