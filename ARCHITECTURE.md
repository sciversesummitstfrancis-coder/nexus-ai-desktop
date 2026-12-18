# NEXUS AI — Architecture

## Layers

```
React UI (src/)
  ├─ store/appStore.ts     Zustand: auth, conversations, models, streaming, theme
  ├─ lib/ipc.ts            Typed invoke/Channel bridge — the only UI→Rust boundary
  ├─ components/           auth, layout, chat, views (shadcn-style primitives)
  └─ index.css             liquid-glass tokens, light/dark themes, markdown styles
        │  Tauri IPC (validated commands only)
Rust backend (src-tauri/src/)
  ├─ commands/             auth, conversations, ai, models, network, plugins, settings, admin
  ├─ db/                   migrations.rs (13 tables), models.rs (serde DTOs)
  ├─ security/             Argon2id, AES-256-GCM, RBAC policy, tokens
  ├─ state.rs              Mutex<Db>, master key, data dir, stop flag
  └─ lib.rs                setup + invoke_handler + tests (mock-runtime command tests)
```

## Data flow — one chat turn

1. UI calls `chat_stream(token, conversationId, text, modelId, attachments, Channel)`.
2. `require_user` validates the session against `sessions` + `users`.
3. Model and provider are resolved from SQLite; if the selected model is cloud and the connectivity probe fails, an installed local model is substituted and a `switched` event is emitted — the conversation is never lost.
4. User message and attachment files are persisted **before** inference (crash-safe). Text files become context; images become data URLs only for vision-capable models.
5. Provider streaming (Ollama NDJSON / OpenAI SSE / Anthropic SSE) emits `token` events through the Tauri `Channel`; the UI renders them incrementally.
6. On completion or `stop_generation`, the assistant message is persisted and a `done` event reloads the transcript.

## Security boundaries

- All privileged commands call `require_role` in Rust; frontend gating is cosmetic only.
- Credentials are encrypted before storage and never serialized back to the UI.
- Uploaded filenames are sanitised (`basename`, alphanumeric + `._-`), sizes capped at 20 MB, and files are written only under `app_data_dir/uploads`.
- No user-controlled string is passed to a shell. The only internal command is a fixed `df` call for free-disk detection.
- Tauri capabilities grant core defaults only; no unrestricted filesystem or shell permissions.
- Master key is generated on first run and stored 0600 in app data.

## Database

`user_version = 1`; tables: users, sessions, conversations, messages, attachments, projects, memories, models, providers, api_credentials, plugins, settings, audit_logs. WAL journaling, foreign keys on, indexes on hot paths. Backups use `VACUUM INTO`; restore validates schema before swapping the connection.

## Trade-offs and known limitations

- Single mutex-serialised connection: simple and safe; inference holds no DB lock across awaits.
- Model discovery infers vision support from model names; explicit capability metadata from providers would be more robust.
- Embedding models are filtered from chat discovery; embedding-only models remain available via other tools.
- Cloud providers are implemented from documented protocols but were not live-tested (no keys in this environment).
- The plugin system is a validated manifest registry, not a dynamic code runtime.
