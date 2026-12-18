# DEVELOPMENT.md — NEXUS AI

## Project placement
The new Tauri desktop application lives in `nexus-ai-desktop/`. The pre-existing Python autonomous agent in `../nexus-ai/` was intentionally preserved and untouched.

## Environment used
- Rust 1.99.1, tauri-cli 2.12.6, Node 22.14.0, npm 10.9.2.
- Linux with WebKit2GTK 4.1 / GTK 3 available (required by Tauri).
- Ollama running locally at `http://127.0.0.1:11434` with `qwen-coder-local:latest` (7B Q4_K_M, CPU).

## Development phases — status

### PHASE 1 — Foundation ✅
Tauri 2 shell, Vite + React + TS + Tailwind 4, Rust lib/main, bundled SQLite with 13-table versioned schema, app-data directory, master key, modular command layers.

### PHASE 2 — Authentication ✅
First-run owner setup, local login/logout, Argon2id PHC hashes, 30-day session tokens, four roles, RBAC enforced in every privileged command, user management, audit log.

### PHASE 3 — AI engine ✅
Ollama + OpenAI-compatible + Anthropic streaming providers, model discovery/pull/removal/parameters, model selector, connectivity detection, automatic local fallback, stop generation, encrypted per-provider keys.

### PHASE 4 — Multimodal ◐
Image upload/drag-drop/paste → data URLs for VLMs; text document extraction; binary formats honestly reported as needing processors; no fake capabilities.

### PHASE 5 — Conversations ✅/◐
Streaming chat, markdown, code highlighting, edit/regenerate, branching, search, rename, pin/archive/delete, export, projects, user-approved memory.

### PHASE 6 — Administration ✅
Functional admin panel: users, roles, limits, providers, credentials, models, plugins, storage, backups, audit logs.

### PHASE 7 — Polish ◐
Liquid-glass styling, light/dark/system themes, responsive layout, reduced-motion support, error toasts, offline indicators. Visual browser verification was blocked by the environment's Wayland screenshot policy; app process launch verified.

### PHASE 8 — Release ◐
Linux `.deb`, `.rpm`, `.AppImage` produced by `cargo tauri build --debug`. Windows/macOS packaging not attempted (cross-compilation not available here). First-run wizard implemented; installer/docs partial.

## Exact commands

```bash
cd nexus-ai-desktop

# Install
npm install

# Frontend checks
npm run build                                  # tsc --noEmit + vite build

# Backend checks
cd src-tauri
cargo check
cargo test -- --test-threads=1                 # 10 tests
cargo test -- --ignored --test-threads=1       # live Ollama streaming test

# Development run (two terminals)
npm run dev                                    # Vite on :1420
npm run tauri dev                              # or from root: cargo tauri dev

# Production build (from project root)
cd src-tauri && cargo tauri build              # release bundles in target/release/bundle/
```

## Verification evidence (this session)
- `cargo check`: clean.
- `cargo test -- --test-threads=1`: **10 passed / 0 failed**.
- Live ignored test with real Ollama: `LIVE MODEL: qwen-coder-local:latest`, `LIVE OUTPUT: PONG`, assistant message persisted — **passed**.
- `npm run build`: TypeScript clean; Vite produced `dist/` (812 KB JS, 47 KB CSS).
- `cargo tauri build --debug`: deb/rpm/AppImage bundles produced.
- App binary launched and remained alive; GUI screenshot capture blocked by GNOME screenshot policy (documented limitation, not an app failure).

## Design decisions / rationale
1. **Bundled SQLite** avoids a system SQLite dependency; WAL + one mutex-serialised connection keeps writes safe and deterministic.
2. **Argon2id** for passwords; **AES-256-GCM** with a 0600 local master key for API credentials. No key is ever returned to the UI.
3. **rustls reqwest** avoids OpenSSL; streaming via NDJSON (Ollama) and SSE (OpenAI/Anthropic) with Tauri `Channel` events.
4. **No remote auth** — offline-first by construction.
5. **No fake capabilities** — PDF/DOCX/XLSX and audio/video are honestly marked as requiring future processors.
6. **Message ordering by `rowid`**, not timestamps, because second-precision timestamps collide during rapid streaming.
7. **Plugins are declarative manifests** — no dynamic code execution until a permission-sandboxed runtime exists.

## Remaining work (next milestone)
PDF/DOCX/XLSX processors; local vector memory; STT/TTS adapters; llama.cpp generation wiring; dynamic plugin tools; workspace switcher; OS keyring; cloud provider live tests with real keys; Windows/macOS packaging; browser-level GUI verification; resource-limit enforcement in scheduler.
