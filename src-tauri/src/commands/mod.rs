pub mod admin;
pub mod ai;
pub mod auth;
pub mod conversations;
pub mod models;
pub mod network;
pub mod plugins;
pub mod settings;
pub mod system;
pub mod files;
pub mod memory;
pub mod projects;
pub mod study;
pub mod integrations;
pub mod sync;
pub mod trace;
pub mod graph;
pub mod mesh;

use crate::db::models::{now, AuditLog, User};
use crate::security;
use crate::state::AppState;

/// Validates a session token on every privileged operation.
pub fn require_user(state: &AppState, token: &str) -> Result<User, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let user = db
        .conn
        .query_row(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
             WHERE s.token = ?1 AND s.expires_at > ?2 AND u.disabled = 0",
            rusqlite::params![token, now()],
            User::from_row,
        )
        .map_err(|_| "Session expired or invalid. Please sign in again.".to_string())?;
    Ok(user)
}

pub fn require_role(state: &AppState, token: &str, role: &str) -> Result<User, String> {
    let user = require_user(state, token)?;
    if !security::role_at_least(&user.role, role) {
        return Err(format!("Requires {} privileges", role));
    }
    Ok(user)
}

/// Append-only audit trail for consequential actions.
pub fn audit(
    state: &AppState,
    user: Option<&User>,
    action: &str,
    target: &str,
    details: &str,
    success: bool,
) {
    if let Ok(db) = state.db.lock() {
        let _ = db.conn.execute(
            "INSERT INTO audit_logs (id,user_id,action,target,details,success,created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7)",
            rusqlite::params![
                uuid::Uuid::new_v4().to_string(),
                user.map(|u| u.id.as_str()),
                action,
                target,
                details,
                if success { 1 } else { 0 },
                now(),
            ],
        );
    }
}

pub fn list_audit(state: &AppState, token: &str, limit: i64) -> Result<Vec<AuditLog>, String> {
    let _admin = require_role(state, token, "ADMIN")?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db
        .conn
        .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?1")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([limit], AuditLog::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}
