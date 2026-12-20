//! Local SQLite store. No accounts, no cloud, no sync service.

use rusqlite::Connection;
use std::path::Path;

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA foreign_keys=ON;
         CREATE TABLE IF NOT EXISTS meta (
             key TEXT PRIMARY KEY,
             value TEXT NOT NULL DEFAULT ''
         );
         CREATE TABLE IF NOT EXISTS peers (
             id TEXT PRIMARY KEY,
             name TEXT NOT NULL,
             address TEXT NOT NULL DEFAULT '',
             device_id TEXT NOT NULL,
             secret TEXT NOT NULL DEFAULT '',
             created_at TEXT NOT NULL,
             last_seen TEXT
         );
         CREATE TABLE IF NOT EXISTS messages (
             id TEXT PRIMARY KEY,
             peer_id TEXT NOT NULL,
             direction TEXT NOT NULL,
             content TEXT NOT NULL,
             state TEXT NOT NULL DEFAULT 'delivered',
             created_at TEXT NOT NULL,
             delivered_at TEXT
         );
         CREATE INDEX IF NOT EXISTS idx_mesh_messages ON messages(peer_id, created_at);
         CREATE TABLE IF NOT EXISTS accounts (
             id TEXT PRIMARY KEY,
             username TEXT NOT NULL UNIQUE,
             real_name TEXT NOT NULL DEFAULT '',
             password_hash TEXT NOT NULL,
             created_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS sessions (
             token TEXT PRIMARY KEY,
             account_id TEXT NOT NULL,
             created_at TEXT NOT NULL
         );",
    )?;
    Ok(conn)
}

pub fn meta_get(conn: &Connection, key: &str) -> String {
    conn.query_row("SELECT value FROM meta WHERE key=?1", [key], |r| r.get(0))
        .unwrap_or_default()
}

pub fn meta_set(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO meta (key,value) VALUES (?1,?2)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        rusqlite::params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}
