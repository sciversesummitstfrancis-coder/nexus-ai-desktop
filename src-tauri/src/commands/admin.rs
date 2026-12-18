//! Administrative read surfaces. Every call re-validates ADMIN privileges.

use crate::commands::list_audit;
use crate::db::models::AuditLog;
use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub fn audit_logs(state: State<'_, AppState>, token: String, limit: Option<i64>) -> Result<Vec<AuditLog>, String> {
    list_audit(&state, &token, limit.unwrap_or(200).clamp(1, 1000))
}
