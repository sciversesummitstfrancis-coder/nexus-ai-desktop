import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, MessageSquare, Plus, QrCode, Radio, Send, ShieldCheck, Trash2, WifiOff } from "lucide-react";
import { api, type Identity, type MeshMessage, type Peer, type Status } from "./ipc";

export default function App() {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<MeshMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pairUrl, setPairUrl] = useState("");
  const [qr, setQr] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const [s, p] = await Promise.all([
      api.status().catch(() => null),
      api.peers().catch(() => [] as Peer[]),
    ]);
    if (s) setStatus(s);
    setPeers(p);
    setSelected((cur) => (cur && p.some((x) => x.id === cur) ? cur : (p[0]?.id ?? null)));
  }, []);

  useEffect(() => {
    void api.identity().then(setIdentity).catch((e) => setError(String(e)));
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selected) { setMessages([]); return; }
    void api.messages(selected).then(setMessages).catch(() => undefined);
  }, [selected]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void api.poll()
        .then((n) => { if (n > 0 && selected) void api.messages(selected).then(setMessages).catch(() => undefined); })
        .catch(() => undefined);
      void refresh();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh, selected]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  async function run(action: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setError("");
    try { await action(); if (ok) setError(ok); await refresh(); }
    catch (e) { setError(String(e).replace(/^Error:\s*/, "")); }
    finally { setBusy(false); }
  }

  async function start() {
    await run(async () => {
      await api.start();
      setQr(await api.qr());
      setShowQr(true);
    });
  }

  async function pair(e: React.FormEvent) {
    e.preventDefault();
    if (!pairUrl.trim()) return;
    const url = pairUrl.trim();
    await run(async () => { await api.pair(url); setPairUrl(""); }, "Paired with peer");
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !draft.trim()) return;
    const text = draft;
    setDraft("");
    await run(async () => {
      await api.send(selected, text);
      setMessages(await api.messages(selected));
    });
  }

  const active = peers.find((p) => p.id === selected) ?? null;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="diamond" /> NEXUS <b>MESH</b></div>
        <div className="t-micro">PRIVATE LAN CHANNEL</div>
        <div className="spacer" />
        <span className={status?.running ? "pill live" : "pill"} >
          {status?.running ? <Radio size={11} /> : <WifiOff size={11} />}
          {status?.running ? "LISTENING" : "STOPPED"}
        </span>
      </header>

      {error && <div className="notice" role="status">{error}</div>}

      {!status?.running ? (
        <main className="onboard">
          <div className="onboard-card">
            <p className="t-micro">01 / LOCAL CHANNEL</p>
            <h1>Talk device to device.<br /><span>No server. No account.</span></h1>
            <p className="lead">
              NEXUS Mesh opens a private listener on your LAN. Pair another device by scanning its QR code,
              then exchange AES-256-GCM encrypted messages with zero internet dependency.
            </p>
            <ul className="facts">
              <li><ShieldCheck size={14} /> End-to-end encrypted with the pairing secret</li>
              <li><WifiOff size={14} /> Works with the internet unplugged</li>
              <li><MessageSquare size={14} /> Messages queue when a peer is unreachable</li>
            </ul>
            <button className="btn primary lg" onClick={() => void start()} disabled={busy}>
              <Radio size={15} /> {busy ? "Starting…" : "Start mesh"}
            </button>
          </div>
        </main>
      ) : (
        <div className="shell">
          <aside className="side">
            <section className="identity">
              <p className="t-micro">THIS DEVICE</p>
              <p className="device">{status.name}</p>
              <p className="mono faint">{status.device_id}</p>
              <div className="row gap">
                <button className="btn" onClick={() => setShowQr((v) => !v)}><QrCode size={13} /> QR code</button>
                <button className="btn" onClick={() => { void navigator.clipboard?.writeText(status.url); }}>
                  <Copy size={13} /> Copy link
                </button>
              </div>
            </section>

            {showQr && (
              <section className="qrbox">
                <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} />
                <p className="t-micro center">SCAN TO PAIR · {status.queued} QUEUED</p>
              </section>
            )}

            <section className="pair">
              <p className="t-micro">PAIR A PEER</p>
              <form onSubmit={pair} className="row gap">
                <input
                  value={pairUrl}
                  onChange={(e) => setPairUrl(e.target.value)}
                  placeholder="http://192.168.x.x:17891/m?t=..."
                  className="field mono"
                  aria-label="Pairing address"
                />
                <button className="btn" type="submit" disabled={busy || !pairUrl.trim()}><Plus size={13} /></button>
              </form>
            </section>

            <section className="peers">
              <p className="t-micro">CONTACTS · {peers.length}</p>
              {peers.length === 0 && <p className="faint small">No peers yet. Scan a QR or paste a pairing link.</p>}
              {peers.map((p) => (
                <button
                  key={p.id}
                  className={p.id === selected ? "peer active" : "peer"}
                  onClick={() => setSelected(p.id)}
                >
                  <span className="avatar">{p.name.slice(-2).toUpperCase()}</span>
                  <span className="peer-meta">
                    <b>{p.name}</b>
                    <small className="mono">{p.device_id}</small>
                  </span>
                  <span className="dot" />
                </button>
              ))}
            </section>

            <button className="btn danger" onClick={() => void run(() => api.stop())} disabled={busy}>
              <WifiOff size={13} /> Stop mesh
            </button>
          </aside>

          <main className="chat">
            {!active ? (
              <div className="empty">
                <MessageSquare size={26} />
                <p>Select a contact to start a conversation.</p>
                <p className="faint small">Everything stays on this LAN. Nothing is uploaded.</p>
              </div>
            ) : (
              <>
                <div className="chat-head">
                  <div><b>{active.name}</b><p className="t-micro mono">{active.address}</p></div>
                  <button
                    className="icon"
                    aria-label="Remove contact"
                    title="Remove contact"
                    onClick={() => void run(async () => { await api.removePeer(active.id); }, "Contact removed")}
                  ><Trash2 size={14} /></button>
                </div>
                <div className="thread">
                  {messages.length === 0 && <p className="faint small center">No messages yet.</p>}
                  {messages.map((m) => (
                    <div key={m.id} className={m.direction === "out" ? "bubble out" : "bubble in"}>
                      <span>{m.content}</span>
                      <small className="mono">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {m.direction === "out" && m.state === "queued" ? " · queued" : ""}
                      </small>
                    </div>
                  ))}
                  <div ref={bottom} />
                </div>
                <form className="composer" onSubmit={send}>
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Write a message…"
                    className="field"
                    aria-label="Message"
                  />
                  <button className="btn primary" type="submit" disabled={busy || !draft.trim()}><Send size={14} /></button>
                </form>
              </>
            )}
          </main>
        </div>
      )}

      <footer className="footer mono">
        {identity ? `${identity.device_id} · local-only · AES-256-GCM` : "NEXUS MESH"}
      </footer>
    </div>
  );
}
