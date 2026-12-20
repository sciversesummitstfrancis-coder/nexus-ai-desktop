//! LAN-only, token-protected workspace sync between desktop and phone.
//! No cloud, no account, no remote server.

use crate::commands::require_user;
use crate::security;
use crate::db::models::{now, LoginResponse, User};
use crate::state::AppState;
use qrcode::{render::svg, EcLevel, QrCode};
use serde::Serialize;
use std::io::{Read, Write};
use std::net::{TcpListener, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::State;

const PORT: u16 = 17890;

#[derive(Default)]
pub struct SyncRuntime {
    pub running: AtomicBool,
    pub url: Mutex<String>,
    pub token: Mutex<String>,
    pub snapshot: Mutex<String>,
}

fn lan_ip() -> String {
    if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() { return addr.ip().to_string(); }
        }
    }
    "127.0.0.1".to_string()
}

#[derive(Debug, Serialize)]
pub struct SyncStatus {
    pub running: bool,
    pub url: String,
    pub token: String,
}

fn json_array(db: &crate::db::Db, sql: &str, keys: &[&str]) -> serde_json::Value {
    let mut out = Vec::new();
    if let Ok(mut stmt) = db.conn.prepare(sql) {
        if let Ok(rows) = stmt.query_map([], |r| {
            let mut obj = serde_json::Map::new();
            for (i, k) in keys.iter().enumerate() {
                obj.insert((*k).to_string(), serde_json::Value::String(r.get::<_, String>(i)?));
            }
            Ok(serde_json::Value::Object(obj))
        }) {
            for row in rows.flatten() { out.push(row); }
        }
    }
    serde_json::Value::Array(out)
}

fn build_snapshot(state: &AppState, user_id: &str) -> Result<String, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let profile: Option<(String, String)> = db.conn.query_row("SELECT display_name,role FROM users WHERE id=?1", [user_id], |r| Ok((r.get(0)?, r.get(1)?))).ok();
    let (name, role) = profile.unwrap_or_default();
    let flag = |key: &str| -> bool {
        db.conn.query_row("SELECT value FROM settings WHERE scope='global' AND user_id IS NULL AND key=?1 ORDER BY rowid DESC", [key], |r| r.get::<_, String>(0))
            .map(|v| v != "0").unwrap_or(true)
    };
    let sync_conversations = flag("sync_conversations");
    let sync_notes = flag("sync_notes");
    let sync_study = flag("sync_study");
    let sync_sketches = flag("sync_sketches");
    let snap = serde_json::json!({
        "format": "nexus-sync",
        "version": 1,
        "created_at": now(),
        "profile": { "display_name": name, "role": role },
        "active_model": state.db.lock().ok().and_then(|db| db.conn.query_row("SELECT m.display_name FROM settings s JOIN models m ON m.id=s.value WHERE s.scope='global' AND s.key='default_model_id'", [], |r| r.get::<_, String>(0)).ok()).unwrap_or_default(),
        "inference_status": if state.inferring.load(std::sync::atomic::Ordering::SeqCst) { "STREAMING" } else { "IDLE" },
        "conversations": if sync_conversations { json_array(&db, "SELECT id,title,mode,COALESCE(model_id,''),updated_at FROM conversations ORDER BY updated_at DESC LIMIT 100", &["id","title","mode","model_id","updated_at"]) } else { serde_json::json!([]) },
        "messages": if sync_conversations { json_array(&db, "SELECT id,conversation_id,role,content,created_at FROM messages ORDER BY rowid DESC LIMIT 500", &["id","conversation_id","role","content","created_at"]) } else { serde_json::json!([]) },
        "notes": if sync_notes { json_array(&db, "SELECT id,title,content,updated_at FROM notes WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200", &["id","title","content","updated_at"]) } else { serde_json::json!([]) },
        "flashcards": if sync_study { json_array(&db, "SELECT id,front,back,due_at FROM flashcards LIMIT 500", &["id","front","back","due_at"]) } else { serde_json::json!([]) },
        "mindmaps": if sync_study { json_array(&db, "SELECT id,title,mermaid,outline FROM mindmaps LIMIT 100", &["id","title","mermaid","outline"]) } else { serde_json::json!([]) },
        "sketches": if sync_sketches { json_array(&db, "SELECT id,name,data FROM sketches LIMIT 100", &["id","name","data"]) } else { serde_json::json!([]) },
        "events": if sync_study { json_array(&db, "SELECT id,title,due_at,source FROM calendar_events LIMIT 100", &["id","title","due_at","source"]) } else { serde_json::json!([]) },
    });
    Ok(serde_json::to_string(&snap).map_err(|e| e.to_string())?)
}

