//! Explicit, user-consented integration with Oceanic (external application).
//! No Oceanic source is bundled or executed inside this process.

use crate::commands::{audit, require_user};
use crate::state::AppState;
use std::process::Command;
use tauri::State;

#[tauri::command]
pub fn launch_oceanic(state: State<'_, AppState>, token: String, executable_path: String) -> Result<(), String> {
    let user = require_user(&state, &token)?;
    let path = std::path::PathBuf::from(&executable_path);
    if path.is_relative() { return Err("Provide an absolute path to the Oceanic executable".into()); }
    if !path.exists() { return Err("Oceanic executable not found at that path".into()); }
    // No shell, no arguments from the UI — only the exact path the user chose.
    Command::new(&path).spawn().map_err(|e| format!("Could not launch Oceanic: {e}"))?;
    audit(&state, Some(&user), "LAUNCH_INTEGRATION", "oceanic", &path.to_string_lossy(), true);
    Ok(())
}

#[tauri::command]
pub fn check_oceanic(state: State<'_, AppState>, token: String, executable_path: String) -> Result<bool, String> {
    require_user(&state, &token)?;
    let path = std::path::PathBuf::from(&executable_path);
    Ok(!executable_path.is_empty() && path.is_absolute() && path.exists())
}
