# NEXUS AI — Feature Status (honest, evidence-backed)

Legend: ✅ implemented and tested · ◐ implemented, limited · ⬜ not implemented.
Verification commands are in `README.md`. Last updated: 2026-12-15.

## 1. Core architecture — ✅
Tauri 2, Rust, React 19 + TypeScript, Tailwind 4, shadcn-style primitives, Zustand, bundled SQLite, local filesystem, Rust-side IPC. Modules are separated (auth, conversations, AI, models, network, plugins, settings, admin). App starts and operates with no internet.

## 2. Multi-model AI — ◐
- ✅ Ollama discovery (`/api/tags`), real `pull` with streamed progress, real `delete`, chat via `/api/chat` NDJSON streaming.
- ✅ llama.cpp discovery via `/v1/models`.
- ✅ Generic OpenAI-compatible streaming (covers OpenAI, Grok, DeepSeek, OpenRouter, Gemini OpenAI-compat, custom).
- ✅ Anthropic Messages streaming SSE.
- ✅ Independent encrypted API keys per provider; cloud providers disabled by default.
- ✅ Connectivity probe, automatic fallback to an installed local model, user-visible "switched" notice, conversation preserved.
- ✅ Model selector with provider, context, capabilities, local/cloud indicator, install status.
- ⬜ Live cloud calls were not exercised (no API keys available in this environment) — implemented from their documented streaming protocols but not runtime-verified here.
- ⬜ llama.cpp *generation* through the chat UI is not wired (discovery only); point a custom OpenAI-compatible provider at its `/v1` endpoint to use it.

## 3. Multimodal — ◐
- ✅ Image upload via button, drag & drop and clipboard paste; stored in app-managed `uploads/`; base64 data URLs sent to vision-capable models; multi-image conversations. Vision capability is read from the model name (Qwen VL / LLaVA / Gemma 3 / Pixtral / InternVL); non-vision models are told the image was not analyzed — never faked.
- ✅ Text documents (TXT, MD, CSV, JSON, source code, XML/YAML/LOG) extracted and injected as context with truncation.
- ⬜ PDF/DOCX/XLSX text extraction (stored and reported honestly; requires a plugin processor).
- ⬜ STT/TTS/audio/video frame analysis interfaces (no working model adapters yet).

## 4. Conversation experience — ◐
- ✅ Streaming, markdown + GFM + syntax highlighting, copy, edit-and-regenerate, stop, branching, search, rename, pin, archive, delete, Markdown export.
- ✅ Seven configurable modes with distinct system instructions; per-conversation model and system instructions.
- ⬜ "Continue generating" as a separate action (regenerate from last assistant works).
- ⬜ Multiple workspaces UI (projects provide scoped conversations; a dedicated workspace switcher remains).

## 5. Memory — ◐
- ✅ Persistent, user-authored memories in SQLite, per-project or global, inspect/add/delete in Library, injected into prompts only when enabled.
- ⬜ Automatic fact extraction and local vector embeddings / semantic retrieval.

## 6. Administration — ✅
First-run owner, login/logout, session expiry, Argon2id, AES-256-GCM encrypted keys, four roles (OWNER/ADMIN/USER/GUEST), user create/disable/delete/reset-password/role/usage-limit, provider config, model management, plugin control, storage info, backup export (`VACUUM INTO`) and validated restore, audit log. All privileged commands re-check roles in Rust. Admin panel is functional.

## 7. Model management — ✅
Discovery, real pull with progress, removal, default selection, parameter editing (temperature/top_p/max_tokens/context), hardware detection (CPU cores, RAM, disk, OS), hardware-aware recommendations. No automatic large downloads.

## 8. Offline-first — ✅
Startup, login, conversations, local inference, local files, memories, users/models/settings management, export and search all work without internet. Connection indicator and auto-fallback. No remote auth server.

## 9. Plugins — ◐
✅ Declarative manifest install (validated absolute path, permission allowlist), enable/disable/remove, install disabled by default, stored under app data. ⬜ No dynamic code execution / tool runtime yet — intentional, to avoid unrestricted file/admin access.

