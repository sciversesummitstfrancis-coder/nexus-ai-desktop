//! NEXUS Mesh Tier 1 — offline LAN messaging with QR pairing and AES-GCM.
//! No account, no phone number, no server. Discovery is explicit via QR.

use crate::commands::{require_user, audit};
use crate::db::models::now;
use crate::security;
use crate::state::AppState;
use serde::Serialize;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::State;

const PORT: u16 = 17891;

#[derive(Default)]
pub struct MeshRuntime {
    pub running: AtomicBool,
    pub url: Mutex<String>,
    pub token: Mutex<String>,
    pub device_id: Mutex<String>,
    pub inbox: Mutex<Vec<Incoming>>,
}

#[derive(Clone, Debug)]
pub struct Incoming { pub from_device: String, pub content: String }

#[derive(Debug, Serialize)]
pub struct MeshPeer { pub id: String, pub name: String, pub address: String, pub device_id: String, pub last_seen: Option<String> }
#[derive(Debug, Serialize)]
pub struct MeshMessage { pub id: String, pub peer_id: String, pub direction: String, pub content: String, pub state: String, pub created_at: String }
#[derive(Debug, Serialize)]
pub struct MeshStatus { pub running: bool, pub url: String, pub device_id: String, pub queued: i64 }

fn key_from_hex(s: &str) -> Result<[u8; 32], String> {
    let bytes = hex::decode(s).map_err(|_| "Invalid pairing secret".to_string())?;
    if bytes.len() != 32 { return Err("Invalid pairing secret length".into()); }
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

fn lan_ip() -> String {
    if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() { return addr.ip().to_string(); }
        }
    }
    "127.0.0.1".to_string()
}

#[tauri::command]
pub fn mesh_start(state: State<'_, AppState>, token: String) -> Result<String, String> {
    let user = require_user(&state, &token)?;
    if state.mesh.running.load(Ordering::SeqCst) { return Ok(state.mesh.url.lock().unwrap().clone()); }
    let raw_key: [u8; 32] = rand::random();
    let secret = hex::encode(raw_key);
    let key = key_from_hex(&secret)?;
    let device_id = secret[..12].to_string();
    let listener = TcpListener::bind(("0.0.0.0", PORT)).map_err(|e| format!("Could not open mesh port {PORT}: {e}"))?;
    let _ = listener.set_nonblocking(true);
    let runtime = Arc::clone(&state.mesh);
    let value = secret.clone();
    runtime.running.store(true, Ordering::SeqCst);
    std::thread::spawn(move || {
        while runtime.running.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                    let mut buf = [0u8; 16384];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    if n == 0 { continue; }
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    if !req.starts_with("POST /m") { let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n"); continue; }
                    if !req.contains(&value) { let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n"); continue; }
                    if let Some(idx) = req.find("\r\n\r\n") {
                        let body = &req[idx + 4..];
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(body) {
                            let from = v.get("from").and_then(|x| x.as_str()).unwrap_or("").to_string();
                            let cipher = v.get("content").and_then(|x| x.as_str()).unwrap_or("");
                            if let Ok(plain) = security::decrypt(cipher, &key) {
                                runtime.inbox.lock().unwrap().push(Incoming { from_device: from, content: plain });
                            }
                        }
                    }
                    let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(100)),
                Err(_) => break,
            }
        }
    });
    let url = format!("http://{}:{}/m?t={}", lan_ip(), PORT, secret);
    *state.mesh.url.lock().unwrap() = url.clone();
    *state.mesh.token.lock().unwrap() = secret;
    *state.mesh.device_id.lock().unwrap() = device_id;
    audit(&state, Some(&user), "MESH_START", &PORT.to_string(), "", true);
    Ok(url)
}

#[tauri::command]
pub fn mesh_qr_svg(state: State<'_, AppState>, token: String) -> Result<String, String> {
    require_user(&state, &token)?;
    let url = state.mesh.url.lock().unwrap().clone();
    if url.is_empty() { return Err("Start Mesh first".into()); }
    let qr = qrcode::QrCode::new(&url).map_err(|e| e.to_string())?;
    Ok(qr.render::<qrcode::render::svg::Color>()
        .dark_color(qrcode::render::svg::Color("#c7f464"))
        .light_color(qrcode::render::svg::Color("#0b0d0c"))
        .min_dimensions(220, 220).build().to_string())
}

