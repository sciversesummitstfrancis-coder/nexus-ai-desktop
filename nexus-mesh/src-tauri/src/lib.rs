//! NEXUS Mesh — standalone offline LAN messenger.
//! One local identity, one SQLite file, one encrypted LAN port. No accounts.

mod db;
mod mesh;

use rusqlite::Connection;
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub runtime: Arc<mesh::Runtime>,
}

#[derive(Debug, Serialize)]
pub struct Identity {
    pub device_id: String,
    pub name: String,
    pub url: String,
    pub secret: String,
}

fn local_name(conn: &Connection) -> String {
    let stored = db::meta_get(conn, "name");
    if !stored.is_empty() {
        return stored;
    }
    let device = db::meta_get(conn, "device_id");
    if device.is_empty() {
        "NEXUS device".into()
    } else {
        format!("NEXUS {}", &device[..6.min(device.len())])
    }
}

#[tauri::command]
fn identity(state: State<'_, AppState>) -> Result<Identity, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let secret = db::meta_get(&db, "secret");
    Ok(Identity {
        device_id: db::meta_get(&db, "device_id"),
        name: local_name(&db),
        url: if secret.is_empty() { String::new() } else { mesh::invite_url(&secret) },
        secret,
    })
}

#[tauri::command]
fn set_name(state: State<'_, AppState>, name: String) -> Result<(), String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.len() > 48 {
        return Err("Name must be 1–48 characters".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db::meta_set(&db, "name", &name)
}

#[tauri::command]
fn mesh_start(state: State<'_, AppState>) -> Result<String, String> {
    let secret = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let existing = db::meta_get(&db, "secret");
        if !existing.is_empty() {
            existing
        } else {
            let key: [u8; 32] = rand::random();
            let generated = hex::encode(key);
            let device_id = generated[..12].to_string();
            db::meta_set(&db, "secret", &generated)?;
            db::meta_set(&db, "device_id", &device_id)?;
            db::meta_set(&db, "name", &format!("NEXUS {}", &device_id[..6]))?;
            generated
        }
    };
    mesh::key_from_hex(&secret)?;
    let device_id = secret[..12.min(secret.len())].to_string();
    *state.runtime.secret.lock().unwrap() = secret.clone();
    *state.runtime.device_id.lock().unwrap() = device_id;
    mesh::start(Arc::clone(&state.runtime), secret.clone())?;
    Ok(mesh::invite_url(&secret))
}

#[tauri::command]
fn mesh_stop(state: State<'_, AppState>) -> Result<(), String> {
    mesh::stop(&state.runtime);
    Ok(())
}

#[tauri::command]
fn mesh_status(state: State<'_, AppState>) -> Result<mesh::Status, String> {
    let running = state.runtime.running.load(Ordering::SeqCst);
    let secret = state.runtime.secret.lock().unwrap().clone();
    let queued = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.query_row("SELECT COUNT(*) FROM messages WHERE state='queued'", [], |r| r.get(0)).unwrap_or(0)
    };
    Ok(mesh::Status {
        running,
        url: if running { mesh::invite_url(&secret) } else { String::new() },
        device_id: state.runtime.device_id.lock().unwrap().clone(),
        name: {
            let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
            local_name(&db)
        },
        queued,
    })
}

#[tauri::command]
fn mesh_qr_svg(state: State<'_, AppState>) -> Result<String, String> {
    let secret = state.runtime.secret.lock().unwrap().clone();
    let secret = if secret.is_empty() {
        state.db.lock().map_err(|_| "Database lock unavailable".to_string())?
            .query_row("SELECT value FROM meta WHERE key='secret'", [], |r| r.get(0)).unwrap_or_default()
    } else {
        secret
    };
    if secret.is_empty() {
        return Err("Start Mesh first".into());
    }
    mesh::qr_svg(&mesh::invite_url(&secret))
}

#[tauri::command]
fn mesh_pair(state: State<'_, AppState>, url: String) -> Result<mesh::Peer, String> {
    let rest = url.trim().strip_prefix("http://").ok_or_else(|| "Use the LAN address from a QR code".to_string())?;
    let (authority, query) = rest.split_once('?').ok_or_else(|| "Invalid pairing address".to_string())?;
    let address = authority.split('/').next().unwrap_or("").to_string();
    if address.is_empty() {
        return Err("Invalid peer address".into());
    }
    let secret = query.split('&').find_map(|p| p.strip_prefix("t=")).ok_or_else(|| "Missing pairing secret".to_string())?.to_string();
    mesh::key_from_hex(&secret)?;
    if !address.contains(':') {
        return Err("Pairing address must include the port".into());
    }
    let device_id = secret[..12.min(secret.len())].to_string();
    let name = format!("NEXUS {}", &device_id[..6.min(device_id.len())]);
    let id = device_id.clone();
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.execute(
        "INSERT INTO peers (id,name,address,device_id,secret,created_at,last_seen)
         VALUES (?1,?2,?3,?4,?5,?6,NULL)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,address=excluded.address,secret=excluded.secret,last_seen=excluded.last_seen",
        rusqlite::params![id, name, address, device_id, secret, db::now()],
    ).map_err(|e| e.to_string())?;
    db.query_row(
        "SELECT id,name,address,device_id,last_seen FROM peers WHERE id=?1",
        [&id],
        |r| Ok(mesh::Peer {
            id: r.get(0)?, name: r.get(1)?, address: r.get(2)?, device_id: r.get(3)?, last_seen: r.get(4)?,
        }),
    ).map_err(|e| e.to_string())
}

