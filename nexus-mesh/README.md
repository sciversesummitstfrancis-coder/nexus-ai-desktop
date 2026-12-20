# NEXUS Mesh

A **standalone** offline LAN messenger. No account, no phone number, no cloud server, no internet required.
It is a separate Tauri app from NEXUS AI, but speaks the same mesh protocol, so the two can pair and message each other.

## What it is

- One local identity stored in a single SQLite file.
- A LAN listener on port **17891** that accepts only requests carrying the pairing secret.
- AES-256-GCM messages (`base64(nonce || ciphertext || tag)`) — identical wire format to NEXUS AI Mesh.
- QR / link pairing. The pairing secret is both the bearer token and the cipher key.
- Delivery states: `delivered` (peer accepted) or `queued` (peer unreachable).
- Desktop and Android builds from this one codebase.

Tier 1 only: same-LAN, explicitly paired devices. Bluetooth/Wi-Fi Direct and multi-hop relay are not implemented.

Both this app and NEXUS AI's in-app Mesh tab listen on port 17891. Run one of them at a time on the
same machine. On Android, the listener stays alive only while the app is in the foreground; there is
no background service yet.

## Run

Desktop (development):

```bash
npm run tauri dev
```

Desktop (binary):

```bash
npm run build
cd src-tauri && cargo build --features custom-protocol
../src-tauri/target/debug/nexus-mesh
```

`--features custom-protocol` is required when launching the binary directly. Without it the
webview loads `devUrl` (`http://localhost:1421`) instead of the bundled frontend and the window
appears black. `npm run tauri dev` / `npm run tauri build` enable it automatically.

Android debug APK:

```bash
npm run tauri android init          # once
npm run tauri android build --debug --apk --target aarch64
```

The APK lands under `src-tauri/gen/android/app/build/outputs/apk/`.

## Use

1. **Start mesh** on device A. A QR code and a `http://<lan-ip>:17891/m?t=<secret>` link appear.
2. On device B, paste that link into **Pair a peer** (or use NEXUS AI → Mesh → Pair).
3. Select the contact and send. Messages are kept locally in `mesh.db`.

Nothing leaves the LAN. Outgoing messages are encrypted before they touch the socket.

## Why a separate app

Mesh used to live inside NEXUS AI. Splitting it means messaging can run without loading the
AI runtime, models, or study tools, and it can ship as a small phone app. NEXUS AI keeps its
own Mesh tab for compatibility; both use the same port, pairing URL format and cipher.

## Data

`app_data_dir/mesh.db` — `meta` (identity), `peers`, `messages`. No telemetry, no analytics,
no remote endpoints. Back it up by copying that one file.
