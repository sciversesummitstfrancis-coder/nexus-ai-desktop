//! Settings, backups and storage statistics.

use crate::commands::{audit, require_role, require_user};
use crate::state::AppState;
use serde::Serialize;
use std::collections::BTreeMap;
use std::time::Duration;
use tauri::State;

#[tauri::command]
pub fn get_all_settings(state: State<'_, AppState>, token: String) -> Result<BTreeMap<String, String>, String> {
    require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT key,value FROM settings WHERE scope='global' AND user_id IS NULL").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows.into_iter().collect())
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, token: String, key: String, value: String) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    if key.len() > 100 || value.len() > 4096 { return Err("Setting too large".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    // SQLite treats NULLs as distinct in a UNIQUE index, so ON CONFLICT never
    // fires for global rows (user_id IS NULL) and every write creates a duplicate.
    // Update the existing global row first; insert only when none exists.
    let updated = db.conn.execute(
        "UPDATE settings SET value=?1 WHERE scope='global' AND user_id IS NULL AND key=?2",
        rusqlite::params![value, key],
    ).map_err(|e| e.to_string())?;
    if updated == 0 {
        db.conn.execute(
            "INSERT INTO settings (scope,key,value,user_id) VALUES ('global',?1,?2,NULL)",
            rusqlite::params![key, value],
        ).map_err(|e| e.to_string())?;
    }
    drop(db);
    audit(&state, Some(&admin), "SET_SETTING", &key, &value.chars().take(80).collect::<String>(), true);
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct StorageInfo {
    pub data_dir: String,
    pub database_bytes: u64,
    pub uploads_bytes: u64,
}

fn dir_size(path: &std::path::Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = std::fs::read_dir(path) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() { total += meta.len(); }
            }
        }
    }
    total
}

#[tauri::command]
pub fn storage_info(state: State<'_, AppState>, token: String) -> Result<StorageInfo, String> {
    require_role(&state, &token, "ADMIN")?;
    let db_file = state.data_dir.join("nexus.db");
    Ok(StorageInfo {
        data_dir: state.data_dir.to_string_lossy().to_string(),
        database_bytes: std::fs::metadata(&db_file).map(|m| m.len()).unwrap_or(0),
        uploads_bytes: dir_size(&state.data_dir.join("uploads")),
    })
}

/// Consistent online backup using SQLite's VACUUM INTO (no external tooling).
#[tauri::command]
pub fn export_backup(state: State<'_, AppState>, token: String, destination: String) -> Result<String, String> {
    let user = require_user(&state, &token)?;
    let path = std::path::PathBuf::from(&destination);
    if destination.trim().is_empty() || path.is_relative() { return Err("Provide an absolute destination path".into()); }
    if let Some(parent) = path.parent() {
        if !parent.exists() { return Err("Destination directory does not exist".into()); }
    }
    let escaped = destination.replace('\'', "''");
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute(&format!("VACUUM INTO '{escaped}'"), []).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&user), "EXPORT_BACKUP", &destination, "", true);
    Ok(destination)
}

/// Restore validates a backup before swapping the active connection to it.
#[tauri::command]
pub fn restore_backup(state: State<'_, AppState>, token: String, source: String) -> Result<(), String> {
    let admin = require_role(&state, &token, "OWNER")?;
    let src = std::path::PathBuf::from(&source);
    if !src.exists() { return Err("Backup file not found".into()); }
    // Validate before touching live state.
    {
        let probe = rusqlite::Connection::open_with_flags(&src, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| format!("Not a SQLite database: {e}"))?;
        let version: i64 = probe.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap_or(0);
        let _: i64 = probe.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0)).map_err(|_| "Backup does not contain a valid NEXUS AI user table".to_string())?;
        if version < 1 { return Err("Backup schema version is too old".into()); }
    }
    let restored = state.data_dir.join("nexus-restored.db");
    let _ = std::fs::remove_file(&restored);
    std::fs::copy(&src, &restored).map_err(|e| e.to_string())?;
    let new_db = crate::db::Db::open(&restored).map_err(|e| format!("Could not open restored database: {e}"))?;
    let mut guard = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    *guard = new_db;
    drop(guard);
    audit(&state, Some(&admin), "RESTORE_BACKUP", &source, "Active database switched to restored copy", true);
    Ok(())
}

/// Stop the local inference worker flags (defensive; usually called by UI).
#[tauri::command]
pub fn ping(_state: State<'_, AppState>) -> Result<String, String> {
    Ok("pong".into())
}

/// Kept private so unused imports do not creep in.
#[allow(dead_code)]
fn _timeout() -> Duration { Duration::from_secs(1) }
