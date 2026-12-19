//! Local knowledge graph built from real SQLite relationships — no embeddings required.

use crate::commands::require_user;
use serde::Serialize;
use tauri::State;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct GraphNode { pub id: String, pub label: String, pub kind: String, pub ref_id: String }
#[derive(Debug, Serialize)]
pub struct GraphEdge { pub source: String, pub target: String, pub kind: String }
#[derive(Debug, Serialize)]
pub struct KnowledgeGraph { pub nodes: Vec<GraphNode>, pub edges: Vec<GraphEdge> }

#[tauri::command]
pub fn knowledge_graph(state: State<'_, AppState>, token: String) -> Result<KnowledgeGraph, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut nodes = Vec::new();
    let mut edges = Vec::new();

    let mut projects = Vec::new();
    if let Ok(mut stmt) = db.conn.prepare("SELECT id,name FROM projects WHERE user_id=?1 LIMIT 200") {
        if let Ok(rows) = stmt.query_map([&user.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for row in rows.flatten() { projects.push(row); }
        }
    }
    for (id, name) in &projects {
        nodes.push(GraphNode { id: format!("project:{id}"), label: name.clone(), kind: "project".into(), ref_id: id.clone() });
    }

    let mut notes = Vec::new();
    if let Ok(mut stmt) = db.conn.prepare("SELECT id,title,content,project_id FROM notes WHERE user_id=?1 AND deleted_at IS NULL LIMIT 300") {
        if let Ok(rows) = stmt.query_map([&user.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, Option<String>>(3)?))) {
            for row in rows.flatten() { notes.push(row); }
        }
    }
    for (id, title, content, project_id) in &notes {
        nodes.push(GraphNode { id: format!("note:{id}"), label: title.clone(), kind: "note".into(), ref_id: id.clone() });
        if let Some(pid) = project_id { edges.push(GraphEdge { source: format!("note:{id}"), target: format!("project:{pid}"), kind: "project".into() }); }
        for (other_id, other_title, _, _) in &notes {
            if other_id != id && content.contains(&format!("[[{other_title}]]")) {
                edges.push(GraphEdge { source: format!("note:{id}"), target: format!("note:{other_id}"), kind: "backlink".into() });
            }
        }
    }

    if let Ok(mut stmt) = db.conn.prepare("SELECT id,title,project_id FROM conversations WHERE user_id=?1 LIMIT 300") {
        if let Ok(rows) = stmt.query_map([&user.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?))) {
            for row in rows.flatten() {
                let (id, title, pid) = row;
                nodes.push(GraphNode { id: format!("conv:{id}"), label: title, kind: "conversation".into(), ref_id: id.clone() });
                if let Some(p) = pid { edges.push(GraphEdge { source: format!("conv:{id}"), target: format!("project:{p}"), kind: "project".into() }); }
            }
        }
    }
    if let Ok(mut stmt) = db.conn.prepare("SELECT id,content,project_id FROM memories WHERE user_id=?1 LIMIT 300") {
        if let Ok(rows) = stmt.query_map([&user.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?))) {
            for row in rows.flatten() {
                let (id, content, pid) = row;
                nodes.push(GraphNode { id: format!("memory:{id}"), label: content.chars().take(42).collect(), kind: "memory".into(), ref_id: id.clone() });
                if let Some(p) = pid { edges.push(GraphEdge { source: format!("memory:{id}"), target: format!("project:{p}"), kind: "project".into() }); }
            }
        }
    }
    if let Ok(mut stmt) = db.conn.prepare("SELECT f.id,f.name,f.project_id FROM project_files f JOIN projects p ON p.id=f.project_id WHERE p.user_id=?1 LIMIT 300") {
        if let Ok(rows) = stmt.query_map([&user.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))) {
            for row in rows.flatten() {
                let (id, name, pid) = row;
                nodes.push(GraphNode { id: format!("file:{id}"), label: name, kind: "file".into(), ref_id: id.clone() });
                edges.push(GraphEdge { source: format!("file:{id}"), target: format!("project:{pid}"), kind: "project".into() });
            }
        }
    }
    Ok(KnowledgeGraph { nodes, edges })
}