#[tauri::command]
pub fn start_lan_sync(state: State<'_, AppState>, token: String) -> Result<String, String> {
    let user = require_user(&state, &token)?;
    if state.sync.running.load(Ordering::SeqCst) {
        return Ok(state.sync.url.lock().unwrap().clone());
    }
    let secret = crate::security::random_token();
    let snapshot = build_snapshot(&state, &user.id)?;
    let listener = TcpListener::bind(("0.0.0.0", PORT)).map_err(|e| format!("Could not open LAN port {PORT}: {e}"))?;
    let _ = listener.set_nonblocking(true);
    let runtime = Arc::clone(&state.sync);
    let snap = Arc::new(Mutex::new(snapshot));
    let expected = secret.clone();
    state.sync.running.store(true, Ordering::SeqCst);
    std::thread::spawn(move || {
        while runtime.running.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let mut buf = [0u8; 4096];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let ok = req.contains(&format!("token={expected}"));
                    if ok && req.starts_with("GET /snapshot") {
                        let body = snap.lock().unwrap().clone();
                        let header = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n", body.len());
                        let _ = stream.write_all(header.as_bytes());
                        let _ = stream.write_all(body.as_bytes());
                    } else {
                        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    }
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(120)),
                Err(_) => break,
            }
        }
    });
    crate::commands::trace::record_privacy(&state, &user.id, "lan_sync_started", &format!("port {PORT}"), "Local-network snapshot server enabled");
    let url = format!("http://{}:{}/snapshot?token={}", lan_ip(), PORT, secret);
    *state.sync.url.lock().unwrap() = url.clone();
    *state.sync.token.lock().unwrap() = secret;
    Ok(url)
}

