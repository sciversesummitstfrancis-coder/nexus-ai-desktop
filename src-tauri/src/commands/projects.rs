//! Explicit-permission folder import into a project's local knowledge base.

use crate::commands::require_user;
use crate::db::models::now;
use crate::state::AppState;
use serde::Serialize;
use tauri::State;

#[derive(Debug, Serialize)]
pub struct ProjectFile {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub source_path: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub created_at: String,
}

const ALLOWED: &[&str] = &["txt", "md", "markdown", "csv", "json", "xml", "yaml", "yml", "log", "rs", "py", "ts", "tsx", "js", "jsx", "go", "java", "c", "cpp", "h", "css", "html", "sql", "sh", "toml"];

fn walk(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>, budget: usize) {
    if out.len() >= budget { return; }
    if let Ok(entries) = std::fs::read_dir(dir) {
        let mut paths: Vec<_> = entries.flatten().map(|e| e.path()).collect();
        paths.sort();
        for p in paths {
            if out.len() >= budget { return; }
            if p.is_dir() { walk(&p, out, budget); }
            else if p.is_file() { out.push(p); }
        }
    }
}

#[tauri::command]
pub fn import_project_folder(
    state: State<'_, AppState>,
    token: String,
    project_id: String,
    path: String,
    max_files: Option<i64>,
) -> Result<i64, String> {
    let user = require_user(&state, &token)?;
    let root = std::path::PathBuf::from(&path);
    if path.is_empty() || root.is_relative() { return Err("Provide an absolute folder path".into()); }
    let root = root.canonicalize().map_err(|_| "Folder not found".to_string())?;
    if root.starts_with(&state.data_dir) { return Err("Choose a folder outside the application data directory".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let count: i64 = db.conn.query_row("SELECT COUNT(*) FROM projects WHERE id=?1 AND user_id=?2", rusqlite::params![project_id, user.id], |r| r.get(0)).map_err(|_| "Project not found".to_string())?;
    if count == 0 { return Err("Project not found".into()); }
    drop(db);

    let budget = max_files.unwrap_or(150).clamp(1, 300) as usize;
    let mut files = Vec::new();
    walk(&root, &mut files, budget);
    let mut imported = 0i64;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    for p in files {
        let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
        if !ALLOWED.contains(&ext.as_str()) { continue; }
        let meta = match std::fs::metadata(&p) { Ok(m) => m, Err(_) => continue };
        if meta.len() > 2 * 1024 * 1024 { continue; }
        let content = match std::fs::read_to_string(&p) { Ok(c) => c, Err(_) => continue };
        let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("file").to_string();
        let _ = db.conn.execute(
            "INSERT INTO project_files (id,project_id,name,source_path,mime_type,size_bytes,content,created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8)
             ON CONFLICT(id) DO UPDATE SET content=excluded.content",
            rusqlite::params![uuid::Uuid::new_v4().to_string(), project_id, name, p.to_string_lossy().to_string(),
                format!("text/{ext}"), meta.len() as i64, content.chars().take(20000).collect::<String>(), now()],
        );
        imported += 1;
    }
    Ok(imported)
}

#[tauri::command]
pub fn list_project_files(state: State<'_, AppState>, token: String, project_id: String) -> Result<Vec<ProjectFile>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare(
        "SELECT f.* FROM project_files f JOIN projects p ON p.id=f.project_id
         WHERE f.project_id=?1 AND p.user_id=?2 ORDER BY f.name LIMIT 300",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map(rusqlite::params![project_id, user.id], |r| Ok(ProjectFile {
        id: r.get(0)?, project_id: r.get(1)?, name: r.get(2)?, source_path: r.get(3)?,
        mime_type: r.get(4)?, size_bytes: r.get(5)?, created_at: r.get(6)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn search_project_files(state: State<'_, AppState>, token: String, project_id: String, query: String, limit: Option<i64>) -> Result<Vec<ProjectFile>, String> {
    let user = require_user(&state, &token)?;
    let q = format!("%{}%", query.trim().replace('%', "\\%").replace('_', "\\_"));
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare(
        "SELECT f.* FROM project_files f JOIN projects p ON p.id=f.project_id
         WHERE f.project_id=?1 AND p.user_id=?2 AND (f.name LIKE ?3 ESCAPE '\\' OR f.content LIKE ?3 ESCAPE '\\')
         ORDER BY f.name LIMIT ?4",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map(rusqlite::params![project_id, user.id, q, limit.unwrap_or(30)], |r| Ok(ProjectFile {
        id: r.get(0)?, project_id: r.get(1)?, name: r.get(2)?, source_path: r.get(3)?,
        mime_type: r.get(4)?, size_bytes: r.get(5)?, created_at: r.get(6)?,
    })).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}
