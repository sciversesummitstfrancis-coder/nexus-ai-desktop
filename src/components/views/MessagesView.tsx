import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, MoreHorizontal, Search, Send, Settings2, Wifi } from "lucide-react";
import { Avatar, Badge, Button, Dialog, DialogContent, IconButton, Input, StatusDot, Tooltip } from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, relativeTime } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { MeshMessage, MeshPeer, MeshStatus } from "@/types";

export default function MessagesView() {
  const { token, showToast, setView } = useApp();
  const [peers, setPeers] = useState<MeshPeer[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<MeshMessage[]>([]);
  const [status, setStatus] = useState<MeshStatus | null>(null);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pairUrl, setPairUrl] = useState("");
  const [qr, setQr] = useState("");
  const [unread, setUnread] = useState<Record<string, number>>({});

  async function load() {
    if (!token) return;
    const [p, s, n] = await Promise.all([
      api.meshPeers(token).catch(() => [] as MeshPeer[]),
      api.meshStatus(token).catch(() => null),
      api.meshPoll(token).catch(() => 0),
    ]);
    setPeers(p); setStatus(s);
    if (!active && p.length) setActive(p[0].id);
    if (n > 0 && active) setUnread((u) => ({ ...u, [active]: (u[active] ?? 0) + n }));
  }
  useEffect(() => { void load(); const id = window.setInterval(() => void load(), 3000); return () => window.clearInterval(id); }, [token, active]);

  useEffect(() => {
    if (!active || !token) return;
    void api.meshMessages(token, active, 200).then(setMessages).catch(() => setMessages([]));
    setUnread((u) => ({ ...u, [active]: 0 }));
  }, [active, token]);

  const peer = peers.find((p) => p.id === active);
  const filtered = useMemo(() => peers.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())), [peers, query]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !active) return;
    try { await api.meshSend(token!, active, draft.trim()); setDraft(""); await load(); void api.meshMessages(token!, active, 200).then(setMessages); }
    catch (e) { showToast(String(e), "error"); }
  }

  async function startMesh() {
    try { await api.meshStart(token!); setQr(await api.meshQrSvg(token!)); await load(); showToast("Mesh is listening on the LAN", "success"); }
    catch (e) { showToast(String(e), "error"); }
  }

  return (
    <div className="relative h-full overflow-hidden">
      <div className="flex h-full">
        {/* Conversation list */}
        <aside className={cn("flex h-full w-full shrink-0 flex-col border-r border-[var(--line)] bg-[var(--sidebar)] md:w-[330px]", active && "hidden md:flex")}>
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--line)] px-4">
            <h1 className="t-h2 text-[17px]">Messages</h1>
            <span className="t-micro ml-auto">{peers.length} DEVICE{peers.length === 1 ? "" : "S"}</span>
            <Tooltip content="Mesh settings"><IconButton label="Mesh settings" onClick={() => setSettingsOpen(true)}><Settings2 size={15} /></IconButton></Tooltip>
          </div>
          <div className="p-3">
            <div className="relative"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" /><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search devices" className="h-9 pl-8 text-[12px]" /></div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2">
            {filtered.length === 0 && <p className="px-3 py-8 text-center text-[12px] text-[var(--muted)]">No paired devices. Open mesh settings to pair one.</p>}
            {filtered.map((p) => {
              const last = messages.filter((m) => m.peer_id === p.id).at(-1);
              return (
                <button key={p.id} onClick={() => setActive(p.id)} className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left transition-colors", active === p.id ? "bg-[var(--primary-soft)]" : "hover:bg-[var(--surface-2)]")}>
                  <div className="relative">
                    <Avatar name={p.name} size={44} className="rounded-full ring-1 ring-[var(--primary-line)]" />
                    <span className="absolute -bottom-0.5 -right-0.5"><StatusDot tone={p.last_seen ? "online" : "idle"} /></span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2"><p className="truncate text-[13px] font-medium">{p.name}</p><span className="t-micro ml-auto shrink-0">{last ? relativeTime(last.created_at) : ""}</span></div>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--muted)]">{last ? `${last.direction === "out" ? "You: " : ""}${last.content}` : "Start a conversation"}</p>
                  </div>
                  {!!unread[p.id] && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--primary)] px-1 font-mono text-[10px] text-[var(--on-primary)]">{unread[p.id]}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 border-t border-[var(--line)] px-4 py-3">
            <StatusDot tone={status?.running ? "online" : "idle"} />
            <span className="t-caption">{status?.running ? `Mesh online · ${peers.length} contacts` : "Mesh offline"}</span>
            <Badge tone={status?.running ? "success" : "neutral"} className="ml-auto">{status?.running ? "LAN" : "OFF"}</Badge>
          </div>
        </aside>

        {/* Chat pane */}
        <section className={cn("flex h-full min-w-0 flex-1 flex-col bg-[var(--bg)]", !active && "hidden md:flex")}>
          {!peer ? <div className="flex h-full items-center justify-center text-[12px] text-[var(--muted)]">Select a conversation</div> : <>
            <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--line)] bg-[var(--sidebar)] px-3">
              <IconButton label="Back to conversations" className="md:hidden" onClick={() => setActive(null)}><ArrowLeft size={16} /></IconButton>
              <Avatar name={peer.name} size={34} className="rounded-full ring-1 ring-[var(--primary-line)]" />
              <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{peer.name}</p><p className="t-micro">{peer.device_id} · {peer.last_seen ? "online" : "offline"}</p></div>
              <Tooltip content="View technical mesh settings"><IconButton label="Device details" onClick={() => setSettingsOpen(true)}><MoreHorizontal size={17} /></IconButton></Tooltip>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8">
              <div className="mx-auto max-w-[720px] space-y-3">
                {messages.length === 0 && <p className="py-10 text-center text-[12px] text-[var(--muted)]">No messages yet. Say hello — nothing leaves your network.</p>}
                {messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
                    <div className={cn("max-w-[78%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                      m.direction === "out" ? "rounded-br-md border border-[var(--primary-line)] bg-[var(--primary-soft)] text-[var(--ink)]" : "rounded-bl-md border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)]")}>
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      <p className="mt-1 text-right font-mono text-[9px] text-[var(--faint)]">{m.direction === "out" ? (m.state === "delivered" ? "✓✓ " : "○ ") : ""}{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <form onSubmit={send} className="shrink-0 border-t border-[var(--line)] bg-[var(--sidebar)] p-3">
              <div className="mx-auto flex max-w-[720px] items-center gap-2">
                <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Message ${peer.name}…`} className="h-10 rounded-full" />
                <Button variant="primary" type="submit" size="icon" disabled={!draft.trim()} className="rounded-full"><Send size={15} /></Button>
              </div>
            </form>
          </>}
        </section>
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent title="NEXUS Mesh" description="Local network pairing and service controls." className="w-[min(560px,94vw)]">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={startMesh}><Wifi size={13} /> Start mesh</Button>
            <Button variant="danger" disabled={!status?.running} onClick={async () => { try { await api.meshStop(token!); setQr(""); await load(); } catch (e) { showToast(String(e), "error"); } }}>Stop</Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <div className="surface-2 flex h-[200px] w-[200px] items-center justify-center rounded-md p-2">{qr ? <div className="qr-svg" dangerouslySetInnerHTML={{ __html: qr }} /> : <span className="t-micro">START TO SHOW QR</span>}</div>
            <div className="min-w-[220px] flex-1 space-y-2">
              <Input value={pairUrl} onChange={(e) => setPairUrl(e.target.value)} placeholder="Paste another device's QR address" className="font-mono text-[11px]" />
              <Button onClick={async () => { try { await api.meshPair(token!, pairUrl.trim()); setPairUrl(""); await load(); showToast("Device paired", "success"); } catch (e) { showToast(String(e), "error"); } }} disabled={!pairUrl.trim()}>Pair device</Button>
              <Button variant="ghost" onClick={() => { setSettingsOpen(false); setView("mesh"); }}>Open technical view</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
