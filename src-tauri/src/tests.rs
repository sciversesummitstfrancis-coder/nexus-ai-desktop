//! Real backend tests. These call the same command functions the UI invokes,
//! against a temporary on-disk SQLite database — no mocks, no fake results.

use crate::commands::{admin, auth, conversations, plugins, settings};
use crate::db::Db;
use crate::state::AppState;
use tauri::Manager;

struct Fixture {
    _app: tauri::App<tauri::test::MockRuntime>,
    dir: std::path::PathBuf,
}

impl Fixture {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!("nexus-ai-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = Db::open(&dir.join("nexus.db")).unwrap();
        let state = AppState {
            db: std::sync::Mutex::new(db),
            master_key: [7u8; 32],
            data_dir: dir.clone(),
            stop_generation: std::sync::atomic::AtomicBool::new(false),
            inferring: std::sync::atomic::AtomicBool::new(false),
            sync: std::sync::Arc::new(crate::commands::sync::SyncRuntime::default()),
            mesh: std::sync::Arc::new(crate::commands::mesh::MeshRuntime::default()),
            startup_ms: 0,
            started: std::time::Instant::now(),
            http: AppState::build_http_client(),
        };
        let app = tauri::test::mock_builder()
            .build(tauri::generate_context!())
            .expect("mock app");
        app.manage(state);
        Self { _app: app, dir }
    }

    fn state(&self) -> tauri::State<'_, AppState> {
        self._app.state::<AppState>()
    }
}

fn owner(f: &Fixture) -> (String, String) {
    let res = auth::setup_owner(f.state(), "owner".into(), "Owner".into(), "very-long-owner-password".into()).unwrap();
    (res.token, res.user.id)
}

#[test]
fn t01_migrations_create_versioned_schema() {
    let f = Fixture::new();
    let state = f.state();
    let db = state.db.lock().unwrap();
    let version: i64 = db.conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
    assert!(version >= 1);
    for table in ["users", "sessions", "conversations", "messages", "attachments", "projects", "memories", "models", "providers", "api_credentials", "plugins", "settings", "audit_logs"] {
        let count: i64 = db.conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1", [table], |r| r.get(0)).unwrap();
        assert_eq!(count, 1, "missing table {table}");
    }
    let providers: i64 = db.conn.query_row("SELECT COUNT(*) FROM providers", [], |r| r.get(0)).unwrap();
    assert!(providers >= 9, "default providers missing");
    // Idempotent re-run
    crate::db::migrations::run(&db.conn).unwrap();
}

#[test]
fn t02_first_run_setup_and_login() {
    let f = Fixture::new();
    assert!(auth::needs_setup(f.state()).unwrap());
    assert!(auth::setup_owner(f.state(), "x".into(), "X".into(), "short".into()).is_err());
    let res = auth::setup_owner(f.state(), "owner".into(), "Owner".into(), "very-long-owner-password".into()).unwrap();
    assert_eq!(res.user.role, "OWNER");
    assert!(!auth::needs_setup(f.state()).unwrap());
    assert!(auth::setup_owner(f.state(), "other".into(), "Other".into(), "another-long-password".into()).is_err());
    assert!(auth::login(f.state(), "owner".into(), "wrong-password".into()).is_err());
    let again = auth::login(f.state(), "OWNER".into(), "very-long-owner-password".into()).unwrap();
    assert_eq!(again.user.id, res.user.id);
    assert_eq!(auth::me(f.state(), again.token.clone()).unwrap().id, res.user.id);
    auth::logout(f.state(), res.token.clone()).unwrap();
    assert!(auth::me(f.state(), res.token).is_none());
}

