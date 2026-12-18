//! Conversation, message, project and memory persistence. All queries are
//! scoped to the authenticated user (no cross-user data access).

use crate::commands::{audit, require_user};
use crate::db::models::{now, Conversation, Memory, Message, Project, User};
use crate::state::AppState;
use tauri::State;

const CONV_SELECT: &str =
    "SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id) AS message_count
     FROM conversations c";

fn owned_conversation(
    db: &crate::db::Db,
    user: &User,
    id: &str,
) -> Result<Conversation, String> {
    db.conn
        .query_row(
            &format!("{CONV_SELECT} WHERE c.id=?1 AND c.user_id=?2"),
            rusqlite::params![id, user.id],
            Conversation::from_row,
        )
        .map_err(|_| "Conversation not found".to_string())
}

#[tauri::command]
pub fn create_conversation(
    state: State<'_, AppState>,
    token: String,
    title: Option<String>,
    mode: Option<String>,
    system_instructions: Option<String>,
    project_id: Option<String>,
) -> Result<Conversation, String> {
    let user = require_user(&state, &token)?;
    if user.role == "GUEST" {
        // Guests may converse but cannot create permanent projects; conversations are fine.
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let ts = now();
    db.conn
        .execute(
            "INSERT INTO conversations (id,user_id,project_id,title,system_instructions,mode,model_id,pinned,archived,created_at,updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,NULL,0,0,?7,?7)",
            rusqlite::params![
                id,
                user.id,
                project_id,
                title.unwrap_or_else(|| "New conversation".into()),
                system_instructions.unwrap_or_default(),
                mode.unwrap_or_else(|| "general".into()),
                ts,
            ],
        )
        .map_err(|e| e.to_string())?;
    let conv = owned_conversation(&db, &user, &id)?;
    Ok(conv)
}

#[tauri::command]
pub fn list_conversations(
    state: State<'_, AppState>,
    token: String,
    include_archived: Option<bool>,
) -> Result<Vec<Conversation>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let sql = format!(
        "{CONV_SELECT} WHERE c.user_id=?1 {} ORDER BY c.pinned DESC, c.updated_at DESC LIMIT 500",
        if include_archived.unwrap_or(false) { "" } else { "AND c.archived=0" }
    );
    let mut stmt = db.conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([&user.id], Conversation::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn get_conversation(
    state: State<'_, AppState>,
    token: String,
    id: String,
) -> Result<Option<Conversation>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    match db.conn.query_row(
        &format!("{CONV_SELECT} WHERE c.id=?1 AND c.user_id=?2"),
        rusqlite::params![id, user.id],
        Conversation::from_row,
    ) {
        Ok(c) => Ok(Some(c)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn touch(db: &crate::db::Db, id: &str) -> Result<(), String> {
    db.conn
        .execute("UPDATE conversations SET updated_at=?1 WHERE id=?2", rusqlite::params![now(), id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn rename_conversation(
    state: State<'_, AppState>,
    token: String,
    id: String,
    title: String,
) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let title = title.trim().to_string();
    if title.is_empty() { return Err("Title cannot be empty".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &id)?;
    db.conn
        .execute("UPDATE conversations SET title=?1 WHERE id=?2", [&title, &id])
        .map_err(|e| e.to_string())?;
    touch(&db, &id)?;
    Ok(())
}

#[tauri::command]
pub fn set_conversation_flags(
    state: State<'_, AppState>,
    token: String,
    id: String,
    pinned: Option<bool>,
    archived: Option<bool>,
) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &id)?;
    if let Some(p) = pinned {
        db.conn.execute("UPDATE conversations SET pinned=?1 WHERE id=?2", rusqlite::params![if p { 1 } else { 0 }, id]).map_err(|e| e.to_string())?;
    }
    if let Some(a) = archived {
        db.conn.execute("UPDATE conversations SET archived=?1 WHERE id=?2", rusqlite::params![if a { 1 } else { 0 }, id]).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn set_conversation_meta(
    state: State<'_, AppState>,
    token: String,
    id: String,
    mode: Option<String>,
    system_instructions: Option<String>,
    model_id: Option<String>,
) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &id)?;
    if let Some(m) = mode {
        db.conn.execute("UPDATE conversations SET mode=?1 WHERE id=?2", [&m, &id]).map_err(|e| e.to_string())?;
    }
    if let Some(s) = system_instructions {
        db.conn.execute("UPDATE conversations SET system_instructions=?1 WHERE id=?2", [&s, &id]).map_err(|e| e.to_string())?;
    }
    if let Some(m) = model_id {
        db.conn.execute("UPDATE conversations SET model_id=?1 WHERE id=?2", [&m, &id]).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn delete_conversation(
    state: State<'_, AppState>,
    token: String,
    id: String,
) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &id)?;
    db.conn.execute("DELETE FROM conversations WHERE id=?1", [&id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_messages(
    state: State<'_, AppState>,
    token: String,
    conversation_id: String,
    branch: Option<String>,
) -> Result<Vec<Message>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &conversation_id)?;
    let mut stmt = db
        .conn
        .prepare("SELECT * FROM messages WHERE conversation_id=?1 AND branch=?2 ORDER BY rowid")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(rusqlite::params![conversation_id, branch.unwrap_or_else(|| "main".into())], Message::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

/// Latest-first window of messages, returned in chronological order.
/// Keeps long histories out of memory and off the wire.
#[tauri::command]
pub fn list_messages_paged(
    state: State<'_, AppState>,
    token: String,
    conversation_id: String,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<Message>, String> {
    let user = require_user(&state, &token)?;
    let limit = limit.unwrap_or(100).clamp(1, 400);
    let offset = offset.unwrap_or(0).max(0);
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &conversation_id)?;
    let mut stmt = db
        .conn
        .prepare("SELECT * FROM messages WHERE conversation_id=?1 AND branch='main' ORDER BY rowid DESC LIMIT ?2 OFFSET ?3")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt
        .query_map(rusqlite::params![conversation_id, limit, offset], Message::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    rows.reverse();
    Ok(rows)
}

#[tauri::command]
pub fn insert_message(
    state: State<'_, AppState>,
    token: String,
    conversation_id: String,
    role: String,
    content: String,
    model_id: Option<String>,
    branch: Option<String>,
) -> Result<Message, String> {
    let user = require_user(&state, &token)?;
    if !matches!(role.as_str(), "user" | "assistant" | "system") {
        return Err("Invalid message role".into());
    }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    owned_conversation(&db, &user, &conversation_id)?;
    let id = uuid::Uuid::new_v4().to_string();
    db.conn
        .execute(
            "INSERT INTO messages (id,conversation_id,role,content,model_id,parent_id,branch,token_count,created_at)
             VALUES (?1,?2,?3,?4,?5,NULL,?6,0,?7)",
            rusqlite::params![id, conversation_id, role, content, model_id, branch.unwrap_or_else(|| "main".into()), now()],
        )
        .map_err(|e| e.to_string())?;
    touch(&db, &conversation_id)?;
    db.conn
        .query_row("SELECT * FROM messages WHERE id=?1", [&id], Message::from_row)
        .map_err(|e| e.to_string())
}

/// Editing a message truncates everything that came after it on the same branch,
/// so the next generation starts from the edited point (ChatGPT-style).
#[tauri::command]
pub fn edit_message(
    state: State<'_, AppState>,
    token: String,
    message_id: String,
    content: String,
) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let (conversation_id, rowid, branch): (String, i64, String) = db
        .conn
        .query_row(
            "SELECT m.conversation_id,m.rowid,m.branch FROM messages m
             JOIN conversations c ON c.id=m.conversation_id
             WHERE m.id=?1 AND c.user_id=?2",
            rusqlite::params![message_id, user.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|_| "Message not found".to_string())?;
    db.conn
        .execute("UPDATE messages SET content=?1 WHERE id=?2", [&content, &message_id])
        .map_err(|e| e.to_string())?;
    db.conn
        .execute(
            "DELETE FROM messages WHERE conversation_id=?1 AND branch=?2 AND rowid>?3",
            rusqlite::params![conversation_id, branch, rowid],
        )
        .map_err(|e| e.to_string())?;
    touch(&db, &conversation_id)?;
    Ok(())
}

/// Conversation branching: clone all messages up to and including `from_message_id`
/// into a brand-new conversation, keeping originals immutable.
#[tauri::command]
pub fn branch_conversation(
    state: State<'_, AppState>,
    token: String,
    conversation_id: String,
    from_message_id: String,
) -> Result<Conversation, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let original = owned_conversation(&db, &user, &conversation_id)?;
    let (rowid, branch): (i64, String) = db
        .conn
        .query_row(
            "SELECT rowid,branch FROM messages WHERE id=?1 AND conversation_id=?2",
            rusqlite::params![from_message_id, conversation_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "Message not found".to_string())?;
    let new_id = uuid::Uuid::new_v4().to_string();
    let ts = now();
    db.conn
        .execute(
            "INSERT INTO conversations (id,user_id,project_id,parent_conversation_id,title,system_instructions,mode,model_id,pinned,archived,created_at,updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,0,0,?9,?9)",
            rusqlite::params![
                new_id, user.id, original.project_id, conversation_id,
                format!("{} (branch)", original.title), original.system_instructions,
                original.mode, original.model_id, ts,
            ],
        )
        .map_err(|e| e.to_string())?;
    let mut stmt = db
        .conn
        .prepare("SELECT * FROM messages WHERE conversation_id=?1 AND branch=?2 AND rowid<=?3 ORDER BY rowid")
        .map_err(|e| e.to_string())?;
    let messages = stmt
        .query_map(rusqlite::params![conversation_id, branch, rowid], Message::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    drop(stmt);
    for m in messages {
        db.conn
            .execute(
                "INSERT INTO messages (id,conversation_id,role,content,model_id,parent_id,branch,token_count,created_at)
                 VALUES (?1,?2,?3,?4,?5,NULL,?6,?7,?8)",
                rusqlite::params![uuid::Uuid::new_v4().to_string(), new_id, m.role, m.content, m.model_id, "main", m.token_count, m.created_at],
            )
            .map_err(|e| e.to_string())?;
    }
    owned_conversation(&db, &user, &new_id)
}

#[tauri::command]
pub fn search_messages(
    state: State<'_, AppState>,
    token: String,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<Message>, String> {
    let user = require_user(&state, &token)?;
    let q = format!("%{}%", query.trim().replace('%', "\\%").replace('_', "\\_"));
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db
        .conn
        .prepare(
            "SELECT m.* FROM messages m JOIN conversations c ON c.id=m.conversation_id
             WHERE c.user_id=?1 AND (m.content LIKE ?2 ESCAPE '\\' OR c.title LIKE ?2 ESCAPE '\\')
             ORDER BY m.created_at DESC LIMIT ?3",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(rusqlite::params![user.id, q, limit.unwrap_or(50)], Message::from_row)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn export_conversation(
    state: State<'_, AppState>,
    token: String,
    conversation_id: String,
) -> Result<String, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let conv = owned_conversation(&db, &user, &conversation_id)?;
    let mut stmt = db
        .conn
        .prepare("SELECT role,content,created_at FROM messages WHERE conversation_id=?1 ORDER BY created_at, rowid")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([&conversation_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut out = format!("# {}\n\n_Mode: {} · Exported: {}_\n\n", conv.title, conv.mode, now());
    for (role, content, ts) in rows {
        out.push_str(&format!("## {} · {}\n\n{}\n\n", role, ts, content));
    }
    drop(stmt);
    drop(db);
    audit(&state, Some(&user), "EXPORT_CONVERSATION", &conversation_id, "", true);
    Ok(out)
}

// ----- Projects -------------------------------------------------------------

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>, token: String) -> Result<Vec<Project>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let mut stmt = db.conn.prepare("SELECT * FROM projects WHERE user_id=?1 ORDER BY updated_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([&user.id], Project::from_row).map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    token: String,
    name: String,
    description: Option<String>,
    instructions: Option<String>,
) -> Result<Project, String> {
    let user = require_user(&state, &token)?;
    if user.role == "GUEST" { return Err("Guests cannot create projects".into()); }
    let name = name.trim().to_string();
    if name.is_empty() { return Err("Project name is required".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let ts = now();
    db.conn.execute(
        "INSERT INTO projects (id,user_id,name,description,instructions,preferred_model,folder_path,created_at,updated_at)
         VALUES (?1,?2,?3,?4,?5,NULL,NULL,?6,?6)",
        rusqlite::params![id, user.id, name, description.unwrap_or_default(), instructions.unwrap_or_default(), ts],
    ).map_err(|e| e.to_string())?;
    db.conn.query_row("SELECT * FROM projects WHERE id=?1", [&id], Project::from_row).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_project(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM projects WHERE id=?1 AND user_id=?2", [&id, &user.id]).map_err(|e| e.to_string())?;
    Ok(())
}

// ----- Memories -------------------------------------------------------------

#[tauri::command]
pub fn list_memories(
    state: State<'_, AppState>,
    token: String,
    project_id: Option<String>,
) -> Result<Vec<Memory>, String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let sql = match &project_id {
        Some(_) => "SELECT * FROM memories WHERE user_id=?1 AND project_id=?2 ORDER BY updated_at DESC",
        None => "SELECT * FROM memories WHERE user_id=?1 ORDER BY updated_at DESC",
    };
    let mut stmt = db.conn.prepare(sql).map_err(|e| e.to_string())?;
    let rows = match &project_id {
        Some(pid) => stmt.query_map(rusqlite::params![user.id, pid], Memory::from_row),
        None => stmt.query_map([&user.id], Memory::from_row),
    }.map_err(|e| e.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
    Ok(rows)
}

#[tauri::command]
pub fn add_memory(
    state: State<'_, AppState>,
    token: String,
    content: String,
    category: Option<String>,
    project_id: Option<String>,
) -> Result<Memory, String> {
    let user = require_user(&state, &token)?;
    let content = content.trim().to_string();
    if content.is_empty() { return Err("Memory content is required".into()); }
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let ts = now();
    db.conn.execute(
        "INSERT INTO memories (id,user_id,project_id,content,category,source,verified,created_at,updated_at)
         VALUES (?1,?2,?3,?4,?5,'user',1,?6,?6)",
        rusqlite::params![id, user.id, project_id, content, category.unwrap_or_else(|| "fact".into()), ts],
    ).map_err(|e| e.to_string())?;
    db.conn.query_row("SELECT * FROM memories WHERE id=?1", [&id], Memory::from_row).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_memory(state: State<'_, AppState>, token: String, id: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let db = state.db.lock().map_err(|_| "Database lock unavailable".to_string())?;
    db.conn.execute("DELETE FROM memories WHERE id=?1 AND user_id=?2", [&id, &user.id]).map_err(|e| e.to_string())?;
    Ok(())
}
