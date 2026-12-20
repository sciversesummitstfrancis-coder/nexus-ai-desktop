# NEXUS Mesh

A standalone, offline LAN messenger with a familiar WhatsApp-style chat UI. No cloud server, no phone number.

## Accounts first

On first launch you create a local account:

- **Real name** — stored on this device
- **Username** — your identity on the network; this is what everyone sees in chat
- **Password** — Argon2id hash, stored locally, never sent anywhere

Display name is the username, exactly as requested. There is no remote authentication server.

## No pairing required

Start the channel once. Every account on the same LAN announces its username over UDP discovery
and appears automatically in the contact list. Tap a contact and chat. Explicit QR/link pairing is
still available under **Pair manually with a QR link** for a stronger per-pair secret.

Discovery chats use a shared LAN channel key. Manually paired chats use their own AES-256-GCM secret.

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

## UI

WhatsApp-like layout: contact list with search, thread with incoming/outgoing bubbles, ticks,
timestamps, day marker, emoji button and green send action. Dark WhatsApp palette
(`#0b141a`, `#1f2c34`, `#005c4b`, accent `#00a884`). Mobile switches between list and thread.

Interaction timing (2 s notices with hover pause, reduced-motion opt-out, progress pause on hover,
focus management, original sound/haptics) is documented in `MOTION.md`.

Two caveats: both NEXUS AI and Mesh listen on port 17891, so run one at a time on the same machine;
on Android the listener lives only while the app is in the foreground.

## Data

`app_data_dir/mesh.db` — accounts, sessions, peers and messages. No telemetry, no analytics, no remote endpoints.