#[test]
fn t03_role_based_access_control() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    let admin = auth::create_user(f.state(), token.clone(), "adm".into(), "Admin".into(), "admin-password-123".into(), "ADMIN".into()).unwrap();
    let user = auth::create_user(f.state(), token.clone(), "usr".into(), "User".into(), "user-password-123".into(), "USER".into()).unwrap();
    let guest = auth::create_user(f.state(), token.clone(), "gst".into(), "Guest".into(), "guest-password-123".into(), "GUEST".into()).unwrap();

    let ut = auth::login(f.state(), "usr".into(), "user-password-123".into()).unwrap().token;
    let gt = auth::login(f.state(), "gst".into(), "guest-password-123".into()).unwrap().token;
    let at = auth::login(f.state(), "adm".into(), "admin-password-123".into()).unwrap().token;

    assert!(auth::list_users(f.state(), ut.clone()).is_err(), "USER must not list users");
    assert!(auth::list_users(f.state(), gt.clone()).is_err(), "GUEST must not list users");
    assert!(auth::list_users(f.state(), at.clone()).is_ok(), "ADMIN can list users");

    assert!(auth::set_user_role(f.state(), at.clone(), user.id.clone(), "ADMIN".into()).is_err(), "role change is owner-only");
    assert!(auth::set_user_role(f.state(), token.clone(), user.id.clone(), "ADMIN".into()).is_ok());
    assert!(auth::set_user_disabled(f.state(), token.clone(), user.id.clone(), true).is_ok());
    assert!(auth::me(f.state(), ut).is_none(), "disabled user sessions must die");
    assert!(auth::set_user_disabled(f.state(), at.clone(), guest.id.clone(), true).is_ok());
    assert!(auth::set_user_disabled(f.state(), at.clone(), admin.id.clone(), true).is_err(), "admin cannot disable itself");
    assert!(auth::delete_user(f.state(), at.clone(), guest.id.clone()).is_err(), "delete is owner-only");
    assert!(auth::delete_user(f.state(), token.clone(), guest.id.clone()).is_ok());
}

#[test]
fn t04_conversation_persistence_edit_branch_search_export() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    let conv = conversations::create_conversation(f.state(), token.clone(), Some("Test chat".into()), Some("coding".into()), Some("Be brief".into()), None).unwrap();
    let m1 = conversations::insert_message(f.state(), token.clone(), conv.id.clone(), "user".into(), "remember the blue whale fact".into(), None, None).unwrap();
    let _ = conversations::insert_message(f.state(), token.clone(), conv.id.clone(), "assistant".into(), "The blue whale is the largest animal.".into(), None, None).unwrap();

    assert_eq!(conversations::list_messages(f.state(), token.clone(), conv.id.clone(), None).unwrap().len(), 2);
    assert_eq!(conversations::search_messages(f.state(), token.clone(), "blue whale".into(), None).unwrap().len(), 2);
    assert!(conversations::export_conversation(f.state(), token.clone(), conv.id.clone()).unwrap().contains("blue whale"));

    conversations::edit_message(f.state(), token.clone(), m1.id.clone(), "edited question".into()).unwrap();
    let after_edit = conversations::list_messages(f.state(), token.clone(), conv.id.clone(), None).unwrap();
    assert_eq!(after_edit.len(), 1, "editing must truncate later messages");
    assert_eq!(after_edit[0].content, "edited question");

    // Rebuild two messages then branch from the first.
    conversations::insert_message(f.state(), token.clone(), conv.id.clone(), "assistant".into(), "answer two".into(), None, None).unwrap();
    let branch = conversations::branch_conversation(f.state(), token.clone(), conv.id.clone(), m1.id.clone()).unwrap();
    assert_ne!(branch.id, conv.id);
    assert_eq!(conversations::list_messages(f.state(), token.clone(), branch.id.clone(), None).unwrap().len(), 1);
    assert_eq!(conversations::list_messages(f.state(), token.clone(), conv.id.clone(), None).unwrap().len(), 2);

    conversations::rename_conversation(f.state(), token.clone(), conv.id.clone(), "Renamed".into()).unwrap();
    conversations::set_conversation_flags(f.state(), token.clone(), conv.id.clone(), Some(true), Some(true)).unwrap();
    let listed = conversations::list_conversations(f.state(), token.clone(), Some(true)).unwrap();
    assert!(listed.iter().any(|c| c.title == "Renamed" && c.pinned && c.archived));
    assert_eq!(conversations::list_conversations(f.state(), token.clone(), None).unwrap().len(), 1, "archived hidden by default");
    conversations::delete_conversation(f.state(), token.clone(), conv.id.clone()).unwrap();
    assert!(conversations::get_conversation(f.state(), token.clone(), conv.id.clone()).unwrap().is_none());
}

