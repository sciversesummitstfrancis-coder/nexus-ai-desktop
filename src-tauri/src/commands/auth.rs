//! Local authentication and role-based user management. No remote auth server.

use crate::commands::{audit, require_role, require_user};
use crate::db::models::{now, LoginResponse, User};
use crate::security;
use crate::state::AppState;
use tauri::State;

fn new_session(db: &mut crate::db::Db, user_id: &str) -> Result<String, String> {
    let token = security::random_token();
    let created = now();
    let expires = chrono::Utc::now() + chrono::Duration::days(30);
    let expires = expires.to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    db.conn
        .execute(
            "INSERT INTO sessions (token,user_id,created_at,expires_at,label) VALUES (?1,?2,?3,?4,'desktop')",
            rusqlite::params![token, user_id, created, expires],
        )
        .map_err(|e| e.to_string())?;
    Ok(token)
}

fn valid_role(role: &str) -> bool {
    matches!(role, "OWNER" | "ADMIN" | "USER" | "GUEST")
}

#[tauri::command]
pub fn needs_setup(state: State<'_, AppState>) -> Result<bool, String> {
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let count: i64 = db
        .conn
        .query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    Ok(count == 0)
}

#[tauri::command]
pub fn setup_owner(
    state: State<'_, AppState>,
    username: String,
    display_name: String,
    password: String,
) -> Result<LoginResponse, String> {
    let username = username.trim().to_lowercase();
    let display_name = display_name.trim().to_string();
    if username.is_empty() || display_name.is_empty() {
        return Err("Username and display name are required".into());
    }
    if !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("Username may only contain letters, numbers, _ and -".into());
    }
    if password.len() < 12 {
        return Err("Owner password must be at least 12 characters".into());
    }
    let hash = security::hash_password(&password)?;
    let mut db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let count: i64 = db.conn.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0)).map_err(|e| e.to_string())?;
    if count != 0 {
        return Err("Setup is already complete".into());
    }
    let id = uuid::Uuid::new_v4().to_string();
    let created = now();
    db.conn
        .execute(
            "INSERT INTO users (id,username,display_name,password_hash,role,disabled,created_at,usage_limit_tokens,usage_used_tokens)
             VALUES (?1,?2,?3,?4,'OWNER',0,?5,-1,0)",
            rusqlite::params![id, username, display_name, hash, created],
        )
        .map_err(|e| format!("Could not create owner: {e}"))?;
    let token = new_session(&mut db, &id)?;
    drop(db);
    let user = require_user(&state, &token)?;
    audit(&state, Some(&user), "SETUP_OWNER", &id, "First-run administrator created", true);
    Ok(LoginResponse { token, user })
}

#[tauri::command]
pub fn login(
    state: State<'_, AppState>,
    username: String,
    password: String,
) -> Result<LoginResponse, String> {
    let username = username.trim().to_lowercase();
    let mut db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let (id, hash): (String, String) = db
        .conn
        .query_row(
            "SELECT id,password_hash FROM users WHERE username=?1",
            [&username],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "Invalid username or password".to_string())?;
    let disabled: i64 = db
        .conn
        .query_row("SELECT disabled FROM users WHERE id=?1", [&id], |r| r.get(0))
        .map_err(|_| "Invalid username or password".to_string())?;
    if disabled != 0 {
        return Err("This account has been disabled".into());
    }
    if !security::verify_password(&password, &hash) {
        return Err("Invalid username or password".into());
    }
    let ts = now();
    db.conn
        .execute("UPDATE users SET last_login=?1 WHERE id=?2", rusqlite::params![ts, id])
        .map_err(|e| e.to_string())?;
    let token = new_session(&mut db, &id)?;
    drop(db);
    let user = require_user(&state, &token)?;
    audit(&state, Some(&user), "LOGIN", &id, "Local sign-in", true);
    Ok(LoginResponse { token, user })
}

#[tauri::command]
pub fn logout(state: State<'_, AppState>, token: String) -> Result<bool, String> {
    let user = require_user(&state, &token).ok();
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn
        .execute("DELETE FROM sessions WHERE token=?1", [&token])
        .map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, user.as_ref(), "LOGOUT", "", "Session ended", true);
    Ok(true)
}

#[tauri::command]
pub fn me(state: State<'_, AppState>, token: String) -> Option<User> {
    require_user(&state, &token).ok()
}

