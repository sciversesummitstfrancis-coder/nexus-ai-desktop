import { useCallback, useEffect, useRef, useState } from "react";
import {
  Copy, MessageSquare, Plus, QrCode, Radio, Send, ShieldCheck,
  Trash2, Volume2, VolumeX, WifiOff,
} from "lucide-react";
import { api, type Identity, type MeshMessage, type Peer, type Status } from "./ipc";
import { feedback, isMuted, setMuted } from "./feedback";

type Toast = { id: number; text: string; tone: "info" | "error" | "success" };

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
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLInputElement>(null);
  const qrButton = useRef<HTMLButtonElement>(null);
  const timers = useRef(new Map<number, number>());
  const scheduled = useRef(false);
  const progress = useRef<HTMLDivElement>(null);
  const progressHost = useRef<HTMLElement>(null);

  // Live-region notices behave like the reference: visible text, restored after 2s,
  // paused while hovered so it can actually be read.
  const notify = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, text, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
      timers.current.delete(id);
    }, 2000);
    timers.current.set(id, timer);
  }, []);

  const pauseToasts = () => {
    for (const timer of timers.current.values()) window.clearTimeout(timer);
    timers.current.clear();
  };
  const resumeToasts = () => {
    for (const id of timers.current.keys()) {
      timers.current.set(id, window.setTimeout(() => {
        setToasts((list) => list.filter((t) => t.id !== id));
        timers.current.delete(id);
      }, 2000));
    }
  };
  const dismissToast = (id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  };

  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      api.status().catch(() => null),
      api.peers().catch(() => [] as Peer[]),
    ]);
    if (s) setStatus(s);
    setPeers(p);
    setSelected((cur) => (cur && p.some((x) => x.id === cur) ? cur : (p[0]?.id ?? null)));
  }, []);

  // rAF-throttled, like the reference's layout updates: many triggers, one pass.
  const scheduleLoad = useCallback(() => {
    if (scheduled.current) return;
    scheduled.current = true;
    window.requestAnimationFrame(() => {
      scheduled.current = false;
      void load();
    });
  }, [load]);

  useEffect(() => {
    void api.identity().then(setIdentity).catch((e) => notify(String(e), "error"));
    void load();
  }, [load, notify]);

  useEffect(() => {
    if (!selected) { setMessages([]); return; }
    void api.messages(selected).then(setMessages).catch(() => undefined);
  }, [selected]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void api.poll()
        .then((n) => {
          if (n > 0) {
            feedback("receive");
            if (selected) void api.messages(selected).then(setMessages).catch(() => undefined);
          }
        })
        .catch(() => undefined);
      scheduleLoad();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [scheduleLoad, selected]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottom.current?.scrollIntoView({ block: "end", behavior: reduced ? "auto" : "smooth" });
  }, [messages.length]);

  // Auto-advancing progress from the reference, adapted to the 2s poll interval.
  useEffect(() => {
    const host = progressHost.current;
    const bar = progress.current;
    if (!host || !bar) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animation: Animation | null = null;
    const stop = () => { animation?.cancel(); animation = null; };
    const play = () => {
      stop();
      if (still.matches) return;
      animation = bar.animate(
        [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
        { duration: 2000, easing: "linear" },
      );
      animation.onfinish = play;
    };
    const pause = () => animation?.pause();
    const resume = () => animation?.play();
    const change = () => (still.matches ? stop() : play());
    host.addEventListener("pointerenter", pause);
    host.addEventListener("pointerleave", resume);
    host.addEventListener("focusin", stop);
    still.addEventListener("change", change);
    play();
    return () => {
      stop();
      host.removeEventListener("pointerenter", pause);
      host.removeEventListener("pointerleave", resume);
      host.removeEventListener("focusin", stop);
      still.removeEventListener("change", change);
    };
  }, [status?.running]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && showQr) { setShowQr(false); qrButton.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showQr]);

  async function run(action: () => Promise<unknown>, ok?: { text?: string; tone?: Toast["tone"]; cue?: "pair" | "send" | "error" }) {
    setBusy(true);
    try {
      await action();
      if (ok) {
        if (ok.text) notify(ok.text, ok.tone ?? "success");
        if (ok.cue) feedback(ok.cue);
      }
      scheduleLoad();
    } catch (e) {
      notify(String(e).replace(/^Error:\s*/, ""), "error");
      feedback("error");
    } finally { setBusy(false); }
  }

  async function start() {
    await run(async () => {
      await api.start();
      setQr(await api.qr());
      setShowQr(true);
      window.requestAnimationFrame(() => qrButton.current?.focus({ preventScroll: true }));
    });
  }

  async function pair(e: React.FormEvent) {
    e.preventDefault();
    if (!pairUrl.trim()) return;
    const url = pairUrl.trim();
    await run(async () => { await api.pair(url); setPairUrl(""); }, { text: "Paired with peer", cue: "pair" });
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !draft.trim()) return;
    const text = draft;
    const peer = selected;
    setDraft("");
    await run(
      async () => {
        await api.send(peer, text);
        setMessages(await api.messages(peer));
      },
      { cue: "send" },
    );
  }

  const active = peers.find((p) => p.id === selected) ?? null;

  return (
    <div className="app">
      <header className="topbar" ref={progressHost as React.RefObject<HTMLElement>}>
        <div className="brand"><span className="diamond" /> NEXUS <b>MESH</b></div>
        <div className="t-micro">PRIVATE LAN CHANNEL</div>
        <div className="spacer" />
        <span className={status?.running ? "pill live" : "pill"}>
          {status?.running ? <Radio size={11} /> : <WifiOff size={11} />}
          {status?.running ? "LISTENING" : "STOPPED"}
        </span>
        <button
          className="icon"
          aria-label={muted ? "Unmute feedback" : "Mute feedback"}
          title={muted ? "Unmute feedback" : "Mute feedback"}
          onClick={() => { const next = !muted; setMuted(next); setMutedState(next); }}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
        <div className="poll-track" aria-hidden><div className="poll-bar" ref={progress} /></div>
      </header>

      <div className="toast-stack" onPointerEnter={pauseToasts} onPointerLeave={resumeToasts}>
        {toasts.map((t) => (
          <button
            key={t.id}
            className={`toast ${t.tone}`}
            role={t.tone === "error" ? "alert" : "status"}
            onClick={() => dismissToast(t.id)}
          >
            {t.text}
          </button>
        ))}
      </div>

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
                <button ref={qrButton} className="btn" onClick={() => setShowQr((v) => !v)}><QrCode size={13} /> QR code</button>
                <button className="btn" onClick={() => { void navigator.clipboard?.writeText(status.url); notify("Pairing link copied"); }}>
                  <Copy size={13} /> Copy link
                </button>
              </div>
            </section>

            {showQr && (
              <section className="qrbox">
                <div className="qr scan" dangerouslySetInnerHTML={{ __html: qr }} />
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
                  onClick={() => {
                    setSelected(p.id);
                    window.requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }));
                  }}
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
                    onClick={() => void run(
                      async () => { await api.removePeer(active.id); },
                      { text: "Contact removed" },
                    )}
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
                    ref={composer}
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
        <span className="terminal-cursor" aria-hidden />
      </footer>
    </div>
  );
}
