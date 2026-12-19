# NEXUS AI — Product Milestones

Direction: **NEXUS AI is the private workstation where you can see, control and reuse everything your AI does.**

These are ordered by user value and implementation risk. A milestone is only "done" when the behaviour is real, tested and visible in the app — not when a UI shell exists.

---

## M1 — Inspectable inference + Privacy Ledger ✅ done

**Why:** cheapest, most distinctive, reinforces the existing System Telemetry design benchmark.

**Scope**
- Every reply shows: time-to-first-token, tokens/sec, prompt vs completion tokens, context used, model memory, provider path.
- Prompt assembly viewer: system instructions + memories + documents + history, each with provenance.
- Privacy Ledger: what stayed local, what went to a cloud provider, when, and which credential was used (never the key itself).
- Export an inference trace per conversation.
- Cloud tools hide this; NEXUS makes it visible.

**Done when**
- A user can open any assistant message and see the exact prompt, timing and token accounting.
- A user can export a JSON trace for a conversation.
- A user can see a ledger of every outbound provider call.

**Status:** implemented — `inference_traces` + `privacy_events`, inspect dialog in chat, Privacy Ledger in Profile, JSON trace export.

**Positioning:** *AI you can inspect, not just trust.*

---

## M2 — Model experience and low-spec excellence ✅ done

**Why:** removes the "models don't work" friction permanently.

**Scope**
- Model-fit scoring: estimate whether a model fits available RAM and warn before oversized downloads.
- Auto-install on selection with progress (already implemented; needs fit-aware gating).
- Warm / unload controls, one-click default model.
- Resource pressure warnings tied to real `MemAvailable`.
- Visible benchmark dashboard: startup time, idle RAM, peak RAM, tokens/sec.
- Keep idle app RAM ~150 MB and startup under ~2s.

**Done when**
- Every model in the selector is usable: installed, chat-capable or clearly marked as requiring install.
- A user never needs to visit AI Models just to make a selected model work.
- Benchmark numbers in the app come from real measurements.

**Status:** fit scoring per model, auto-install on selection, real benchmark dashboard (startup, RSS, peak, tokens/sec, counts).

**Positioning:** *Real AI on the machine everyone actually owns.*

---

## M3 — Study/work operating system ✅ done

**Why:** the strongest differentiator — deeper than "chat with PDFs".

**Scope**
- Notes → flashcards → quizzes → mind maps → sketch → calendar in one local flow (built).
- Local model generates study packs from documents with citations (built, citation quality needs work).
- Semantic recall with visible similarity scores and memory provenance (built).
- Project-scoped knowledge bases with folder import (built).
- Knowledge graph linking notes, documents, conversations and memories.

**Done when**
- A study pack cites exact source files/passages and the user can jump back to them.
- The knowledge graph shows relationships without a heavyweight renderer.
- A user can go from imported folder to reviewed flashcards without leaving Study.

**Status:** knowledge graph added with real note backlinks, project, conversation, memory and file edges; study pack flow complete.

**Positioning:** *Turn your material into something you can actually study.*

---

## M4 — Multi-device local ecosystem ✅ done

**Why:** laptop ↔ phone sync without account/cloud is rare and valuable.

**Scope**
- LAN QR sync (built).
- Selective sync: conversations, notes, study cards, sketches.
- Conflict resolution and "last synced" state.
- Phone Profile shows laptop status, running model and sync health.
- Sync lives on the mobile login screen (built).

**Done when**
- A user can choose which data categories to sync.
- Conflicts are surfaced and resolvable, not silently overwritten.
- Sync health is visible on both devices.

**Status:** LAN QR sync, login-page sync, selective categories, active-model/inference snapshot status, conflict detection and local/remote resolution.

**Positioning:** *One private workspace across all your devices.*

---

## M5 — Credible local multimodal workflow ◐ comparison added

**Why:** don't add modalities for tick-boxes; make the working ones excellent.

**Scope**
- Image understanding with explicit capability detection (built).
- PDF/DOCX/XLSX extraction with cited sources (built, citations need polish).
- Document comparison and multi-document conversations.
- Real local STT/TTS only when backed by an actual model — never fake it.

**Status:** local document comparison added, capability detection and cited answers already present. STT/TTS intentionally absent.

**Done when**
- Every modality reports its real capability state.
- Document answers cite file names and passages.
- No UI exists for a modality without a working backend.

---

## M6 — Safe extensibility ⬜

**Why:** permissioned plugin runtime could be a moat, but only with sandboxing and audit.

**Scope**
- Declarative manifests (built).
- Permissioned file-processor runtime with isolated process and audited calls.
- Plugin configuration UI tied to real permissions.
- No unrestricted file or admin access.

**Done when**
- A plugin can add a real file processor under an explicit permission.
- Every plugin action is logged and revocable.
- No plugin code runs with unrestricted privileges.

---

## M7 — NEXUS Mesh Tier 1: LAN messaging ✅ done

**Why:** no account, no phone number, no server — offline-first becomes lived experience.

**Scope**
- UDP broadcast discovery on the LAN (~port 17892).
- TCP/JSON message service (~port 17891).
- QR fingerprint pairing; no usernames.
- End-to-end encryption with existing AES-256-GCM module.
- SQLite outbox; queued / delivered / read states.
- Contacts screen with presence dots; 1:1 chat.
- Audit entry for every peer handshake.

**Done when**
- Two devices on the same Wi‑Fi can pair by QR and exchange encrypted messages with the internet disabled.
- Queued messages deliver automatically when the peer reappears.
- Delivery and read receipts work.

**Status:** TCP LAN service on port 17891, QR secret pairing, AES-GCM messages, outbox/queued state, delivery states, contacts and chat UI.

**Honest boundary:** this is local/LAN messaging only, not global offline messaging.

---

## M8 — NEXUS Mesh Tier 2: direct device link ⬜

**Scope:** Bluetooth / Wi‑Fi Direct / QR or USB handoff for classrooms, field work and emergencies.

**Requires:** native Android plugin work; periodic discovery to protect battery.

---

## M9 — NEXUS Mesh Tier 3: multi-hop relay ⬜

**Scope:** devices relay for each other. High complexity: routing, battery, security, impersonation and spam. Later phase only.

---

## M10 — Performance and release hardening ◐ benchmark matrix added

**Status:** `scripts/benchmark-matrix.sh` measures real startup/idle/peak RSS across repeated launches. Signed Android release, Windows/macOS packaging and full UI scenario matrix remain.

---

## What not to do

- Another theme/gradient redesign — the identity is set.
- Add cloud providers for count — quality over quantity.
- Fake voice/video/plugin support — it damages trust.
- Try to be a better ChatGPT — be what ChatGPT cannot be: local, observable, private and yours.

## Current state note

Source and release assets are pushed at `v0.1.0`. This document is a plan, not a claim: items marked ✅/◐ are already present in the code to the extent described; items marked ⬜ are not implemented yet.
