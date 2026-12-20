import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Check, CheckCheck, LogOut, MessageCircle, MoreVertical,
  Radio, Search, Send, Smile, Volume2, VolumeX,
} from "lucide-react";
import {
  api, type Account, type MeshMessage, type Peer, type Status,
} from "./ipc";
import { feedback, isMuted, setMuted } from "./feedback";

type Toast = { id: number; text: string; tone: "info" | "error" | "success" };
const TOKEN_KEY = "nexus-mesh-token";
const QUICK_REPLIES = ["Sounds good", "Thanks!", "On my way", "Can you share the link?"];

function initials(name: string): string {
  const parts = name.trim().split(/[\s_.-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function Auth({ onAuth }: { onAuth: (session: { token: string; account: Account }) => void }) {
  const [setup, setSetup] = useState<boolean | null>(null);
  const [registering, setRegistering] = useState(true);
  const [realName, setRealName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { void api.setupNeeded().then(setSetup).catch((e) => setError(String(e))); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const session = registering
        ? await api.register(username, realName, password)
        : await api.login(username, password);
      localStorage.setItem(TOKEN_KEY, session.token);
      onAuth(session);
    } catch (err) {
      setError(String(err).replace(/^Error:\s*/, ""));
    } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <div className="auth-panel">
        <div className="auth-brand"><span className="auth-mark">N</span> NEXUS <b>Mesh</b></div>
        <div className="auth-fact"><span className="auth-fact-dot" /> Accounts live on this device. There is no server to sign in to.</div>
        <h1>{setup ? "Create your account" : "Welcome back"}</h1>
        <p className="auth-sub">Your username is the name people see in chat.</p>
        <form onSubmit={submit} className="auth-form">
          {registering && (
            <label className="auth-step">
              <span className="auth-prompt">What should we call you?</span>
              <input value={realName} onChange={(e) => setRealName(e.target.value)} placeholder="Aarav Sharma" autoComplete="name" />
            </label>
          )}
          <label className="auth-step">
            <span className="auth-prompt">Pick a username.</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="aarav" autoComplete="username" />
          </label>
          <label className="auth-step">
            <span className="auth-prompt">Choose a password.</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 10 characters" autoComplete={registering ? "new-password" : "current-password"} />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="send-btn wide" type="submit" disabled={busy}>
            {busy ? "One moment…" : registering ? "Create account" : "Log in"}
          </button>
        </form>
        <button className="auth-switch" onClick={() => { setRegistering((v) => !v); setError(""); }}>
          {registering ? "Already have an account? Log in" : "New here? Create an account"}
        </button>
        <p className="auth-foot">Nothing is uploaded. Your password is hashed here.</p>
      </div>
    </div>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<MeshMessage[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [mobileChat, setMobileChat] = useState(false);
  const [qr, setQr] = useState("");
  const [showPair, setShowPair] = useState(false);
  const [pairUrl, setPairUrl] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLInputElement>(null);
  const timers = useRef(new Map<number, number>());
  const scheduled = useRef(false);
  const progress = useRef<HTMLDivElement>(null);
  const progressHost = useRef<HTMLElement>(null);

  const notify = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, text, tone }]);
    timers.current.set(id, window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
      timers.current.delete(id);
    }, 2000));
  }, []);
  const pauseToasts = () => { for (const t of timers.current.values()) window.clearTimeout(t); timers.current.clear(); };
  const resumeToasts = () => {
    for (const id of timers.current.keys()) {
      timers.current.set(id, window.setTimeout(() => {
        setToasts((list) => list.filter((t) => t.id !== id));
        timers.current.delete(id);
      }, 2000));
    }
  };
  const dismissToast = (id: number) => {
    const t = timers.current.get(id);
    if (t !== undefined) window.clearTimeout(t);
    timers.current.delete(id);
    setToasts((list) => list.filter((x) => x.id !== id));
  };

  useEffect(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) {
      void api.me(stored)
        .then(async (acc) => { setToken(stored); setAccount(acc); await api.start().catch(() => undefined); })
        .catch(() => localStorage.removeItem(TOKEN_KEY))
        .finally(() => setAuthReady(true));
    } else setAuthReady(true);
  }, []);

  const load = useCallback(async () => {
    const [s, p] = await Promise.all([
      api.status().catch(() => null),
      api.peers().catch(() => [] as Peer[]),
    ]);
    if (s) setStatus(s);
    let merged = p;
    if (s?.running) {
      const found = await api.discovered().catch(() => [] as Peer[]);
      merged = [...p];
      for (const f of found) if (!merged.some((x) => x.id === f.id)) merged.push(f);
    }
    setPeers(merged);
    setSelected((cur) => (cur && merged.some((x) => x.id === cur) ? cur : (merged[0]?.id ?? null)));
    const pairs = await Promise.all(merged.map(async (peer) => {
      const last = await api.messages(peer.id, 1).catch(() => []);
      return [peer.id, last[0]?.content ?? ""] as const;
    }));
    setPreviews(Object.fromEntries(pairs));
  }, []);

  const scheduleLoad = useCallback(() => {
    if (scheduled.current) return;
    scheduled.current = true;
    window.requestAnimationFrame(() => { scheduled.current = false; void load(); });
  }, [load]);

  useEffect(() => {
    if (!token) return;
    void load();
  }, [token, load]);

  useEffect(() => {
    if (!selected) { setMessages([]); return; }
    void api.messages(selected).then(setMessages).catch(() => undefined);
  }, [selected]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => {
      void api.poll().then((n) => {
        if (n > 0) { feedback("receive"); if (selected) void api.messages(selected).then(setMessages).catch(() => undefined); }
      }).catch(() => undefined);
      scheduleLoad();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [token, scheduleLoad, selected]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottom.current?.scrollIntoView({ block: "end", behavior: reduced ? "auto" : "smooth" });
  }, [messages.length]);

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
      animation = bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 2000, easing: "linear" });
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

  async function run(action: () => Promise<unknown>, ok?: { text?: string; tone?: Toast["tone"]; cue?: "pair" | "send" | "error" }) {
    setBusy(true);
    try {
      await action();
      if (ok) { if (ok.text) notify(ok.text, ok.tone ?? "success"); if (ok.cue) feedback(ok.cue); }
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
    }, { text: "LAN channel is live — nearby accounts will appear", cue: "pair" });
  }

  async function pair(e: React.FormEvent) {
    e.preventDefault();
    if (!pairUrl.trim()) return;
    const url = pairUrl.trim();
    await run(async () => { await api.pair(url); setPairUrl(""); setShowPair(false); }, { text: "Contact added", cue: "pair" });
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !draft.trim()) return;
    const text = draft;
    const peer = selected;
    setDraft("");
    await run(async () => {
      await api.send(peer, text);
      setMessages(await api.messages(peer));
    }, { cue: "send" });
  }

  function logout() {
    if (token) void api.logout(token).catch(() => undefined);
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setAccount(null);
    setSelected(null);
    setPeers([]);
  }

  if (!authReady) return <div className="auth loading">Preparing your device…</div>;
  if (!token || !account) return <Auth onAuth={(s) => {
    setToken(s.token);
    setAccount(s.account);
    void api.start().catch(() => undefined);
  }} />;

  const active = peers.find((p) => p.id === selected) ?? null;
  const visible = peers.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="wa-app">
      <header className="wa-top" ref={progressHost as React.RefObject<HTMLElement>}>
        <div className="wa-brand"><span className="wa-mark">N</span> NEXUS Mesh</div>
        <span className="wa-top-user">@{account.username}</span>
        <div className="spacer" />
        <span className={status?.running ? "wa-live" : "wa-offline"}>
          <span className="wa-live-dot" /> {status?.running ? "ONLINE" : "OFFLINE"}
        </span>
        <button className="wa-icon" aria-label={muted ? "Unmute" : "Mute"} onClick={() => { const v = !muted; setMuted(v); setMutedState(v); }}>
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <button className="wa-icon" aria-label="Log out" title="Log out" onClick={logout}><LogOut size={16} /></button>
        <div className="wa-progress" aria-hidden><div className="wa-progress-bar" ref={progress} /></div>
      </header>

      <div className="toast-stack" onPointerEnter={pauseToasts} onPointerLeave={resumeToasts}>
        {toasts.map((t) => (
          <button key={t.id} className={`toast ${t.tone}`} role={t.tone === "error" ? "alert" : "status"} onClick={() => dismissToast(t.id)}>{t.text}</button>
        ))}
      </div>

      {!status?.running ? (
        <main className="wa-start">
          <div className="wa-start-card">
            <div className="wa-start-icon"><MessageCircle size={28} /></div>
            <h2>Your LAN channel is off</h2>
            <p>Start it once. Accounts on the same network appear automatically — no QR pairing needed.</p>
            <button className="send-btn wide" onClick={() => void start()} disabled={busy}><Radio size={15} /> Start channel</button>
          </div>
        </main>
      ) : (
        <div className={mobileChat && active ? "wa-shell mobile-chat" : "wa-shell"}>
          <aside className="wa-list">
            <div className="wa-search-row">
              <Search size={15} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people" aria-label="Search people" />
            </div>
            {search.trim() && (
              <div className="wa-suggest">
                {visible.length === 0 ? (
                  <p className="wa-suggest-empty">No account matches “{search}”. They will appear here when they join the LAN.</p>
                ) : visible.slice(0, 6).map((p) => (
                  <button key={p.id} className="wa-suggest-item" onClick={() => { setSelected(p.id); setMobileChat(true); setSearch(""); }}>
                    <span className="wa-avatar">{initials(p.name)}</span>
                    <span className="wa-suggest-body"><b>{p.name}</b><small>@{p.name}</small></span>
                    <span className="wa-suggest-action">Chat</span>
                  </button>
                ))}
              </div>
            )}
            <div className="wa-list-head"><span className="wa-find-dot" /> LIVE DISCOVERY · {visible.length}</div>
            <div className="wa-contacts">
              {visible.length === 0 && <p className="wa-empty-list">No one here yet. Another account on this LAN will show up within a few seconds.</p>}
              {visible.map((p) => (
                <button key={p.id} className={p.id === selected ? "wa-contact active" : "wa-contact"} onClick={() => { setSelected(p.id); setMobileChat(true); }}>
                  <span className="wa-avatar">{initials(p.name)}</span>
                  <span className="wa-contact-body">
                    <b>{p.name}</b>
                    <small className="wa-preview">{previews[p.id] || p.address}</small>
                  </span>
                  <span className="wa-contact-time">{p.last_seen ? stamp(p.last_seen).slice(0, 5) : ""}</span>
                </button>
              ))}
            </div>
            <div className="wa-list-foot">
              <button className="wa-link" onClick={() => setShowPair((v) => !v)}>Pair manually with a QR link</button>
              {showPair && (
                <form onSubmit={pair} className="wa-pair">
                  <input value={pairUrl} onChange={(e) => setPairUrl(e.target.value)} placeholder="http://192.168.x.x:17891/m?t=..." />
                  <button className="send-btn" type="submit" disabled={!pairUrl.trim()}><Check size={14} /></button>
                </form>
              )}
              {qr && <details className="wa-qr"><summary>Show my QR</summary><div dangerouslySetInnerHTML={{ __html: qr }} /></details>}
            </div>
          </aside>

          <main className="wa-thread-pane">
            {!active ? (
              <div className="wa-empty">
                <MessageCircle size={40} />
                <h2>People on this LAN</h2>
                <p>Pick someone to start a conversation. Nothing leaves the network.</p>
                {peers.length > 0 ? (
                  <div className="wa-suggest-list">
                    {peers.slice(0, 5).map((p) => (
                      <button key={p.id} className="wa-suggest-item" onClick={() => { setSelected(p.id); setMobileChat(true); }}>
                        <span className="wa-avatar">{initials(p.name)}</span>
                        <span className="wa-suggest-body"><b>{p.name}</b><small>@{p.name}</small></span>
                        <span className="wa-suggest-action">Chat</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="wa-suggest-empty">Looking for accounts nearby. Anyone else on this Wi‑Fi will appear here automatically.</p>
                )}
              </div>
            ) : (
              <>
                <div className="wa-chat-head">
                  <button className="wa-icon mobile-only" aria-label="Back" onClick={() => setMobileChat(false)}><ArrowLeft size={18} /></button>
                  <span className="wa-avatar">{initials(active.name)}</span>
                  <div className="wa-chat-title"><b>{active.name}</b><small>online · LAN</small></div>
                  <span className="wa-signature" aria-hidden />
                  <button className="wa-icon" aria-label="More" title="Contact options" onClick={() => void run(async () => { await api.removePeer(active.id); }, { text: "Contact removed" })}><MoreVertical size={17} /></button>
                </div>
                <div className="wa-thread">
                  <div className="wa-day">TODAY</div>
                  {messages.length === 0 && <p className="wa-empty-thread">No messages yet. Say hello.</p>}
                  {messages.map((m) => (
                    <div key={m.id} className={m.direction === "out" ? "wa-bubble out" : "wa-bubble in"}>
                      <div className="wa-bubble-text">{m.content}</div>
                      <div className="wa-bubble-meta">
                        <span>{stamp(m.created_at)}</span>
                        {m.direction === "out" && (m.state === "queued" ? <Check size={12} /> : <CheckCheck size={13} className="wa-ticks" />)}
                      </div>
                    </div>
                  ))}
                  <div ref={bottom} />
                </div>
                <form className="wa-composer" onSubmit={send}>
                  <div className="wa-composer-row">
                    <button type="button" className="wa-icon" aria-label="Add emoji" onClick={() => { setDraft((d) => d + "🙂"); composer.current?.focus(); }}><Smile size={19} /></button>
                    <input ref={composer} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a message" aria-label="Message" />
                    <button className="send-btn" type="submit" disabled={!draft.trim()} aria-label="Send"><Send size={17} /></button>
                  </div>
                  {messages.length > 0 && (
                    <div className="wa-quick" aria-label="Suggested replies">
                      {QUICK_REPLIES.map((reply) => (
                        <button type="button" key={reply} onClick={() => { setDraft(reply); composer.current?.focus(); }}>{reply}</button>
                      ))}
                    </div>
                  )}
                </form>
              </>
            )}
          </main>
        </div>
      )}
    </div>
  );
}
