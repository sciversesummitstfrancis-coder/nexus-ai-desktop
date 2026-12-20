//! NEXUS Mesh transport — AES-256-GCM over a plain LAN TCP socket.
//! Protocol-compatible with the Mesh engine inside NEXUS AI so the two apps
//! can pair and message each other.

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use sha2::{Digest, Sha256};
use serde::Serialize;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const PORT: u16 = 17891;
pub const DISCOVERY_PORT: u16 = 17892;
const NONCE_LEN: usize = 12;
/// Shared LAN channel passphrase. Discovery-based chats use this; explicitly
/// paired peers keep their own per-pair secret (stronger, optional).
const CHANNEL_PASSPHRASE: &str = "nexus-mesh-lan";

#[derive(Default)]
pub struct Runtime {
    pub running: AtomicBool,
    pub secret: Mutex<String>,
    pub device_id: Mutex<String>,
    pub inbox: Mutex<Vec<Incoming>>,
    pub discovered: Mutex<Vec<Discovered>>,
}

#[derive(Clone, Debug)]
pub struct Incoming {
    pub from_device: String,
    pub content: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct Peer {
    pub id: String,
    pub name: String,
    pub address: String,
    pub device_id: String,
    pub last_seen: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct Message {
    pub id: String,
    pub peer_id: String,
    pub direction: String,
    pub content: String,
    pub state: String,
    pub created_at: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct Discovered {
    pub device_id: String,
    pub username: String,
    pub address: String,
    pub last_seen: String,
}

#[derive(Debug, Serialize)]
pub struct Status {
    pub running: bool,
    pub url: String,
    pub device_id: String,
    pub name: String,
    pub queued: i64,
}

pub fn key_from_hex(s: &str) -> Result<[u8; 32], String> {
    let bytes = hex::decode(s).map_err(|_| "Invalid pairing secret".to_string())?;
    if bytes.len() != 32 {
        return Err("Invalid pairing secret length".into());
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

/// AES-256-GCM. Output: base64(nonce || ciphertext || tag). Same wire format as NEXUS AI.
pub fn encrypt(plain: &str, key: &[u8; 32]) -> Result<String, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "Invalid pairing key".to_string())?;
    let nonce_bytes: [u8; NONCE_LEN] = rand::random();
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphered = cipher.encrypt(nonce, plain.as_bytes()).map_err(|_| "Encryption failed".to_string())?;
    let mut blob = Vec::with_capacity(NONCE_LEN + ciphered.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&ciphered);
    Ok(base64::engine::general_purpose::STANDARD.encode(blob))
}

pub fn decrypt(blob: &str, key: &[u8; 32]) -> Result<String, String> {
    let raw = base64::engine::general_purpose::STANDARD.decode(blob).map_err(|_| "Corrupt message".to_string())?;
    if raw.len() < NONCE_LEN {
        return Err("Corrupt message".into());
    }
    let (nonce_bytes, ciphered) = raw.split_at(NONCE_LEN);
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "Invalid pairing key".to_string())?;
    let plain = cipher.decrypt(Nonce::from_slice(nonce_bytes), ciphered).map_err(|_| "Message could not be decrypted".to_string())?;
    String::from_utf8(plain).map_err(|_| "Invalid message encoding".into())
}

pub fn lan_ip() -> String {
    if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

pub fn invite_url(secret: &str) -> String {
    format!("http://{}:{PORT}/m?t={secret}", lan_ip())
}

/// Key shared by accounts that discovered each other on the LAN. Pairing
/// remains available for a stronger per-pair secret.
pub fn channel_key_hex() -> String {
    hex::encode(Sha256::digest(CHANNEL_PASSPHRASE.as_bytes()))
}

/// UDP announcement: no pairing required. Peers appear from the username they
/// registered, which is also the identity shown in the chat list.
fn start_discovery(runtime: Arc<Runtime>, username: String) -> Result<(), String> {
    use std::net::UdpSocket;
    let socket = UdpSocket::bind(("0.0.0.0", DISCOVERY_PORT))
        .map_err(|e| format!("Could not open discovery port {DISCOVERY_PORT}: {e}"))?;
    socket.set_broadcast(true).map_err(|e| e.to_string())?;
    socket.set_read_timeout(Some(Duration::from_millis(300))).map_err(|e| e.to_string())?;

    std::thread::spawn(move || {
        let device = runtime.device_id.lock().unwrap().clone();
        let announce = serde_json::json!({
            "device_id": device,
            "username": username,
            "port": PORT,
        }).to_string();
        let target = format!("255.255.255.255:{DISCOVERY_PORT}");
        let mut buf = [0u8; 4096];
        let mut last_announce = std::time::Instant::now()
            .checked_sub(Duration::from_secs(3))
            .unwrap_or_else(std::time::Instant::now);
        while runtime.running.load(Ordering::SeqCst) {
            if last_announce.elapsed() >= Duration::from_secs(3) {
                let _ = socket.send_to(announce.as_bytes(), &target);
                last_announce = std::time::Instant::now();
            }
            if let Ok((n, from)) = socket.recv_from(&mut buf) {
                if let Ok(v) = serde_json::from_slice::<serde_json::Value>(&buf[..n]) {
                    let id = v.get("device_id").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    let name = v.get("username").and_then(|x| x.as_str()).unwrap_or("").to_string();
                    if id.is_empty() || name.is_empty() || id == runtime.device_id.lock().unwrap().as_str() {
                        continue;
                    }
                    let address = format!("{}:{}", from.ip(), v.get("port").and_then(|x| x.as_u64()).unwrap_or(PORT as u64));
                    let entry = Discovered { device_id: id, username: name, address, last_seen: crate::db::now() };
                    let mut list = runtime.discovered.lock().unwrap();
                    list.retain(|p| p.device_id != entry.device_id);
                    list.push(entry);
                    if list.len() > 50 { list.remove(0); }
                }
            }
        }
    });
    Ok(())
}

pub fn qr_svg(url: &str) -> Result<String, String> {
    let qr = qrcode::QrCode::new(url).map_err(|e| e.to_string())?;
    Ok(qr
        .render::<qrcode::render::svg::Color>()
        .dark_color(qrcode::render::svg::Color("#c7f464"))
        .light_color(qrcode::render::svg::Color("#0b0d0c"))
        .min_dimensions(220, 220)
        .build()
        .to_string())
}

/// Open the LAN listener. The secret doubles as the bearer token and cipher key.
pub fn start(runtime: Arc<Runtime>, secret: String, username: String) -> Result<(), String> {
    if runtime.running.load(Ordering::SeqCst) {
        return Ok(());
    }
    let key = key_from_hex(&secret)?;
    let listener = TcpListener::bind(("0.0.0.0", PORT)).map_err(|e| format!("Could not open mesh port {PORT}: {e}"))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    runtime.running.store(true, Ordering::SeqCst);
    let listener_runtime = Arc::clone(&runtime);
    std::thread::spawn(move || {
        let runtime = listener_runtime;
        while runtime.running.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                    let mut buf = [0u8; 16384];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    if n == 0 {
                        continue;
                    }
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    if !req.starts_with("POST /m") {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
                        continue;
                    }
                    if !req.contains(&secret) {
                        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
                        continue;
                    }
                    if let Some(idx) = req.find("\r\n\r\n") {
                        if let Ok(v) = serde_json::from_str::<Value>(&req[idx + 4..]) {
                            let from = v.get("from").and_then(|x| x.as_str()).unwrap_or("").to_string();
                            let cipher = v.get("content").and_then(|x| x.as_str()).unwrap_or("");
                            if let Ok(plain) = decrypt(cipher, &key) {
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
    start_discovery(Arc::clone(&runtime), username)?;
    Ok(())
}

pub fn stop(runtime: &Runtime) {
    runtime.running.store(false, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crypto_roundtrip_and_key_validation() {
        let key = [7u8; 32];
        let cipher = encrypt("hello mesh", &key).unwrap();
        assert_eq!(decrypt(&cipher, &key).unwrap(), "hello mesh");
        assert!(decrypt(&cipher, &[8u8; 32]).is_err());
        assert!(key_from_hex(&hex::encode(key)).is_ok());
        assert!(key_from_hex("aa").is_err());
    }

    #[test]
    fn invite_url_carries_full_secret() {
        let secret = hex::encode([3u8; 32]);
        let url = invite_url(&secret);
        assert!(url.starts_with("http://"));
        assert!(url.contains(":17891/m?t="));
        assert!(url.ends_with(&secret));
    }
}

/// Deliver one encrypted message. Returns Ok only on a real 200 response.
pub fn deliver(address: &str, secret: &str, from: &str, plain: &str) -> Result<(), String> {
    let key = key_from_hex(secret)?;
    let cipher = encrypt(plain, &key)?;
    let body = json!({ "from": from, "content": cipher }).to_string();
    let addr = address
        .to_socket_addrs()
        .map_err(|e| e.to_string())?
        .next()
        .ok_or_else(|| "Peer address could not be resolved".to_string())?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(3)).map_err(|e| format!("Peer unreachable: {e}"))?;
    let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let request = format!(
        "POST /m?t={secret} HTTP/1.1\r\nHost: {address}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(request.as_bytes()).map_err(|e| e.to_string())?;
    let mut response = [0u8; 64];
    let n = stream.read(&mut response).unwrap_or(0);
    let head = String::from_utf8_lossy(&response[..n]);
    if head.starts_with("HTTP/1.1 200") {
        Ok(())
    } else {
        Err("Peer rejected the message".into())
    }
}
