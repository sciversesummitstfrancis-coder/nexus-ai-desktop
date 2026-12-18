<p align="left">
  <img src="branding/nexus-ai-logo.svg" alt="NEXUS AI" width="360" />
</p>

# NEXUS AI — Desktop

◈ **NEXUS AI** — a private, offline-first AI workstation for thinking, studying and building. Local models, your own files, no account required, nothing in the cloud.

Built with **Tauri 2 + Rust + React + TypeScript + Tailwind + Zustand + SQLite**.

NEXUS AI has its own independent product description, documentation and visual identity. It does not reuse the description, copy, branding or screenshots of any other project. See `THIRD_PARTY_NOTICES.md`.

> This is a real, buildable application with a Rust backend and real SQLite persistence. It is a working foundation — see `FEATURE_STATUS.md` for exactly what is implemented and what remains. The separate Python project in `../nexus-ai` was left untouched.

## Quick start

```bash
cd nexus-ai-desktop
npm install
npm run tauri dev          # development (needs Vite + Rust)
```

Production Linux bundles (`.deb`, `.rpm`, `.AppImage`):

```bash
npm run build
cd src-tauri && cargo tauri build
# output: src-tauri/target/release/bundle/
```

Run backend tests:

```bash
cd src-tauri
cargo test -- --test-threads=1          # 10 command-level tests
cargo test -- --ignored --test-threads=1 # live Ollama inference test (needs ollama serve + a chat model)
```

Frontend:

```bash
npm run build     # tsc --noEmit && vite build
```

## First run

1. Launch the app. No network is required.
2. Create the **owner** account (first user becomes owner/admin). Passwords are Argon2id-hashed locally.
3. Open **AI Models → Discover**. With `ollama serve` running, installed chat models appear automatically.
4. Optionally pull a small model, e.g. `qwen2.5:3b`.
5. Start chatting. Streaming, markdown and code highlighting work fully offline.

## Architecture

- `src-tauri/src/commands/` — Tauri commands: auth/RBAC, conversations, AI streaming, models, network, plugins, settings, admin.
- `src-tauri/src/db/` — versioned SQLite schema + serialisable models.
- `src-tauri/src/security/` — Argon2id hashing, AES-256-GCM credential encryption, role policy.
- `src-tauri/src/ai/` — reserved for provider adapters; current provider implementations live in `commands/ai.rs`.
- `src/` — React UI: Zustand store, typed IPC bridge, shadcn-style primitives, chat, views.

Local data lives in the OS app-data directory (`nexus.db`, `uploads/`, `plugins/`, `master.key`). No data leaves the machine unless the user explicitly selects a cloud provider and supplies a key.