#[tauri::command]
fn mesh_peers(state: State<'_, AppState>) -> Result<Vec<mesh::Peer>, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.prepare("SELECT id,name,address,device_id,last_seen FROM peers ORDER BY created_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| Ok(mesh::Peer {
        id: r.get(0)?, name: r.get(1)?, address: r.get(2)?, device_id: r.get(3)?, last_seen: r.get(4)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
fn mesh_rename_peer(state: State<'_, AppState>, id: String, name: String) -> Result<(), String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.len() > 48 {
        return Err("Name must be 1–48 characters".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.execute("UPDATE peers SET name=?1 WHERE id=?2", rusqlite::params![name, id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn mesh_remove_peer(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.execute("DELETE FROM messages WHERE peer_id=?1", [&id]).map_err(|e| e.to_string())?;
    db.execute("DELETE FROM peers WHERE id=?1", [&id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn mesh_send(state: State<'_, AppState>, peer_id: String, content: String) -> Result<(), String> {
    if content.trim().is_empty() || content.len() > 16000 {
        return Err("Message must be 1–16000 characters".into());
    }
    let device_id = state.runtime.device_id.lock().unwrap().clone();
    let (address, secret): (String, String) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.query_row("SELECT address,secret FROM peers WHERE id=?1", [&peer_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|_| "Contact not found".to_string())?
    };
    let delivered = mesh::deliver(&address, &secret, &device_id, &content).is_ok();
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.execute(
        "INSERT INTO messages (id,peer_id,direction,content,state,created_at,delivered_at)
         VALUES (?1,?2,'out',?3,?4,?5,?6)",
        rusqlite::params![
            uuid::Uuid::new_v4().to_string(),
            peer_id,
            content,
            if delivered { "delivered" } else { "queued" },
            db::now(),
            if delivered { Some(db::now()) } else { None },
        ],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn mesh_poll(state: State<'_, AppState>) -> Result<i64, String> {
    let incoming: Vec<mesh::Incoming> = state.mesh_inbox();
    if incoming.is_empty() {
        return Ok(0);
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut count = 0;
    for msg in incoming {
        let peer_id: Option<String> = db.query_row(
            "SELECT id FROM peers WHERE device_id=?1", [&msg.from_device], |r| r.get(0),
        ).ok();
        let peer_id = peer_id.unwrap_or_else(|| {
            let id = msg.from_device.clone();
            let name = format!("NEXUS {}", &id[..6.min(id.len())]);
            let _ = db.execute(
                "INSERT OR IGNORE INTO peers (id,name,address,device_id,secret,created_at,last_seen)
                 VALUES (?1,?2,'',?3,'',?4,NULL)",
                rusqlite::params![id, name, id, db::now()],
            );
            id
        });
        let _ = db.execute(
            "INSERT INTO messages (id,peer_id,direction,content,state,created_at,delivered_at)
             VALUES (?1,?2,'in',?3,'delivered',?4,?4)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), peer_id, msg.content, db::now()],
        );
        count += 1;
    }
    Ok(count)
}

impl AppState {
    fn mesh_inbox(&self) -> Vec<mesh::Incoming> {
        self.runtime.inbox.lock().unwrap().drain(..).collect()
    }
}

#[tauri::command]
fn mesh_messages(state: State<'_, AppState>, peer_id: String, limit: Option<i64>) -> Result<Vec<mesh::Message>, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.prepare(
        "SELECT id,peer_id,direction,content,state,created_at FROM messages
         WHERE peer_id=?1 ORDER BY created_at DESC, rowid DESC LIMIT ?2",
    ).map_err(|e| e.to_string())?;
    let limit = limit.unwrap_or(200).clamp(1, 1000);
    let mut rows = stmt.query_map(rusqlite::params![peer_id, limit], |r| Ok(mesh::Message {
        id: r.get(0)?, peer_id: r.get(1)?, direction: r.get(2)?, content: r.get(3)?, state: r.get(4)?, created_at: r.get(5)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    rows.reverse();
    Ok(rows)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = db::open(&dir.join("mesh.db"))?;
            let secret = db::meta_get(&conn, "secret");
            let device_id = db::meta_get(&conn, "device_id");
            app.manage(AppState {
                db: Mutex::new(conn),
                runtime: Arc::new(mesh::Runtime {
                    running: std::sync::atomic::AtomicBool::new(false),
                    secret: Mutex::new(secret),
                    device_id: Mutex::new(device_id),
                    inbox: Mutex::new(Vec::new()),
                }),
            });
            // Make the window impossible to miss on launch (it can otherwise
            // end up hidden behind another workspace or unmapped).
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            identity,
            set_name,
            mesh_start,
            mesh_stop,
            mesh_status,
            mesh_qr_svg,
            mesh_pair,
            mesh_peers,
            mesh_rename_peer,
            mesh_remove_peer,
            mesh_send,
            mesh_poll,
            mesh_messages,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NEXUS Mesh");
}
