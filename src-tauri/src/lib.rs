pub mod commands;
pub mod db;
pub mod security;
pub mod state;

#[cfg(test)]
mod tests;

use state::AppState;
use tauri::Manager;

fn load_or_create_key(data_dir: &std::path::Path) -> Result<[u8; 32], String> {
    use std::io::Write;
    let path = data_dir.join("master.key");
    if path.exists() {
        let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let bytes = hex::decode(text.trim()).map_err(|e| format!("Corrupt master key: {e}"))?;
        if bytes.len() != 32 { return Err("Corrupt master key length".into()); }
        let mut key = [0u8; 32];
        key.copy_from_slice(&bytes);
        return Ok(key);
    }
    let key = security::random_key();
    let mut file = std::fs::File::create(&path).map_err(|e| format!("Could not create master key: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    file.write_all(hex::encode(key).as_bytes()).map_err(|e| e.to_string())?;
    Ok(key)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let started = std::time::Instant::now();
            let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
            std::fs::create_dir_all(data_dir.join("uploads")).map_err(|e| e.to_string())?;
            std::fs::create_dir_all(data_dir.join("exports")).map_err(|e| e.to_string())?;
            let master_key = load_or_create_key(&data_dir)?;
            let db = db::Db::open(&data_dir.join("nexus.db")).map_err(|e| e.to_string())?;
            app.manage(AppState {
                db: std::sync::Mutex::new(db),
                master_key,
                data_dir,
                stop_generation: std::sync::atomic::AtomicBool::new(false),
                inferring: std::sync::atomic::AtomicBool::new(false),
                sync: std::sync::Arc::new(commands::sync::SyncRuntime::default()),
                mesh: std::sync::Arc::new(commands::mesh::MeshRuntime::default()),
                startup_ms: started.elapsed().as_millis() as u64,
                started,
                http: AppState::build_http_client(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::auth::needs_setup,
            commands::auth::setup_owner,
            commands::auth::login,
            commands::auth::logout,
            commands::auth::me,
            commands::auth::list_users,
            commands::auth::create_user,
            commands::auth::set_user_disabled,
            commands::auth::delete_user,
            commands::auth::reset_password,
            commands::auth::set_user_role,
            commands::auth::set_usage_limit,
            commands::auth::list_sessions,
            commands::auth::revoke_user_sessions,
            commands::conversations::create_conversation,
            commands::conversations::list_conversations,
            commands::conversations::get_conversation,
            commands::conversations::rename_conversation,
            commands::conversations::set_conversation_flags,
            commands::conversations::set_conversation_meta,
            commands::conversations::delete_conversation,
            commands::conversations::list_messages,
            commands::conversations::list_messages_paged,
            commands::conversations::insert_message,
            commands::conversations::edit_message,
            commands::conversations::branch_conversation,
            commands::conversations::search_messages,
            commands::conversations::export_conversation,
            commands::conversations::list_projects,
            commands::conversations::create_project,
            commands::conversations::delete_project,
            commands::conversations::list_memories,
            commands::conversations::add_memory,
            commands::conversations::delete_memory,
            commands::models::discover_models,
            commands::models::list_models,
            commands::models::set_default_model,
            commands::models::update_model_params,
            commands::models::pull_model,
            commands::models::warm_model,
            commands::models::model_fit,
            commands::models::model_fits,
            commands::models::remove_model,
            commands::models::hardware_info,
            commands::ai::list_providers,
            commands::ai::upsert_provider,
            commands::ai::set_provider_credential,
            commands::ai::clear_provider_credential,
            commands::ai::stop_generation,
            commands::ai::chat_stream,
            commands::ai::inference_stats,
            commands::network::network_status,
            commands::settings::get_all_settings,
            commands::settings::set_setting,
            commands::settings::storage_info,
            commands::settings::export_backup,
            commands::settings::restore_backup,
            commands::settings::ping,
            commands::admin::audit_logs,
            commands::system::resource_status,
            commands::system::benchmark_snapshot,
            commands::files::process_document,
            commands::memory::index_memory,
            commands::memory::search_memories_semantic,
            commands::projects::import_project_folder,
            commands::projects::list_project_files,
            commands::projects::search_project_files,
            commands::study::generate_study_pack,
            commands::study::list_notes,
            commands::study::save_note,
            commands::study::delete_note,
            commands::study::list_flashcards,
            commands::study::review_flashcard,
            commands::study::list_quizzes,
            commands::study::list_mindmaps,
            commands::study::list_calendar_events,
            commands::study::add_calendar_event,
            commands::study::delete_calendar_event,
            commands::study::compare_documents,
            commands::study::save_sketch,
            commands::study::list_sketches,
            commands::study::delete_sketch,
            commands::study::list_trashed_notes,
            commands::study::restore_note,
            commands::study::list_canvas_nodes,
            commands::study::save_canvas_node,
            commands::study::export_workspace,
            commands::study::import_workspace,
            commands::integrations::launch_oceanic,
            commands::integrations::check_oceanic,
            commands::sync::start_lan_sync,
            commands::sync::stop_lan_sync,
            commands::sync::sync_status,
            commands::sync::sync_qr_svg,
            commands::sync::pull_sync,
            commands::sync::sync_login,
            commands::sync::list_sync_conflicts,
            commands::sync::resolve_sync_conflict,
            commands::trace::get_prompt_trace,
            commands::trace::list_traces,
            commands::trace::privacy_ledger,
            commands::trace::export_trace,
            commands::graph::knowledge_graph,
            commands::mesh::mesh_start,
            commands::mesh::mesh_stop,
            commands::mesh::mesh_qr_svg,
            commands::mesh::mesh_status,
            commands::mesh::mesh_pair,
            commands::mesh::mesh_peers,
            commands::mesh::mesh_send,
            commands::mesh::mesh_poll,
            commands::mesh::mesh_messages,
            commands::plugins::list_plugins,
            commands::plugins::install_plugin,
            commands::plugins::set_plugin_enabled,
            commands::plugins::remove_plugin,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NEXUS AI");
}