#[tauri::command]
pub fn mesh_stop(state: State<'_, AppState>, token: String) -> Result<(), String> {
    require_user(&state, &token)?;
    state.mesh.running.store(false, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub fn mesh_status(state: State<'_, AppState>, token: String) -> Result<MeshStatus, String> {
    require_user(&state, &token)?;
    let queued = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.conn.query_row("SELECT COUNT(*) FROM mesh_messages WHERE state='queued'", [], |r| r.get(0)).unwrap_or(0)
    };
    Ok(MeshStatus {
        running: state.mesh.running.load(Ordering::SeqCst),
        url: state.mesh.url.lock().unwrap().clone(),
        device_id: state.mesh.device_id.lock().unwrap().clone(),
        queued,
    })
}

#[tauri::command]
pub fn mesh_pair(state: State<'_, AppState>, token: String, url: String) -> Result<MeshPeer, String> {
    let user = require_user(&state, &token)?;
    let rest = url.strip_prefix("http://").ok_or_else(|| "Use the LAN address from the QR code".to_string())?;
    let (authority, query) = rest.split_once('?').ok_or_else(|| "Invalid pairing address".to_string())?;
    let address = authority.split('/').next().unwrap_or("").to_string();
    if address.is_empty() { return Err("Invalid peer address".into()); }
    let secret = query.split('&').find_map(|p| p.strip_prefix("t=")).ok_or_else(|| "Missing pairing secret".to_string())?.to_string();
    key_from_hex(&secret)?;
    let device_id = secret[..12].to_string();
    let name = format!("NEXUS {}", &device_id[..6]);
    let id = device_id.clone();
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute(
        "INSERT INTO mesh_peers (id,user_id,device_id,name,address,secret,created_at,last_seen) VALUES (?1,?2,?3,?4,?5,?6,?7,NULL)
         ON CONFLICT(id) DO UPDATE SET address=excluded.address,secret=excluded.secret,last_seen=excluded.created_at",
        rusqlite::params![id, user.id, device_id, name, address, secret, now()],
    ).map_err(|e| e.to_string())?;
    let peer = db.conn.query_row("SELECT id,name,address,device_id,last_seen FROM mesh_peers WHERE id=?1", [&id], |r| Ok(MeshPeer {
        id: r.get(0)?, name: r.get(1)?, address: r.get(2)?, device_id: r.get(3)?, last_seen: r.get(4)?,
    })).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&user), "MESH_PAIR", &id, "", true);
    Ok(peer)
}

#[tauri::command]
pub fn mesh_peers(state: State<'_, AppState>, token: String) -> Result<Vec<MeshPeer>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,name,address,device_id,last_seen FROM mesh_peers WHERE user_id=?1 ORDER BY created_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([&user.id], |r| Ok(MeshPeer { id: r.get(0)?, name: r.get(1)?, address: r.get(2)?, device_id: r.get(3)?, last_seen: r.get(4)? })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub async fn mesh_send(state: State<'_, AppState>, token: String, peer_id: String, content: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let device_id = state.mesh.device_id.lock().unwrap().clone();
    let (address, secret): (String, String) = {
        let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        db.conn.query_row("SELECT address,secret FROM mesh_peers WHERE id=?1 AND user_id=?2", rusqlite::params![peer_id, user.id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|_| "Peer not found".to_string())?
    };
    let key = key_from_hex(&secret)?;
    let cipher = security::encrypt(&content, &key)?;
    let body = serde_json::json!({ "from": device_id, "content": cipher });
    let delivered = state.http.post(format!("http://{address}/m?t={secret}")).json(&body).timeout(Duration::from_secs(5)).send().await
        .map(|r| r.status().is_success()).unwrap_or(false);
    let state_str = if delivered { "delivered" } else { "queued" };
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("INSERT INTO mesh_messages (id,user_id,peer_id,direction,content,state,created_at,delivered_at) VALUES (?1,?2,?3,'out',?4,?5,?6,?7)",
        rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, peer_id, content, state_str, now(), if delivered { Some(now()) } else { None }]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn mesh_poll(state: State<'_, AppState>, token: String) -> Result<i64, String> {
    let user = require_user(&state, &token)?;
    let incoming: Vec<Incoming> = state.mesh.inbox.lock().unwrap().drain(..).collect();
    if incoming.is_empty() { return Ok(0); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut n = 0;
    for msg in incoming {
        let peer_id: Option<String> = db.conn.query_row("SELECT id FROM mesh_peers WHERE user_id=?1 AND device_id=?2", rusqlite::params![user.id, msg.from_device], |r| r.get(0)).ok();
        let pid = peer_id.unwrap_or_else(|| msg.from_device.clone());
        let _ = db.conn.execute("INSERT INTO mesh_messages (id,user_id,peer_id,direction,content,state,created_at,delivered_at) VALUES (?1,?2,?3,'in',?4,'delivered',?5,?5)",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), user.id, pid, msg.content, now()]);
        n += 1;
    }
    Ok(n)
}

#[tauri::command]
pub fn mesh_messages(state: State<'_, AppState>, token: String, peer_id: String, limit: Option<i64>) -> Result<Vec<MeshMessage>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT id,peer_id,direction,content,state,created_at FROM mesh_messages WHERE user_id=?1 AND peer_id=?2 ORDER BY created_at DESC LIMIT ?3").map_err(|e| e.to_string())?;
    let mut rows = stmt.query_map(rusqlite::params![user.id, peer_id, limit.unwrap_or(100)], |r| Ok(MeshMessage {
        id: r.get(0)?, peer_id: r.get(1)?, direction: r.get(2)?, content: r.get(3)?, state: r.get(4)?, created_at: r.get(5)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    rows.reverse();
    Ok(rows)
}