#[tauri::command]
pub fn stop_lan_sync(state: State<'_, AppState>, token: String) -> Result<(), String> {
    require_user(&state, &token)?;
    state.sync.running.store(false, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub fn sync_status(state: State<'_, AppState>, token: String) -> Result<SyncStatus, String> {
    require_user(&state, &token)?;
    Ok(SyncStatus {
        running: state.sync.running.load(Ordering::SeqCst),
        url: state.sync.url.lock().unwrap().clone(),
        token: state.sync.token.lock().unwrap().clone(),
    })
}

#[tauri::command]
pub fn sync_qr_svg(state: State<'_, AppState>, token: String) -> Result<String, String> {
    require_user(&state, &token)?;
    let url = state.sync.url.lock().unwrap().clone();
    if url.is_empty() { return Err("Start LAN sync first".into()); }
    let qr = QrCode::with_error_correction_level(&url, EcLevel::M).map_err(|e| e.to_string())?;
    Ok(qr.render::<svg::Color>()
        .dark_color(svg::Color("#c7f464"))
        .light_color(svg::Color("#0b0d0c"))
        .min_dimensions(240, 240)
        .build()
        .to_string())
}

fn apply_sync(state: &AppState, user_id: &str, v: &serde_json::Value) -> Result<i64, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let ts = now();
    let mut count = 0i64;
    let arr = |k: &str| v.get(k).and_then(|x| x.as_array()).cloned().unwrap_or_default();
    for row in arr("conversations") {
        let g = |k: &str| row.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
        if g("id").is_empty() { continue; }
        let _ = db.conn.execute("INSERT OR IGNORE INTO conversations (id,user_id,title,system_instructions,mode,model_id,pinned,archived,created_at,updated_at) VALUES (?1,?2,?3,'',?4,?5,0,0,?6,?6)",
            rusqlite::params![g("id"), user_id, g("title"), g("mode"), g("model_id"), g("updated_at")]);
        count += 1;
    }
    for row in arr("messages") {
        let g = |k: &str| row.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
        if g("id").is_empty() { continue; }
        let _ = db.conn.execute("INSERT OR IGNORE INTO messages (id,conversation_id,role,content,model_id,parent_id,branch,token_count,created_at) VALUES (?1,?2,?3,?4,NULL,NULL,'main',0,?5)",
            rusqlite::params![g("id"), g("conversation_id"), g("role"), g("content"), g("created_at")]);
        count += 1;
    }
    for (key, sql) in [
        ("notes", "INSERT OR IGNORE INTO notes (id,user_id,title,content,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?5)"),
        ("flashcards", "INSERT OR IGNORE INTO flashcards (id,user_id,front,back,due_at,created_at) VALUES (?1,?2,?3,?4,?5,?6)"),
        ("mindmaps", "INSERT OR IGNORE INTO mindmaps (id,user_id,title,mermaid,outline,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6)"),
        ("sketches", "INSERT OR IGNORE INTO sketches (id,user_id,name,data,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?5)"),
        ("events", "INSERT OR IGNORE INTO calendar_events (id,user_id,title,due_at,source,created_at) VALUES (?1,?2,?3,?4,?5,?6)"),
    ] {
        for row in arr(key) {
            let g = |k: &str| row.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
            if g("id").is_empty() { continue; }
            if key == "notes" { note_conflict(&db, user_id, &row); }
            let _ = db.conn.execute(sql, rusqlite::params![g("id"), user_id, g("title"), g("content"), ts]);
            count += 1;
        }
    }
    Ok(count)
}

async fn fetch_payload(url: &str) -> Result<serde_json::Value, String> {
    if !url.starts_with("http://") { return Err("Only local http sync addresses are accepted".into()); }
    let resp = reqwest::Client::builder().timeout(Duration::from_secs(10)).build().map_err(|e| e.to_string())?
        .get(url).send().await.map_err(|e| format!("Could not reach laptop: {e}"))?;
    if !resp.status().is_success() { return Err(format!("Sync refused: HTTP {}", resp.status())); }
    let v: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if v.get("format").and_then(|x| x.as_str()) != Some("nexus-sync") { return Err("Not a NEXUS sync payload".into()); }
    Ok(v)
}

#[derive(Debug, Serialize)]
pub struct SyncConflict {
    pub id: String,
    pub entity: String,
    pub entity_id: String,
    pub local_updated: String,
    pub remote_updated: String,
    pub resolution: String,
    pub created_at: String,
}

fn note_conflict(db: &crate::db::Db, user_id: &str, row: &serde_json::Value) {
    let id = row.get("id").and_then(|x| x.as_str()).unwrap_or("");
    let remote = row.get("updated_at").and_then(|x| x.as_str()).unwrap_or("").to_string();
    if id.is_empty() { return; }
    if let Ok(local) = db.conn.query_row("SELECT updated_at FROM notes WHERE id=?1 AND user_id=?2", rusqlite::params![id, user_id], |r| r.get::<_, String>(0)) {
        if local != remote {
            let _ = db.conn.execute(
                "INSERT INTO sync_conflicts (id,user_id,entity,entity_id,local_updated,remote_updated,remote_json,resolution,created_at)
                 VALUES (?1,?2,'note',?3,?4,?5,?6,'pending',?7)
                 ON CONFLICT(id) DO UPDATE SET remote_updated=excluded.remote_updated,remote_json=excluded.remote_json,resolution='pending'",
                rusqlite::params![format!("note:{id}"), user_id, id, local, remote, row.to_string(), now()],
            );
        }
    }
}

#[tauri::command]
pub fn list_sync_conflicts(state: State<'_, AppState>, token: String) -> Result<Vec<SyncConflict>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,entity,entity_id,local_updated,remote_updated,resolution,created_at FROM sync_conflicts WHERE user_id=?1 AND resolution='pending' ORDER BY created_at DESC LIMIT 50").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([&user.id], |r| Ok(SyncConflict {
        id: r.get(0)?, entity: r.get(1)?, entity_id: r.get(2)?, local_updated: r.get(3)?,
        remote_updated: r.get(4)?, resolution: r.get(5)?, created_at: r.get(6)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn resolve_sync_conflict(state: State<'_, AppState>, token: String, id: String, choice: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let (entity, entity_id, remote_json): (String, String, String) = db.conn.query_row(
        "SELECT entity,entity_id,remote_json FROM sync_conflicts WHERE id=?1 AND user_id=?2", rusqlite::params![id, user.id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    ).map_err(|_| "Conflict not found".to_string())?;
    if choice == "remote" && entity == "note" {
        let v: serde_json::Value = serde_json::from_str(&remote_json).map_err(|e| e.to_string())?;
        let title = v.get("title").and_then(|x| x.as_str()).unwrap_or("");
        let content = v.get("content").and_then(|x| x.as_str()).unwrap_or("");
        db.conn.execute("UPDATE notes SET title=?1,content=?2,updated_at=?3 WHERE id=?4 AND user_id=?5",
            rusqlite::params![title, content, now(), entity_id, user.id]).map_err(|e| e.to_string())?;
    }
    db.conn.execute("UPDATE sync_conflicts SET resolution=?1 WHERE id=?2", [&choice, &id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn pull_sync(state: State<'_, AppState>, token: String, url: String) -> Result<i64, String> {
    let user = require_user(&state, &token)?;
    let v = fetch_payload(&url).await?;
    crate::commands::trace::record_privacy(&state, &user.id, "sync_received", &url.split('?').next().unwrap_or("lan"), "Workspace snapshot imported over LAN");
    apply_sync(&state, &user.id, &v)
}

/// Login-page sync: authenticates (or creates the first owner) and imports the
/// laptop snapshot in one step, so no separate in-app Sync screen is needed.
#[tauri::command]
pub async fn sync_login(
    state: State<'_, AppState>,
    url: String,
    username: String,
    password: String,
    display_name: Option<String>,
) -> Result<LoginResponse, String> {
    let v = fetch_payload(&url).await?;
    let username = username.trim().to_lowercase();
    if username.is_empty() || password.len() < 8 { return Err("Enter a username and a password of at least 8 characters".into()); }
    let (user_id, hash): (String, String) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let count: i64 = db.conn.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0)).map_err(|e| e.to_string())?;
        if count == 0 {
            let id = uuid::Uuid::new_v4().to_string();
            let hash = security::hash_password(&password)?;
            let name = display_name.unwrap_or_else(|| username.clone());
            db.conn.execute("INSERT INTO users (id,username,display_name,password_hash,role,disabled,created_at,usage_limit_tokens,usage_used_tokens) VALUES (?1,?2,?3,?4,'OWNER',0,?5,-1,0)",
                rusqlite::params![id, username, name, hash, now()]).map_err(|e| e.to_string())?;
            (id, hash)
        } else {
            db.conn.query_row("SELECT id,password_hash FROM users WHERE username=?1", [&username], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(|_| "Invalid username or password".to_string())?
        }
    };
    if !security::verify_password(&password, &hash) { return Err("Invalid username or password".into()); }
    crate::commands::trace::record_privacy(&state, &user_id, "sync_login", url.split('?').next().unwrap_or("lan"), "Device authenticated from laptop snapshot");
    apply_sync(&state, &user_id, &v)?;
    let token = security::random_token();
    let expires = (chrono::Utc::now() + chrono::Duration::days(30)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.conn.execute("INSERT INTO sessions (token,user_id,created_at,expires_at,label) VALUES (?1,?2,?3,?4,'synced-device')",
            rusqlite::params![token, user_id, now(), expires]).map_err(|e| e.to_string())?;
    }
    let user: User = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.conn.query_row("SELECT * FROM users WHERE id=?1", [&user_id], User::from_row).map_err(|e| e.to_string())?
    };
    Ok(LoginResponse { token, user })
}