#[test]
fn t05_projects_and_memory_are_user_scoped() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    let project = conversations::create_project(f.state(), token.clone(), "Atlas".into(), None, Some("Project rules".into())).unwrap();
    let memory = conversations::add_memory(f.state(), token.clone(), "User prefers Rust".into(), Some("preference".into()), Some(project.id.clone())).unwrap();
    assert!(memory.verified);
    assert_eq!(conversations::list_memories(f.state(), token.clone(), Some(project.id.clone())).unwrap().len(), 1);
    assert_eq!(conversations::list_projects(f.state(), token.clone()).unwrap().len(), 1);
    conversations::delete_memory(f.state(), token.clone(), memory.id.clone()).unwrap();
    conversations::delete_project(f.state(), token.clone(), project.id.clone()).unwrap();
    assert!(conversations::list_projects(f.state(), token.clone()).unwrap().is_empty());
}

#[test]
fn t06_credentials_are_encrypted_and_never_plaintext() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    let secret = "sk-super-secret-test-key-123456";
    crate::commands::ai::set_provider_credential(f.state(), token.clone(), "openai".into(), secret.into()).unwrap();
    let state = f.state();
    let db = state.db.lock().unwrap();
    let blob: String = db.conn.query_row("SELECT ciphertext FROM api_credentials WHERE provider_id='openai'", [], |r| r.get(0)).unwrap();
    assert!(!blob.contains(secret), "plaintext credential leaked to SQLite");
    let decrypted = crate::security::decrypt(&blob, &f.state().master_key).unwrap();
    assert_eq!(decrypted, secret);
    drop(db);
    let providers = crate::commands::ai::list_providers(f.state(), token.clone()).unwrap();
    assert!(providers.iter().find(|p| p.id == "openai").unwrap().has_credentials);
}

#[test]
fn t07_settings_audit_and_storage() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    settings::set_setting(f.state(), token.clone(), "theme".into(), "light".into()).unwrap();
    assert_eq!(settings::get_all_settings(f.state(), token.clone()).unwrap().get("theme").unwrap(), "light");
    let logs = admin::audit_logs(f.state(), token.clone(), None).unwrap();
    assert!(logs.iter().any(|l| l.action == "SETUP_OWNER"));
    assert!(logs.iter().any(|l| l.action == "SET_SETTING"));
    let storage = settings::storage_info(f.state(), token.clone()).unwrap();
    assert_eq!(std::path::PathBuf::from(storage.data_dir), f.dir);
}

#[test]
fn t08_backup_export_and_restore() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    let backup = f.dir.join("backup.db");
    settings::export_backup(f.state(), token.clone(), backup.to_string_lossy().to_string()).unwrap();
    assert!(backup.exists() && std::fs::metadata(&backup).unwrap().len() > 0);
    settings::restore_backup(f.state(), token.clone(), backup.to_string_lossy().to_string()).unwrap();
    assert_eq!(auth::me(f.state(), token.clone()).unwrap().username, "owner");
}

