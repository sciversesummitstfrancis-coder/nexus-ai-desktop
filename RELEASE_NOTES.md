# NEXUS AI 0.1.0

Offline-first, multimodal desktop AI workstation built with Tauri 2, Rust, React, TypeScript, SQLite and Zustand.

## Highlights
- Local-first chat with Ollama / llama.cpp / OpenAI-compatible / Anthropic providers.
- Automatic offline fallback to installed local models; no remote auth server.
- NEXUS-branded model catalog with free/open local models, warm-up and memory-aware pull guard.
- Multimodal input: images, documents, PDF/DOCX/XLSX extraction via local tools.
- Conversation search, branching, edit/regenerate, streaming markdown and code rendering.
- Study workspace: notes, block editor, backlinks, flashcards, quizzes, mind maps, sketch pad, calendar, trash, spatial canvas and workspace export/import.
- Memory system with optional local embeddings and semantic recall.
- Administration: RBAC, users, sessions, providers, plugins, audit log, backups.
- System telemetry with real app RSS, system RAM, CPU and model memory.
- LAN device sync with QR pairing between desktop and phone.
- Android build with custom animated splash screen.

## Install
- Linux: `.deb`, `.rpm` or `.AppImage` from the release assets.
- Android: `app-universal-debug.apk` from the release assets (arm64-v8a, debug signed).

## Notes
The APK is a debug build for arm64 devices. A signed release build requires an Android keystore.