#[tauri::command]
pub fn list_users(state: State<'_, AppState>, token: String) -> Result<Vec<User>, String> {
    require_role(&state, &token, "ADMIN")?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db
        .conn
        .prepare("SELECT * FROM users ORDER BY created_at")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], User::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn create_user(
    state: State<'_, AppState>,
    token: String,
    username: String,
    display_name: String,
    password: String,
    role: String,
) -> Result<User, String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    if !valid_role(&role) {
        return Err("Invalid role".into());
    }
    if role == "OWNER" && admin.role != "OWNER" {
        return Err("Only an owner can create another owner".into());
    }
    let username = username.trim().to_lowercase();
    if username.is_empty() || password.len() < 10 {
        return Err("Username required and password must be at least 10 characters".into());
    }
    let hash = security::hash_password(&password)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    db.conn
        .execute(
            "INSERT INTO users (id,username,display_name,password_hash,role,disabled,created_at,usage_limit_tokens,usage_used_tokens)
             VALUES (?1,?2,?3,?4,?5,0,?6,-1,0)",
            rusqlite::params![id, username, display_name.trim(), hash, role, now()],
        )
        .map_err(|e| format!("Could not create user: {e}"))?;
    let user = db
        .conn
        .query_row("SELECT * FROM users WHERE id=?1", [&id], User::from_row)
        .map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&admin), "CREATE_USER", &id, &format!("role={role}"), true);
    Ok(user)
}

#[tauri::command]
pub fn set_user_disabled(
    state: State<'_, AppState>,
    token: String,
    user_id: String,
    disabled: bool,
) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    if user_id == admin.id {
        return Err("You cannot disable your own account".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let role: String = db
        .conn
        .query_row("SELECT role FROM users WHERE id=?1", [&user_id], |r| r.get(0))
        .map_err(|_| "User not found".to_string())?;
    if role == "OWNER" {
        return Err("The owner account cannot be disabled".into());
    }
    db.conn
        .execute("UPDATE users SET disabled=?1 WHERE id=?2", rusqlite::params![if disabled { 1 } else { 0 }, user_id])
        .map_err(|e| e.to_string())?;
    if disabled {
        db.conn.execute("DELETE FROM sessions WHERE user_id=?1", [&user_id]).map_err(|e| e.to_string())?;
    }
    drop(db);
    audit(&state, Some(&admin), "SET_USER_DISABLED", &user_id, &disabled.to_string(), true);
    Ok(())
}

#[tauri::command]
pub fn delete_user(
    state: State<'_, AppState>,
    token: String,
    user_id: String,
) -> Result<(), String> {
    let owner = require_role(&state, &token, "OWNER")?;
    if user_id == owner.id {
        return Err("You cannot delete your own account".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let role: String = db
        .conn
        .query_row("SELECT role FROM users WHERE id=?1", [&user_id], |r| r.get(0))
        .map_err(|_| "User not found".to_string())?;
    if role == "OWNER" {
        return Err("The owner account cannot be deleted".into());
    }
    db.conn.execute("DELETE FROM users WHERE id=?1", [&user_id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&owner), "DELETE_USER", &user_id, "", true);
    Ok(())
}

#[tauri::command]
pub fn reset_password(
    state: State<'_, AppState>,
    token: String,
    user_id: String,
    new_password: String,
) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    if new_password.len() < 10 {
        return Err("New password must be at least 10 characters".into());
    }
    let hash = security::hash_password(&new_password)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn
        .execute("UPDATE users SET password_hash=?1 WHERE id=?2", [&hash, &user_id])
        .map_err(|e| e.to_string())?;
    db.conn.execute("DELETE FROM sessions WHERE user_id=?1", [&user_id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&admin), "RESET_PASSWORD", &user_id, "", true);
    Ok(())
}

#[tauri::command]
pub fn set_user_role(
    state: State<'_, AppState>,
    token: String,
    user_id: String,
    role: String,
) -> Result<(), String> {
    let owner = require_role(&state, &token, "OWNER")?;
    if !valid_role(&role) {
        return Err("Invalid role".into());
    }
    if user_id == owner.id && role != "OWNER" {
        return Err("The owner cannot demote themselves".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("UPDATE users SET role=?1 WHERE id=?2", [&role, &user_id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&owner), "SET_USER_ROLE", &user_id, &role, true);
    Ok(())
}

#[tauri::command]
pub fn list_sessions(state: State<'_, AppState>, token: String) -> Result<Vec<crate::db::models::SessionInfo>, String> {
    require_role(&state, &token, "ADMIN")?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT token,user_id,created_at,expires_at,label FROM sessions ORDER BY created_at DESC LIMIT 200").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| {
        let full: String = r.get(0)?;
        Ok(crate::db::models::SessionInfo {
            token_prefix: format!("{}…{}", &full[..8.min(full.len())], &full[full.len().saturating_sub(4)..]),
            user_id: r.get(1)?, created_at: r.get(2)?, expires_at: r.get(3)?, label: r.get(4)?,
        })
    }).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn revoke_user_sessions(state: State<'_, AppState>, token: String, user_id: String) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM sessions WHERE user_id=?1", [&user_id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&admin), "REVOKE_SESSIONS", &user_id, "", true);
    Ok(())
}

#[tauri::command]
pub fn set_usage_limit(
    state: State<'_, AppState>,
    token: String,
    user_id: String,
    limit: i64,
) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    if limit < -1 {
        return Err("Limit must be -1 (unlimited) or a non-negative number".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn
        .execute("UPDATE users SET usage_limit_tokens=?1 WHERE id=?2", rusqlite::params![limit, user_id])
        .map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&admin), "SET_USAGE_LIMIT", &user_id, &limit.to_string(), true);
    Ok(())
}