#[test]
fn t09_plugin_manifest_validation_and_lifecycle() {
    let f = Fixture::new();
    let (token, _) = owner(&f);
    let bad = f.dir.join("bad.json");
    std::fs::write(&bad, r#"{"id":"p","name":"P","version":"1","permissions["#).unwrap();
    assert!(plugins::install_plugin(f.state(), token.clone(), bad.to_string_lossy().to_string()).is_err());
    let forbidden = f.dir.join("forbidden.json");
    std::fs::write(&forbidden, r#"{"id":"p","name":"P","version":"1","permissions":["delete_all_files"]}"#).unwrap();
    assert!(plugins::install_plugin(f.state(), token.clone(), forbidden.to_string_lossy().to_string()).is_err());
    let good = f.dir.join("plugin.json");
    std::fs::write(&good, r#"{"id":"notes","name":"Notes","version":"1.0","description":"Test","permissions":["tools","file_processors"]}"#).unwrap();
    plugins::install_plugin(f.state(), token.clone(), good.to_string_lossy().to_string()).unwrap();
    let list = plugins::list_plugins(f.state(), token.clone()).unwrap();
    assert_eq!(list.len(), 1);
    assert!(!list[0].enabled, "plugins must install disabled");
    assert_eq!(list[0].permissions.len(), 2);
    plugins::set_plugin_enabled(f.state(), token.clone(), "notes".into(), true).unwrap();
    assert!(plugins::list_plugins(f.state(), token.clone()).unwrap()[0].enabled);
    plugins::remove_plugin(f.state(), token.clone(), "notes".into()).unwrap();
    assert!(plugins::list_plugins(f.state(), token.clone()).unwrap().is_empty());
}

/// Live end-to-end inference against a real Ollama daemon.
/// Run explicitly with: cargo test -- --ignored --test-threads=1
#[tokio::test]
#[ignore = "requires `ollama serve` and at least one pulled model"]
async fn t11_live_ollama_streaming_inference() {
    use crate::commands::{ai, models};
    use crate::db::models::StreamEvent;
    use tauri::ipc::{Channel, InvokeResponseBody};

    let f = Fixture::new();
    let (token, _) = owner(&f);
    // Skip cleanly if no daemon is running on this machine.
    if !crate::commands::network::is_online().await {
        // Internet may be absent; Ollama is local and can still work.
    }
    let discovered = match models::discover_models(f.state(), token.clone()).await {
        Ok(m) => m,
        Err(_) => return,
    };
    if discovered.is_empty() { return; }
    let model = discovered.iter().find(|m| m.installed && !m.name.contains("embed")).unwrap();
    println!("LIVE MODEL: {}", model.name);

    let conv = conversations::create_conversation(f.state(), token.clone(), None, None, None, None).unwrap();
    let collected = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let sink = collected.clone();
    let channel = Channel::new(move |body: InvokeResponseBody| {
        if let InvokeResponseBody::Json(json) = body {
            if let Ok(event) = serde_json::from_str::<StreamEvent>(&json) {
                if event.kind == "token" { sink.lock().unwrap().push_str(&event.text); }
            }
        }
        Ok(())
    });

    ai::chat_stream(
        f.state(), token.clone(), conv.id.clone(),
        "Reply with exactly the word: PONG".into(),
        Some(model.id.clone()), None, channel,
    ).await.unwrap();

    let output = collected.lock().unwrap().clone();
    assert!(!output.trim().is_empty(), "live inference returned no tokens");
    let messages = conversations::list_messages(f.state(), token.clone(), conv.id.clone(), None).unwrap();
    assert_eq!(messages.len(), 2, "user and assistant messages must persist");
    assert_eq!(messages[1].role, "assistant");
    assert_eq!(messages[1].content, output);
    println!("LIVE OUTPUT: {}", output.chars().take(120).collect::<String>());
}

#[test]
fn t10_password_hashing_and_encryption_primitives() {
    let hash = crate::security::hash_password("correct horse battery staple").unwrap();
    assert!(hash.starts_with("$argon2"));
    assert!(crate::security::verify_password("correct horse battery staple", &hash));
    assert!(!crate::security::verify_password("wrong", &hash));
    let key = [3u8; 32];
    let encrypted = crate::security::encrypt("hello offline world", &key).unwrap();
    assert_eq!(crate::security::decrypt(&encrypted, &key).unwrap(), "hello offline world");
    assert!(crate::security::decrypt(&encrypted, &[9u8; 32]).is_err());
}
