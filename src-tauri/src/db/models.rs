//! Shared, serialisable data structures used across every layer.

use rusqlite::Row;
use serde::{Deserialize, Serialize};

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub disabled: bool,
    pub created_at: String,
    pub last_login: Option<String>,
    pub usage_limit_tokens: i64,
    pub usage_used_tokens: i64,
}

impl User {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            username: row.get("username")?,
            display_name: row.get("display_name")?,
            role: row.get("role")?,
            disabled: row.get::<_, i64>("disabled")? != 0,
            created_at: row.get("created_at")?,
            last_login: row.get("last_login")?,
            usage_limit_tokens: row.get("usage_limit_tokens")?,
            usage_used_tokens: row.get("usage_used_tokens")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LoginResponse {
    pub token: String,
    pub user: User,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conversation {
    pub id: String,
    pub user_id: String,
    pub project_id: Option<String>,
    pub parent_conversation_id: Option<String>,
    pub title: String,
    pub system_instructions: String,
    pub mode: String,
    pub model_id: Option<String>,
    pub pinned: bool,
    pub archived: bool,
    pub created_at: String,
    pub updated_at: String,
    pub message_count: i64,
}

impl Conversation {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            user_id: row.get("user_id")?,
            project_id: row.get("project_id")?,
            parent_conversation_id: row.get("parent_conversation_id")?,
            title: row.get("title")?,
            system_instructions: row.get("system_instructions")?,
            mode: row.get("mode")?,
            model_id: row.get("model_id")?,
            pinned: row.get::<_, i64>("pinned")? != 0,
            archived: row.get::<_, i64>("archived")? != 0,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
            message_count: row.get("message_count")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub model_id: Option<String>,
    pub parent_id: Option<String>,
    pub branch: String,
    pub token_count: i64,
    pub created_at: String,
}

impl Message {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            conversation_id: row.get("conversation_id")?,
            role: row.get("role")?,
            content: row.get("content")?,
            model_id: row.get("model_id")?,
            parent_id: row.get("parent_id")?,
            branch: row.get("branch")?,
            token_count: row.get("token_count")?,
            created_at: row.get("created_at")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Attachment {
    pub id: String,
    pub conversation_id: String,
    pub message_id: Option<String>,
    pub name: String,
    pub mime_type: String,
    pub stored_path: String,
    pub size_bytes: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub description: String,
    pub instructions: String,
    pub preferred_model: Option<String>,
    pub folder_path: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

impl Project {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            user_id: row.get("user_id")?,
            name: row.get("name")?,
            description: row.get("description")?,
            instructions: row.get("instructions")?,
            preferred_model: row.get("preferred_model")?,
            folder_path: row.get("folder_path")?,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Memory {
    pub id: String,
    pub user_id: String,
    pub project_id: Option<String>,
    pub content: String,
    pub category: String,
    pub source: String,
    pub verified: bool,
    pub created_at: String,
    pub updated_at: String,
}

impl Memory {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            user_id: row.get("user_id")?,
            project_id: row.get("project_id")?,
            content: row.get("content")?,
            category: row.get("category")?,
            source: row.get("source")?,
            verified: row.get::<_, i64>("verified")? != 0,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub display_name: String,
    pub provider_id: String,
    pub family: String,
    pub context_window: i64,
    pub capabilities: Vec<String>,
    pub is_local: bool,
    pub installed: bool,
    pub size_bytes: i64,
    pub quant: String,
    pub params_json: String,
    pub description: String,
    pub updated_at: String,
}

impl ModelInfo {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        let caps: String = row.get("capabilities")?;
        let capabilities = serde_json::from_str(&caps).unwrap_or_else(|_| vec!["text".to_string()]);
        Ok(Self {
            id: row.get("id")?,
            name: row.get("name")?,
            display_name: row.get("display_name")?,
            provider_id: row.get("provider_id")?,
            family: row.get("family")?,
            context_window: row.get("context_window")?,
            capabilities,
            is_local: row.get::<_, i64>("is_local")? != 0,
            installed: row.get::<_, i64>("installed")? != 0,
            size_bytes: row.get("size_bytes")?,
            quant: row.get("quant")?,
            params_json: row.get("params_json")?,
            description: row.get("description")?,
            updated_at: row.get("updated_at")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Provider {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub base_url: String,
    pub is_local: bool,
    pub enabled: bool,
    pub has_credentials: bool,
    pub config_json: String,
}

impl Provider {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        let id: String = row.get("id")?;
        let has_credentials: i64 = row.get("has_credentials")?;
        Ok(Self {
            id,
            name: row.get("name")?,
            kind: row.get("kind")?,
            base_url: row.get("base_url")?,
            is_local: row.get::<_, i64>("is_local")? != 0,
            enabled: row.get::<_, i64>("enabled")? != 0,
            has_credentials: has_credentials != 0,
            config_json: row.get("config_json")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLog {
    pub id: String,
    pub user_id: Option<String>,
    pub action: String,
    pub target: String,
    pub details: String,
    pub success: bool,
    pub created_at: String,
}

impl AuditLog {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            user_id: row.get("user_id")?,
            action: row.get("action")?,
            target: row.get("target")?,
            details: row.get("details")?,
            success: row.get::<_, i64>("success")? != 0,
            created_at: row.get("created_at")?,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub enabled: bool,
    pub permissions: Vec<String>,
    pub installed_at: String,
}

impl PluginInfo {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        let perms: String = row.get("permissions")?;
        Ok(Self {
            id: row.get("id")?,
            name: row.get("name")?,
            version: row.get("version")?,
            description: row.get("description")?,
            enabled: row.get::<_, i64>("enabled")? != 0,
            permissions: serde_json::from_str(&perms).unwrap_or_default(),
            installed_at: row.get("installed_at")?,
        })
    }
}

/// A single message sent to an AI provider.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
    /// Optional base64 data URLs for multimodal input.
    pub images: Option<Vec<String>>,
}

/// Events streamed from the Rust inference worker to the React UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamEvent {
    pub kind: String, // status | token | done | error | switched
    pub text: String,
    pub model_id: Option<String>,
    pub message_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkStatus {
    pub online: bool,
    pub ollama_available: bool,
    pub llamacpp_available: bool,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareInfo {
    pub os: String,
    pub arch: String,
    pub cpu_cores: usize,
    pub total_ram_gb: f64,
    pub free_disk_gb: f64,
    pub gpu_hint: String,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachmentInput {
    pub name: String,
    pub mime_type: String,
    /// Base64-encoded file contents (no path is ever trusted from the UI).
    pub data_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionInfo {
    pub token_prefix: String,
    pub user_id: String,
    pub created_at: String,
    pub expires_at: String,
    pub label: Option<String>,
}
