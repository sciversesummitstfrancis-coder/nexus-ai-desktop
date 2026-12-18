//! Declarative plugin registry. Manifests describe capabilities and permissions;
//! no plugin code is ever loaded or executed automatically.

use crate::commands::{audit, require_role, require_user};
use crate::db::models::{now, PluginInfo};
use crate::state::AppState;
use tauri::State;

const ALLOWED_PERMISSIONS: &[&str] = &["tools", "file_processors", "model_provider", "research", "productivity", "modes"];

#[tauri::command]
pub fn list_plugins(state: State<'_, AppState>, token: String) -> Result<Vec<PluginInfo>, String> {
    require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT * FROM plugins ORDER BY installed_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], PluginInfo::from_row).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

/// Installs a plugin manifest from an explicit absolute path chosen by the user.
#[tauri::command]
pub fn install_plugin(state: State<'_, AppState>, token: String, manifest_path: String) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    let path = std::path::PathBuf::from(&manifest_path);
    if path.is_relative() || !path.exists() { return Err("Provide an existing absolute manifest path".into()); }
    let bytes = std::fs::read(&path).map_err(|e| format!("Could not read manifest: {e}"))?;
    if bytes.len() > 64 * 1024 { return Err("Manifest is too large".into()); }
    let manifest: serde_json::Value = serde_json::from_slice(&bytes).map_err(|e| format!("Invalid JSON manifest: {e}"))?;
    let get = |k: &str| manifest.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let id = get("id");
    let name = get("name");
    let version = get("version");
    if id.is_empty() || name.is_empty() || id.len() > 100 || name.len() > 120 { return Err("Manifest requires id and name".into()); }
    if version.is_empty() { return Err("Manifest requires a version".into()); }
    let permissions: Vec<String> = manifest.get("permissions").and_then(|v| v.as_array())
        .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default();
    if permissions.iter().any(|p| !ALLOWED_PERMISSIONS.contains(&p.as_str())) {
        return Err("Manifest requests an unknown permission".into());
    }
    let description = get("description");
    let perms_json = serde_json::to_string(&permissions).map_err(|e| e.to_string())?;
    let dest_dir = state.data_dir.join("plugins");
    std::fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    let safe_id: String = id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    std::fs::write(dest_dir.join(format!("{safe_id}.json")), &bytes).map_err(|e| e.to_string())?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute(
        "INSERT INTO plugins (id,name,version,description,enabled,permissions,config_json,source_path,installed_at)
         VALUES (?1,?2,?3,?4,0,?5,'{}',?6,?7)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name,version=excluded.version,description=excluded.description,permissions=excluded.permissions",
        rusqlite::params![id, name, version, description, perms_json, path.to_string_lossy().to_string(), now()],
    ).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&admin), "INSTALL_PLUGIN", &id, &perms_json, true);
    Ok(())
}

#[tauri::command]
pub fn set_plugin_enabled(state: State<'_, AppState>, token: String, id: String, enabled: bool) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("UPDATE plugins SET enabled=?1 WHERE id=?2", rusqlite::params![if enabled { 1 } else { 0 }, id]).map_err(|e| e.to_string())?;
    drop(db);
    audit(&state, Some(&admin), "SET_PLUGIN_ENABLED", &id, &enabled.to_string(), true);
    Ok(())
}

#[tauri::command]
pub fn remove_plugin(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let admin = require_role(&state, &token, "ADMIN")?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM plugins WHERE id=?1", [&id]).map_err(|e| e.to_string())?;
    drop(db);
    let safe_id: String = id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    let _ = std::fs::remove_file(state.data_dir.join("plugins").join(format!("{safe_id}.json")));
    audit(&state, Some(&admin), "REMOVE_PLUGIN", &id, "", true);
    Ok(())
}
