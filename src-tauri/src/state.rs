use crate::db::Db;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Process-wide state shared with every Tauri command.
/// The SQLite connection is behind a Mutex so all writes are serialised and
/// privileged operations can be validated centrally.
pub struct AppState {
    pub db: Mutex<Db>,
    /// Local key used to encrypt API credentials at rest. Generated on first
    /// run and stored with 0600 permissions in the app data directory.
    pub master_key: [u8; 32],
    pub data_dir: PathBuf,
    pub stop_generation: AtomicBool,
    pub inferring: AtomicBool,
    /// Shared HTTP client avoids duplicating TLS root cert stores and pools per call.
    pub http: reqwest::Client,
    pub sync: Arc<crate::commands::sync::SyncRuntime>,
    pub mesh: Arc<crate::commands::mesh::MeshRuntime>,
    pub startup_ms: u64,
    pub started: Instant,
}

impl AppState {
    pub fn build_http_client() -> reqwest::Client {
        reqwest::Client::builder()
            .pool_max_idle_per_host(2)
            .pool_idle_timeout(Duration::from_secs(20))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    }
}
