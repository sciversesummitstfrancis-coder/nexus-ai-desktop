//! Connectivity detection. Used to switch to local providers automatically.

use crate::db::models::{now, NetworkStatus};
use crate::state::AppState;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;
use tauri::State;

fn tcp_reachable(target: (&str, u16), timeout: Duration) -> bool {
    match target.to_socket_addrs() {
        Ok(mut addrs) => match addrs.next() {
            Some(addr) => TcpStream::connect_timeout(&addr, timeout).is_ok(),
            None => false,
        },
        Err(_) => false,
    }
}

fn setting(db: &crate::db::Db, key: &str) -> String {
    db.conn
        .query_row("SELECT value FROM settings WHERE scope='global' AND user_id IS NULL AND key=?1 ORDER BY rowid DESC", [key], |r| r.get(0))
        .unwrap_or_default()
}

/// Lightweight connectivity probe usable from other modules.
pub async fn is_online() -> bool {
    std::thread::spawn(|| {
        tcp_reachable(("1.1.1.1", 53), Duration::from_millis(1200))
            || tcp_reachable(("8.8.8.8", 53), Duration::from_millis(1200))
    })
    .join()
    .unwrap_or(false)
}

#[tauri::command]
pub async fn network_status(state: State<'_, AppState>) -> Result<NetworkStatus, String> {
    let (ollama_url, llamacpp_url) = {
        let lock = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
        let o = setting(&lock, "ollama_base_url");
        let l = setting(&lock, "llamacpp_base_url");
        (
            if o.is_empty() { "http://127.0.0.1:11434".to_string() } else { o },
            if l.is_empty() { "http://127.0.0.1:8080".to_string() } else { l },
        )
    };

    let online = is_online().await;

    let ollama_available = state
        .http
        .get(format!("{ollama_url}/api/tags"))
        .timeout(Duration::from_millis(900))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false);
    let llamacpp_available = state
        .http
        .get(format!("{llamacpp_url}/v1/models"))
        .timeout(Duration::from_millis(900))
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false);

    Ok(NetworkStatus {
        online,
        ollama_available,
        llamacpp_available,
        checked_at: now(),
    })
}