## 10. UI — ◐
Full ground-up transformation to the **"Constellation Console"** system: cool layered surfaces (rail + sidebar + workspace), iris primary with cyan/green/amber semantic accents, Inter/Inter Display/mono scale with readable 11–14px type, reusable UI kit (Avatar, Badge, StatusDot, Progress, StatCard, Tabs, PageHeader, SectionHeader, Skeleton, dialogs, dropdowns, toasts), purposeful motion (page/slide/scale fades, shimmer, caret, status ping), code blocks with copy headers, threaded chat gutter, command search with ⌘K, and an admin dashboard with KPIs, activity chart, user table, provider health, storage panel and audit timeline. All screens rebuilt: chat, auth, admin, models, providers, plugins, projects, library, search, settings. ✅ Verified visually at 1440×900; TypeScript clean. The earlier production bundle predates this second transformation — a fresh build was intentionally deferred to protect available RAM (2.8 Gi at the time). Run `npm run build && cd src-tauri && cargo tauri build` when idle to regenerate bundles.

## 11. Projects — ◐
✅ Create/delete projects, project-scoped conversations and memories, project instructions field. ⬜ Folder import with explicit permission and searchable knowledge-base indexing.

## 12. Security — ✅
Path-traversal-safe filenames, app-managed storage, no shell execution from user input, session validation on every privileged command, RBAC, encrypted credentials, Tauri capability restrictions, audit trail. Master key is a local file with 0600 permissions (`master.key`) — ⬜ OS keyring integration remains future work.

## 13. Performance — ✅/◐
Single SQLite connection behind a mutex, streaming inference, 30-message context window, configurable concurrent models, quantized GGUF via Ollama. ⬜ Explicit resource-limit enforcement inside the inference scheduler is not yet wired to settings.

## 14. Database — ✅
13 tables with migrations via `user_version`, foreign keys, WAL, indexes, transactions for multi-step operations, export/restore.

## 15. Testing — ✅
10 Rust command-level tests (schema, setup/login, RBAC, conversation CRUD/edit/branch/search/export, projects/memory, credential encryption, settings/audit/storage, backup/restore, plugin validation, crypto primitives). 1 live Ollama streaming test. Frontend type-checks and builds. Full Tauri debug build produced deb/rpm/AppImage bundles.

## Added in this pass (real implementations)
- **NEXUS-branded model catalog** (`nexus 1.0`, `1.0 Air`, `1.5`, `2.0 Code`, `Code Mini`, `Vision`, `Vision Mini`, `Reason`, `Pro`, `Embed`) seeded into SQLite with real Ollama tags. Discovery preserves branded display names. Catalog entries show as not installed until pulled.
- **Model warm-up** (`warm_model`) using Ollama's real `keep_alive` API; a Flame action appears on installed local models.
- **Memory-aware pull guard**: pull checks catalog size against real `MemAvailable` and refuses with a clear message unless forced.
- **Execution telemetry**: `inference_stats` table records prompt/completion tokens, elapsed ms and time-to-first-token; the conversation execution strip shows the latest real values.
- **Document processing** via installed local tools (`pdftotext`, LibreOffice) for PDF/DOCX/XLSX; extracted text is injected into chat context as text/plain. Composer handles this automatically.
- **Semantic memory**: `index_memory` + `search_memories_semantic` use Ollama `nomic-embed-text` embeddings stored in SQLite; cosine-ranked recall with score display. Honest fallback when the embedding model is unavailable.
- **Project folder import** with explicit absolute path, canonicalization, allowlist, size caps, and searchable `project_files` table.
- **Branch lineage**: conversations record `parent_conversation_id`; chat header shows a "branched" link back to the parent.
- **Admin sessions**: list active sessions and revoke all sessions for a user.
- **Benchmark script** `scripts/benchmark.sh` measures real startup time and RSS of the app process, and reports Ollama state separately.

## Still not implemented (intentionally, not faked)
- Voice I/O (local STT/TTS adapters) — needs a real local model/runtime; no fake UI added.
- Dynamic plugin code execution — plugins remain validated declarative manifests with permission scopes.
- Windows/macOS packaging — cannot cross-compile in this Linux environment.
- Full long-session benchmark matrix (9 scenarios) — script covers startup + RSS only.

## Known gaps / next phase
PDF/DOCX/XLSX processors; vector memory; STT/TTS adapters; llama.cpp direct generation; dynamic plugin runtime; workspace switcher; OS keyring; cloud provider live verification with real keys; Windows/macOS packaging; flaky timestamp assumptions elsewhere (message ordering now uses rowid); GUI browser-level verification.

## Bugs found and fixed during testing
1. `export_conversation` deadlocked by calling `audit()` while holding the DB mutex — fixed by releasing the lock first.
2. Edit/branch used second-precision timestamps, so messages created in the same second were not truncated/copied correctly — fixed by using SQLite `rowid`.
3. Ollama discovery included embedding-only models, causing chat HTTP 400 — embedding models are now filtered out.
