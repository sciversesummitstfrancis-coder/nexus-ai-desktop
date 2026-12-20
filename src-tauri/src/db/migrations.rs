//! Schema migrations. Idempotent, versioned via `PRAGMA user_version`.
//! Every table required by the NEXUS AI specification is created here.

use rusqlite::Connection;

const SCHEMA_V1: &str = r#"
-- Identity & access control -------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                 TEXT PRIMARY KEY,
    username           TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name       TEXT NOT NULL,
    password_hash      TEXT NOT NULL,
    role               TEXT NOT NULL CHECK(role IN ('OWNER','ADMIN','USER','GUEST')),
    disabled           INTEGER NOT NULL DEFAULT 0,
    created_at         TEXT NOT NULL,
    last_login         TEXT,
    usage_limit_tokens INTEGER NOT NULL DEFAULT -1,
    usage_used_tokens  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    label      TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Conversations & messages --------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id          TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title               TEXT NOT NULL DEFAULT 'New conversation',
    system_instructions TEXT NOT NULL DEFAULT '',
    mode                TEXT NOT NULL DEFAULT 'general',
    model_id            TEXT,
    pinned              INTEGER NOT NULL DEFAULT 0,
    archived            INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_project ON conversations(project_id);

CREATE TABLE IF NOT EXISTS messages (
    id              TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
    content         TEXT NOT NULL,
    model_id        TEXT,
    parent_id       TEXT REFERENCES messages(id) ON DELETE SET NULL,
    branch          TEXT NOT NULL DEFAULT 'main',
    token_count     INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS attachments (
    id              TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    message_id      TEXT REFERENCES messages(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    mime_type       TEXT NOT NULL,
    stored_path     TEXT NOT NULL,
    size_bytes      INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_conversation ON attachments(conversation_id);

-- Projects & knowledge ------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    instructions    TEXT NOT NULL DEFAULT '',
    preferred_model TEXT,
    folder_path     TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

CREATE TABLE IF NOT EXISTS memories (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
    content    TEXT NOT NULL,
    category   TEXT NOT NULL DEFAULT 'fact',
    source     TEXT NOT NULL DEFAULT 'user',
    verified   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);
CREATE INDEX IF NOT EXISTS idx_memories_project ON memories(project_id);

-- Models, providers & credentials -------------------------------------------
CREATE TABLE IF NOT EXISTS models (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    display_name   TEXT NOT NULL,
    provider_id    TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
    family         TEXT NOT NULL DEFAULT '',
    context_window INTEGER NOT NULL DEFAULT 8192,
    capabilities   TEXT NOT NULL DEFAULT '["text"]',
    is_local       INTEGER NOT NULL DEFAULT 1,
    installed      INTEGER NOT NULL DEFAULT 0,
    size_bytes     INTEGER NOT NULL DEFAULT 0,
    quant          TEXT NOT NULL DEFAULT '',
    params_json    TEXT NOT NULL DEFAULT '{}',
    description    TEXT NOT NULL DEFAULT '',
    updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_models_provider ON models(provider_id);

CREATE TABLE IF NOT EXISTS providers (
    id        TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    kind      TEXT NOT NULL CHECK(kind IN ('ollama','llamacpp','openai_compat','anthropic')),
    base_url  TEXT NOT NULL DEFAULT '',
    is_local  INTEGER NOT NULL DEFAULT 0,
    enabled   INTEGER NOT NULL DEFAULT 1,
    config_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS api_credentials (
    provider_id TEXT PRIMARY KEY REFERENCES providers(id) ON DELETE CASCADE,
    ciphertext  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

-- Plugins, settings, audit --------------------------------------------------
CREATE TABLE IF NOT EXISTS plugins (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    version        TEXT NOT NULL DEFAULT '0.0.0',
    description    TEXT NOT NULL DEFAULT '',
    enabled        INTEGER NOT NULL DEFAULT 0,
    permissions    TEXT NOT NULL DEFAULT '[]',
    config_json    TEXT NOT NULL DEFAULT '{}',
    source_path    TEXT NOT NULL DEFAULT '',
    installed_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    scope   TEXT NOT NULL DEFAULT 'global',
    user_id TEXT,
    key     TEXT NOT NULL,
    value   TEXT NOT NULL,
    PRIMARY KEY (scope, key, user_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id         TEXT PRIMARY KEY,
    user_id    TEXT,
    action     TEXT NOT NULL,
    target     TEXT NOT NULL DEFAULT '',
    details    TEXT NOT NULL DEFAULT '',
    success    INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
"#;

/// Seed rows that make a fresh install immediately usable offline.
const SEED_V1: &str = r#"
INSERT OR IGNORE INTO providers (id, name, kind, base_url, is_local, enabled, config_json) VALUES
 ('ollama','Ollama','ollama','http://127.0.0.1:11434',1,1,'{}'),
 ('llamacpp','llama.cpp','llamacpp','http://127.0.0.1:8080',1,0,'{}'),
 ('openai','OpenAI','openai_compat','https://api.openai.com/v1',0,0,'{}'),
 ('anthropic','Anthropic Claude','anthropic','https://api.anthropic.com/v1',0,0,'{}'),
 ('grok','xAI Grok','openai_compat','https://api.x.ai/v1',0,0,'{}'),
 ('gemini','Google Gemini','openai_compat','https://generativelanguage.googleapis.com/v1beta/openai',0,0,'{}'),
 ('deepseek','DeepSeek','openai_compat','https://api.deepseek.com/v1',0,0,'{}'),
 ('openrouter','OpenRouter','openai_compat','https://openrouter.ai/api/v1',0,0,'{}'),
 ('custom','Custom endpoint','openai_compat','',0,0,'{}');

INSERT OR IGNORE INTO settings (scope, key, value) VALUES
 ('global','theme','system'),
 ('global','default_model_id',''),
 ('global','offline_fallback_model_id',''),
 ('global','max_concurrent_models','1'),
 ('global','stream_enabled','1'),
 ('global','memory_enabled','1'),
 ('global','auto_offline_switch','1'),
 ('global','ollama_base_url','http://127.0.0.1:11434'),
 ('global','llamacpp_base_url','http://127.0.0.1:8080');
"#;

const SCHEMA_V4: &str = r#"
ALTER TABLE conversations ADD COLUMN parent_conversation_id TEXT;
CREATE TABLE IF NOT EXISTS inference_stats (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    model_id TEXT,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    elapsed_ms INTEGER NOT NULL DEFAULT 0,
    ttft_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stats_conv ON inference_stats(conversation_id, created_at DESC);
CREATE TABLE IF NOT EXISTS memory_embeddings (
    memory_id TEXT PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE,
    model TEXT NOT NULL,
    vector TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS project_files (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    source_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    content TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_project_files ON project_files(project_id);
"#;

/// Curated NEXUS-branded model catalog. `name` is the real Ollama tag;
/// `display_name` is the product-facing identity.
const SEED_V9: &str = r#"
INSERT OR IGNORE INTO models (id,name,display_name,provider_id,family,context_window,capabilities,is_local,installed,size_bytes,quant,params_json,description,updated_at) VALUES
 ('ollama:qwen3:8b','qwen3:8b','NEXUS 3.0 Flash','ollama','qwen3',32768,'["text"]',1,0,5200000000,'Q4_K_M','{}','Qwen3 8B — strong balanced local model',''),
 ('ollama:qwen3:14b','qwen3:14b','NEXUS 3.0 Pro','ollama','qwen3',32768,'["text"]',1,0,9000000000,'Q4_K_M','{}','Qwen3 14B — high-capacity local model',''),
 ('ollama:qwen3:32b','qwen3:32b','NEXUS 3.0 Max','ollama','qwen3',32768,'["text"]',1,0,20000000000,'Q4_K_M','{}','Qwen3 32B — large, needs 16GB+ RAM',''),
 ('ollama:qwen2.5-coder:7b','qwen2.5-coder:7b','NEXUS Coder Pro','ollama','qwen2',32768,'["text"]',1,0,4700000000,'Q4_K_M','{}','Qwen2.5 Coder 7B',''),
 ('ollama:qwen2.5-coder:14b','qwen2.5-coder:14b','NEXUS Coder Max','ollama','qwen2',32768,'["text"]',1,0,9000000000,'Q4_K_M','{}','Qwen2.5 Coder 14B',''),
 ('ollama:qwen2.5vl:3b','qwen2.5vl:3b','NEXUS Vision VL','ollama','qwen2vl',32768,'["text","vision"]',1,0,2200000000,'Q4_K_M','{}','Qwen2.5-VL 3B vision-language',''),
 ('ollama:qwen2.5vl:7b','qwen2.5vl:7b','NEXUS Vision VL Pro','ollama','qwen2vl',32768,'["text","vision"]',1,0,4700000000,'Q4_K_M','{}','Qwen2.5-VL 7B vision-language',''),
 ('ollama:llama3.2:1b','llama3.2:1b','NEXUS Llama Mini','ollama','llama',32768,'["text"]',1,0,800000000,'Q4_K_M','{}','Llama 3.2 1B',''),
 ('ollama:llama3.2:3b','llama3.2:3b','NEXUS Llama','ollama','llama',32768,'["text"]',1,0,2000000000,'Q4_K_M','{}','Llama 3.2 3B',''),
 ('ollama:smollm2:1.7b','smollm2:1.7b','NEXUS Smol','ollama','smollm',32768,'["text"]',1,0,1100000000,'Q4_K_M','{}','SmolLM2 1.7B',''),
 ('ollama:deepseek-r1:8b','deepseek-r1:8b','NEXUS Reason 8B','ollama','deepseek',32768,'["text"]',1,0,5200000000,'Q4_K_M','{}','DeepSeek-R1 distilled 8B',''),
 ('ollama:gemma3:12b','gemma3:12b','NEXUS Vision 12B','ollama','gemma3',32768,'["text","vision"]',1,0,7800000000,'Q4_K_M','{}','Gemma 3 12B vision',''),
 ('ollama:granite3.3:2b','granite3.3:2b','NEXUS Granite','ollama','granite',32768,'["text"]',1,0,1500000000,'Q4_K_M','{}','IBM Granite 3.3 2B','');
"#;

const SEED_V8: &str = r#"
INSERT OR IGNORE INTO models (id,name,display_name,provider_id,family,context_window,capabilities,is_local,installed,size_bytes,quant,params_json,description,updated_at) VALUES
 ('ollama:qwen3:0.6b','qwen3:0.6b','NEXUS 1.0 Micro','ollama','qwen3',32768,'["text"]',1,0,520000000,'Q4_K_M','{}','Tiny fully local model',''),
 ('ollama:qwen3:1.7b','qwen3:1.7b','NEXUS 1.5 Swift','ollama','qwen3',32768,'["text"]',1,0,1100000000,'Q4_K_M','{}','Fast compact local model',''),
 ('ollama:qwen3:4b','qwen3:4b','NEXUS 2.5','ollama','qwen3',32768,'["text"]',1,0,2600000000,'Q4_K_M','{}','Balanced local model',''),
 ('ollama:qwen2.5-coder:1.5b','qwen2.5-coder:1.5b','NEXUS Code Mini 1.5','ollama','qwen2',32768,'["text"]',1,0,1100000000,'Q4_K_M','{}','Coding on low-spec hardware',''),
 ('ollama:phi4-mini','phi4-mini','NEXUS Reasoning Mini','ollama','phi',16384,'["text"]',1,0,2400000000,'Q4_K_M','{}','Microsoft Phi-4 mini, open weights',''),
 ('ollama:mistral:7b','mistral:7b','NEXUS Mistral','ollama','mistral',32768,'["text"]',1,0,4200000000,'Q4_K_M','{}','Mistral 7B open weights',''),
 ('ollama:deepseek-r1:7b','deepseek-r1:7b','NEXUS Reason Pro','ollama','deepseek',32768,'["text"]',1,0,4700000000,'Q4_K_M','{}','DeepSeek R1 distilled local',''),
 ('ollama:llava:13b','llava:13b','NEXUS Vision Pro','ollama','llava',8192,'["text","vision"]',1,0,8000000000,'Q4_K_M','{}','High-capacity local vision model',''),
 ('ollama:gemma3:4b','gemma3:4b','NEXUS Vision 4B','ollama','gemma3',32768,'["text","vision"]',1,0,3300000000,'Q4_K_M','{}','Google Gemma 3 vision, open weights',''),
 ('ollama:qwen2.5:1.5b','qwen2.5:1.5b','NEXUS 1.5 Air','ollama','qwen2',32768,'["text"]',1,0,1100000000,'Q4_K_M','{}','Lightweight general model','');
"#;

const SCHEMA_V5: &str = r#"
CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_user ON notes(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS flashcards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL DEFAULT 'note',
    source_id TEXT,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    ease REAL NOT NULL DEFAULT 2.5,
    interval_days REAL NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    due_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cards_due ON flashcards(user_id, due_at);
CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    questions_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mindmaps (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    mermaid TEXT NOT NULL,
    outline TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    due_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_due ON calendar_events(user_id, due_at);
"#;

const SEED_V4: &str = r#"
INSERT OR IGNORE INTO models (id,name,display_name,provider_id,family,context_window,capabilities,is_local,installed,size_bytes,quant,params_json,description,updated_at) VALUES
 ('ollama:qwen2.5:3b','qwen2.5:3b','NEXUS 1.0','ollama','qwen2',32768,'["text"]',1,0,1980000000,'Q4_K_M','{}','Balanced local assistant',''),
 ('ollama:qwen2.5:0.5b','qwen2.5:0.5b','NEXUS 1.0 Air','ollama','qwen2',32768,'["text"]',1,0,400000000,'Q4_K_M','{}','Ultralight assistant for 8 GB machines',''),
 ('ollama:qwen3.5:0.8b','qwen3.5:0.8b','NEXUS 1.5','ollama','qwen3',32768,'["text"]',1,0,600000000,'Q4_K_M','{}','Fast compact reasoning model',''),
 ('ollama:qwen2.5-coder:3b','qwen2.5-coder:3b','NEXUS 2.0 Code','ollama','qwen2',32768,'["text"]',1,0,1980000000,'Q4_K_M','{}','Coding specialist',''),
 ('ollama:qwen2.5-coder:0.5b','qwen2.5-coder:0.5b','NEXUS Code Mini','ollama','qwen2',32768,'["text"]',1,0,400000000,'Q4_K_M','{}','Coding on low-spec hardware',''),
 ('ollama:llava:7b','llava:7b','NEXUS Vision','ollama','llava',8192,'["text","vision"]',1,0,4200000000,'Q4_K_M','{}','Image and document understanding',''),
 ('ollama:gemma3:1b','gemma3:1b','NEXUS Vision Mini','ollama','gemma3',8192,'["text","vision"]',1,0,850000000,'Q4_K_M','{}','Compact vision-language model',''),
 ('ollama:deepseek-r1:1.5b','deepseek-r1:1.5b','NEXUS Reason','ollama','deepseek',32768,'["text"]',1,0,1100000000,'Q4_K_M','{}','Local reasoning model',''),
 ('ollama:qwen2.5:14b','qwen2.5:14b','NEXUS Pro','ollama','qwen2',32768,'["text"]',1,0,9000000000,'Q4_K_M','{}','High-capacity local model',''),
 ('ollama:nomic-embed-text','nomic-embed-text','NEXUS Embed','ollama','nomic',8192,'["embedding"]',1,0,270000000,'F16','{}','Local embeddings for semantic memory','');
"#;

const SEED_V2: &str = r#"
INSERT OR IGNORE INTO settings (scope,key,value) VALUES
 ('global','fast_offline','0'),
 ('global','ollama_num_thread','0'),
 ('global','ollama_keep_alive','10m');
"#;

pub fn run(conn: &Connection) -> Result<(), rusqlite::Error> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version < 1 {
        conn.execute_batch(SCHEMA_V1)?;
        conn.execute_batch(SEED_V1)?;
        conn.pragma_update(None, "user_version", 1)?;
    }
    if version < 2 {
        conn.execute_batch(SEED_V2)?;
        conn.pragma_update(None, "user_version", 2)?;
    }
    if version < 3 {
        conn.execute_batch("INSERT OR IGNORE INTO settings (scope,key,value) VALUES ('global','low_spec','0');")?;
        conn.pragma_update(None, "user_version", 3)?;
    }
    if version < 4 {
        conn.execute_batch(SCHEMA_V4)?;
        conn.execute_batch(SEED_V4)?;
        conn.pragma_update(None, "user_version", 4)?;
    }
    if version < 5 {
        conn.execute_batch(SCHEMA_V5)?;
        conn.pragma_update(None, "user_version", 5)?;
    }
    if version < 6 {
        conn.execute_batch("CREATE TABLE IF NOT EXISTS sketches (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, project_id TEXT REFERENCES projects(id) ON DELETE SET NULL, name TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL); CREATE INDEX IF NOT EXISTS idx_sketches_user ON sketches(user_id);")?;
        conn.pragma_update(None, "user_version", 6)?;
    }
    if version < 7 {
        conn.execute_batch(r#"
            ALTER TABLE notes ADD COLUMN deleted_at TEXT;
            CREATE TABLE IF NOT EXISTS canvas_nodes (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
                x REAL NOT NULL DEFAULT 40,
                y REAL NOT NULL DEFAULT 40,
                updated_at TEXT NOT NULL
            );
        "#)?;
        conn.pragma_update(None, "user_version", 7)?;
    }
    if version < 8 {
        conn.execute_batch(SEED_V8)?;
        conn.pragma_update(None, "user_version", 8)?;
    }
    if version < 9 {
        conn.execute_batch(SEED_V9)?;
        conn.pragma_update(None, "user_version", 9)?;
    }
    if version < 14 {
        conn.execute_batch(r#"
            CREATE TABLE IF NOT EXISTS mesh_peers (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                device_id TEXT NOT NULL,
                name TEXT NOT NULL,
                address TEXT NOT NULL,
                secret TEXT NOT NULL,
                created_at TEXT NOT NULL,
                last_seen TEXT
            );
            CREATE TABLE IF NOT EXISTS mesh_messages (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                peer_id TEXT NOT NULL,
                direction TEXT NOT NULL,
                content TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'delivered',
                created_at TEXT NOT NULL,
                delivered_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_mesh_msgs ON mesh_messages(user_id, peer_id, created_at);
            CREATE TABLE IF NOT EXISTS sync_conflicts (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                entity TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                local_updated TEXT NOT NULL DEFAULT '',
                remote_updated TEXT NOT NULL DEFAULT '',
                remote_json TEXT NOT NULL DEFAULT '',
                resolution TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL
            );
        "#)?;
        conn.pragma_update(None, "user_version", 14)?;
    }
    if version < 12 {
        conn.execute_batch("INSERT OR IGNORE INTO settings (scope,key,value) VALUES ('global','sync_conversations','1'),('global','sync_notes','1'),('global','sync_study','1'),('global','sync_sketches','1');")?;
        conn.pragma_update(None, "user_version", 12)?;
    }
    if version < 11 {
        conn.execute_batch(r#"
            CREATE TABLE IF NOT EXISTS inference_traces (
                id TEXT PRIMARY KEY,
                message_id TEXT,
                conversation_id TEXT NOT NULL,
                model_id TEXT,
                provider TEXT NOT NULL DEFAULT '',
                provider_path TEXT NOT NULL DEFAULT 'local',
                system_prompt TEXT NOT NULL DEFAULT '',
                prompt_messages_json TEXT NOT NULL DEFAULT '[]',
                context_tokens INTEGER NOT NULL DEFAULT 0,
                ttft_ms INTEGER NOT NULL DEFAULT 0,
                elapsed_ms INTEGER NOT NULL DEFAULT 0,
                prompt_tokens INTEGER NOT NULL DEFAULT 0,
                completion_tokens INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_trace_conv ON inference_traces(conversation_id, created_at DESC);
            CREATE TABLE IF NOT EXISTS privacy_events (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                target TEXT NOT NULL DEFAULT '',
                details TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_privacy_user ON privacy_events(user_id, created_at DESC);
        "#)?;
        conn.pragma_update(None, "user_version", 11)?;
    }
    if version < 15 {
        // Global rows use user_id IS NULL. SQLite treats NULLs as distinct in a
        // UNIQUE index, so toggles written through the UI created duplicate rows
        // and the backend read whichever one happened to come first. Keep the
        // newest value, then prevent duplicates with a NULL-safe unique index.
        conn.execute_batch(r#"
            DELETE FROM settings WHERE scope='global' AND user_id IS NULL AND rowid NOT IN (
                SELECT MAX(rowid) FROM settings WHERE scope='global' AND user_id IS NULL GROUP BY key
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_global_key
                ON settings(scope,key,COALESCE(user_id,''));
            INSERT INTO settings (scope,key,value) SELECT 'global','sync_conversations','1'
                WHERE NOT EXISTS (SELECT 1 FROM settings WHERE scope='global' AND key='sync_conversations' AND user_id IS NULL);
            INSERT INTO settings (scope,key,value) SELECT 'global','sync_notes','1'
                WHERE NOT EXISTS (SELECT 1 FROM settings WHERE scope='global' AND key='sync_notes' AND user_id IS NULL);
            INSERT INTO settings (scope,key,value) SELECT 'global','sync_study','1'
                WHERE NOT EXISTS (SELECT 1 FROM settings WHERE scope='global' AND key='sync_study' AND user_id IS NULL);
            INSERT INTO settings (scope,key,value) SELECT 'global','sync_sketches','1'
                WHERE NOT EXISTS (SELECT 1 FROM settings WHERE scope='global' AND key='sync_sketches' AND user_id IS NULL);
        "#)?;
        conn.pragma_update(None, "user_version", 15)?;
    }
    Ok(())
}
