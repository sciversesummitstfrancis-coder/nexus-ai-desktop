//! Real document text extraction using local tools already present on the machine.
//! No plugin code is executed; external converters are fixed allow-listed binaries.

use crate::commands::require_user;
use crate::db::models::{now, Attachment};
use crate::state::AppState;
use base64::Engine;
use serde::Serialize;
use std::process::{Command, Stdio};
use tauri::State;

#[derive(Debug, Serialize)]
pub struct ProcessedDocument {
    pub attachment: Attachment,
    pub text: String,
    pub extractor: String,
}

fn safe_name(name: &str) -> String {
    let base = std::path::Path::new(name).file_name().and_then(|s| s.to_str()).unwrap_or("document");
    let cleaned: String = base.chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' }).collect();
    let cleaned = cleaned.trim_matches('.').to_string();
    if cleaned.is_empty() { "document".into() } else { format!("{}_{}", uuid::Uuid::new_v4().simple(), cleaned) }
}

fn run(cmd: &str, args: &[&str], stdin_bytes: Option<&[u8]>) -> Option<String> {
    let mut child = Command::new(cmd)
        .args(args)
        .stdin(if stdin_bytes.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    if let (Some(bytes), Some(mut input)) = (stdin_bytes, child.stdin.take()) {
        use std::io::Write;
        let _ = input.write_all(bytes);
    }
    let out = child.wait_with_output().ok()?;
    if !out.status.success() { return None; }
    String::from_utf8(out.stdout).ok()
}

#[tauri::command]
pub fn process_document(
    state: State<'_, AppState>,
    token: String,
    name: String,
    mime_type: String,
    data_base64: String,
) -> Result<ProcessedDocument, String> {
    require_user(&state, &token)?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(&data_base64).map_err(|_| "Invalid document data".to_string())?;
    if bytes.is_empty() || bytes.len() > 20 * 1024 * 1024 { return Err("Document must be 1 byte – 20 MB".into()); }

    let filename = safe_name(&name);
    let upload_dir = state.data_dir.join("uploads");
    let tmp_dir = state.data_dir.join("tmp");
    std::fs::create_dir_all(&upload_dir).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;
    let path = upload_dir.join(&filename);
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;

    let lower = name.to_lowercase();
    let (text, extractor) = if lower.ends_with(".pdf") {
        let out = run("pdftotext", &["-layout", &path.to_string_lossy(), "-"], None)
            .ok_or_else(|| "PDF extraction failed: pdftotext is unavailable or could not read this PDF".to_string())?;
        (out, "pdftotext".to_string())
    } else if lower.ends_with(".docx") || lower.ends_with(".xlsx") {
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("doc");
        let _ = run("timeout", &["45", "libreoffice", "--headless", "--convert-to", "txt:Text", "--outdir", &tmp_dir.to_string_lossy(), &path.to_string_lossy()], None);
        let converted = tmp_dir.join(format!("{stem}.txt"));
        let out = std::fs::read_to_string(&converted).map_err(|_| "Conversion failed: LibreOffice could not extract this document".to_string())?;
        let _ = std::fs::remove_file(&converted);
        (out, "libreoffice".to_string())
    } else {
        let out = String::from_utf8(bytes.clone()).map_err(|_| "This binary format has no local text extractor".to_string())?;
        (out, "utf8".to_string())
    };

    let text: String = text.chars().take(24000).collect();
    let attachment = Attachment {
        id: uuid::Uuid::new_v4().to_string(),
        conversation_id: String::new(),
        message_id: None,
        name: filename.clone(),
        mime_type,
        stored_path: path.to_string_lossy().to_string(),
        size_bytes: bytes.len() as i64,
        created_at: now(),
    };
    Ok(ProcessedDocument { attachment, text, extractor })
}
