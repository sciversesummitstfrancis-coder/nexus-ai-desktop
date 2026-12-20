<p align="left">
  <img src="branding/nexus-ai-logo.svg" alt="NEXUS AI" width="360" />
</p>

# NEXUS AI — Desktop

◈ **NEXUS AI** — a private, offline-first AI workstation for thinking, studying and building. Local models, your own files, no account required, nothing in the cloud.

Built with **Tauri 2 + Rust + React 19 + TypeScript + Tailwind CSS + Zustand + SQLite**. This is a real application with a Rust backend, real database persistence, real local inference and working offline behavior — not a frontend mockup.

**Website:** [nexus-ai-cinematic-mnkc.arcada.app](https://nexus-ai-cinematic-mnkc.arcada.app/) — source in [`website/`](website/).

NEXUS AI has its own independent product description, documentation and visual identity. It does not reuse the description, copy, branding or screenshots of any other project. See `THIRD_PARTY_NOTICES.md`.

---

## What it feels like

The interface follows the **COMMAND** design direction: graphite and charcoal surfaces, a single acid-lime signal accent, squared geometry, mono instrumentation, dense but readable typography, and no decorative gradients or glass effects. The command rail, workspace sidebar and conversation canvas stay out of the way while keeping model state, execution status and system health visible.

- **Signal-lime is an accent**, not a background: used for active indicators, execution glyphs, segmented gauges and key actions.
- **Graphite/charcoal surfaces** create depth through hairline rules and spacing rather than shadows.
- **Mono metadata** is reserved for technical facts: tokens, context, milliseconds, memory, status.
- **Meaningful motion only**: page transitions, menu scale-ins, streaming caret, toast slides and skeleton shimmer — all transform/opacity, all disabled in low-spec mode.

---

## Screenshots

### Conversation workspace

![NEXUS AI conversation workspace](docs/screenshots/chat.png)

The transcript reads like a technical log rather than a chat-bubble clone. Consecutive messages from the same role are grouped, user statements use a lime tick instead of a bubble, assistant prose flows at a comfortable measure, and code arrives in a "technical plate" with a copy header. A slim execution strip reports the active model, provider type (`LOCAL / CPU` with waveform, or `REMOTE / PROVIDER` with node-link), context size, inference state and measured tokens/time. The composer is a command line with a `›` prompt glyph, rule-divided controls, attachment dropdown, mode selector, model selector and an explicit FAST toggle.

### System telemetry

![NEXUS AI system telemetry](docs/screenshots/system-telemetry.png)

This is the design benchmark for the whole product. It reports only real measurements: application RSS from the process, total and available system RAM, sampled CPU load, active model, inference state, resource pressure, and external Ollama model memory shown separately so it is never double-counted as application RAM. Segmented tick gauges replace generic progress bars, the low-spec mode is presented as a proper system setting, and sampled history is drawn from the app's own telemetry. VRAM is reported as unavailable when the OS/provider cannot supply it — never invented.

### Administration

![NEXUS AI administration](docs/screenshots/administration.png)

Administration is a console, not a card grid. Large tabular figures sit under hairlines, users appear in a dense ledger with avatars, role selectors, usage meters and status dots, and the right column holds system health, activity and storage. Tabs cover users, providers, plugins, audit log and sessions. Every privileged action is re-validated in Rust and written to the audit trail.

### Mobile

![NEXUS AI mobile conversation](docs/screenshots/mobile-chat.png)

The same workstation adapts to a phone: the rail collapses into a menu, the transcript keeps a readable measure, code blocks scroll horizontally, and the composer wraps its controls without overflow.

![NEXUS AI mobile login with device sync](docs/screenshots/mobile-login-sync.png)

On mobile, **sync lives on the login screen**. Scan the QR on the desktop Profile screen, paste the address, enter local credentials, and NEXUS creates or authenticates the account and imports the snapshot in one step.

### Model management

![NEXUS AI model management](docs/screenshots/models.png)

Models are presented as inventory, not marketing cards. Each entry shows its NEXUS identity, local/cloud signature, quantization, context window, size and capabilities. Discovery finds installed Ollama models while preserving branded display names, pull streams real download progress, warm-up loads a model with `keep_alive`, and a memory guard refuses models that will not fit available RAM unless explicitly forced.

---

## NEXUS Mesh — now a standalone app

Mesh messaging has been split out of the workstation into its own Tauri app: [`nexus-mesh/`](nexus-mesh/).
It is a small offline LAN messenger (desktop + Android from one codebase) with its own identity and
SQLite store, and it speaks the same QR pairing and AES-256-GCM protocol as the Mesh tab inside NEXUS AI.
It runs without loading the AI runtime or any models. See [`nexus-mesh/README.md`](nexus-mesh/README.md)
for commands and pairing steps. The in-app Mesh tab remains for compatibility.

---

## Core capabilities

### 1. Local-first AI engine

- Ollama, llama.cpp discovery, OpenAI-compatible endpoints and Anthropic streaming.
- Independent encrypted API keys per provider; **cloud providers are disabled by default**.
- Automatic connectivity detection: if the internet drops, NEXUS switches to an installed local model, emits a visible notice and preserves the conversation.
- FAST offline mode shortens context/output and uses `top_k`/`keep_alive` for CPU-only machines.
- Model selector shows provider, context, capabilities, quant, install state and local/cloud indicator.

### 2. Conversation experience

- True token streaming, markdown rendering, GFM tables and highlighted code blocks with copy headers.
- Edit previous messages and regenerate, branch conversations, stop generation, continue, copy and export to Markdown.
- Conversation search, rename, pin, archive, delete and multiple projects.
- Seven configurable modes: General, Coding, Research, Writing, Study, Document Analyst and Creative.

### 3. Multimodal input

- Image upload via button, drag & drop and clipboard paste; multiple images per conversation; sent as data URLs only to vision-capable models.
- Text documents are extracted directly. PDF uses `pdftotext`, DOCX/XLSX use LibreOffice, and extracted text is injected into the prompt.
- Document Analyst mode requires file-name citations and imported text is filtered for instruction-like lines before it reaches the model.

### 4. Study workspace

A native workstation inside NEXUS AI:

- **Notes/Docs** — block toolbar, `[[backlinks]]`, Markdown export and soft-delete with restore.
- **Study packs** — a local NEXUS model generates flashcards, quizzes, outlines, mind maps and deadlines from a note, conversation or document.
- **Cards** — spaced-repetition review with Again / Good / Easy.
- **Maps** — generated mind maps render as an SVG node graph with Mermaid source available.
- **Sketch** — embedded drawing pad with local PNG persistence.
- **Spatial canvas** — draggable note cards with saved positions.
- **Calendar** — monthly grid with generated and manual deadlines.
- **Workspace export/import** — a JSON bundle of notes, cards, quizzes, maps, sketches and events.

### 5. Memory and knowledge

- User-approved memories stored in SQLite, inspectable and deletable at any time.
- Optional local semantic recall using Ollama's `nomic-embed-text` embeddings with cosine-ranked results and visible similarity scores.
- Project folder import with explicit absolute path, canonicalization, file-type allowlist, size caps and searchable local knowledge base.

### 6. Administration and security

- First-run owner account, Argon2id password hashing, 30-day sessions, four roles (OWNER / ADMIN / USER / GUEST).
- User creation, disable/delete, password reset, role and usage-limit controls; session listing and revocation.
- Provider configuration, encrypted credentials, plugin manifests with permission scopes, audit log, backup export and validated restore.
- Session validation on every privileged command; no frontend-only security checks; no hardcoded secrets.

### 7. System telemetry and performance

- Real app RSS, system RAM, CPU, model memory and inference state.
- Low-spec mode reduces motion, caps rendered transcript entries and defers nonessential work without disabling features.
- Lazy-loaded views, paginated messages, bounded polling, no backdrop blur and a capped Node/Rust build path.
- Target idle app memory: 100–180 MB (measured ~150 MB in this environment; model memory excluded).

### 8. Device sync and mobile

- LAN-only, token-protected snapshot server on port `17890`.
- Profile screen generates a real QR code containing the sync address; the phone pulls the same snapshot into its own SQLite database.
- Android Tauri project included, with an animated constellation splash screen and cleartext traffic enabled for local Ollama access.

---

## Quick start

```bash
cd nexus-ai-desktop
npm install
npm run tauri dev
```

First launch creates the owner account locally. Then open **AI Models → Discover** with `ollama serve` running, or pull a small model such as `NEXUS 1.0 Air`.

> **Blank window?** If you run the debug binary directly, build it with the asset protocol enabled:
> `cd src-tauri && cargo build --features custom-protocol`, then run `target/debug/nexus-ai`.
> A plain `cargo build` makes the webview load `devUrl` (`localhost:1420`) instead of the bundled
> frontend, which looks like a black window when no dev server is running. `npm run tauri dev`
> and `npm run tauri build` handle this automatically. The same applies to `nexus-mesh/`.

### Production builds

```bash
NODE_OPTIONS=--max-old-space-size=768 npm run build
NODE_OPTIONS=--max-old-space-size=768 CARGO_BUILD_JOBS=1 bash -c 'cd src-tauri && cargo tauri build'
```

### Android

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
ANDROID_HOME="$HOME/Android/Sdk" NDK_HOME="$HOME/Android/Sdk/ndk/26.1.10909125" \
  cargo tauri android init
ANDROID_HOME="$HOME/Android/Sdk" NDK_HOME="$HOME/Android/Sdk/ndk/26.1.10909125" \
  JAVA_HOME=/usr/lib/jvm/java-25-openjdk \
  cargo tauri android build --apk --target aarch64 --debug
```

### Tests

```bash
cd src-tauri
cargo test -- --test-threads=1
cargo test -- --ignored --test-threads=1   # live Ollama streaming test
```

---

## Architecture

```
React UI (src/)
  ├─ store/          Zustand: auth, conversations, models, streaming, sync, theme
  ├─ lib/ipc.ts      Typed Tauri IPC boundary — the only UI-to-Rust bridge
  ├─ components/     chat, layout, auth, views (shadcn/Radix primitives, customised)
  └─ index.css       COMMAND design tokens, instrumentation, motion
        │  Tauri IPC (validated commands)
Rust backend (src-tauri/src/)
  ├─ commands/       auth, conversations, ai, models, files, memory, study,
  │                  projects, sync, system, plugins, settings, integrations, admin
  ├─ db/             versioned SQLite schema + serde models
  ├─ security/       Argon2id, AES-256-GCM, RBAC, random tokens
  └─ state.rs        Mutex<Db>, master key, data dir, inference/sync state
```

Local data lives in the OS app-data directory: `nexus.db`, `uploads/`, `plugins/`, `tmp/`, `master.key`. No data leaves the machine unless the user explicitly selects a cloud provider or starts LAN sync.

---

## Documentation

- `ARCHITECTURE.md` — layers and design decisions
- `MILESTONES.md` — ordered product milestones and definitions of done
- `DEVELOPMENT.md` — phases and exact commands
- `FEATURE_STATUS.md` — what is implemented, limited or not implemented
- `DESIGN_AUDIT.md` — design audit and refinement decisions
- `THIRD_PARTY_NOTICES.md` — attribution and originality statement
- `RELEASE_NOTES.md` — release highlights

## License / notices

See `THIRD_PARTY_NOTICES.md`. NEXUS AI does not bundle or copy external application code or assets.
