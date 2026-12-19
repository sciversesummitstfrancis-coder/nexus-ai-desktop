import { useEffect, useState } from "react";
import { MessageSquare, Radio, Send, Square, Wifi } from "lucide-react";
import { Badge, Button, EmptyState, Input, PageHeader, SectionHeader, StatusDot } from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { MeshMessage, MeshPeer, MeshStatus } from "@/types";

export default function MeshView() {
  const { token, showToast } = useApp();
  const [status, setStatus] = useState<MeshStatus | null>(null);
  const [qr, setQr] = useState("");
  const [pairUrl, setPairUrl] = useState("");
  const [peers, setPeers] = useState<MeshPeer[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<MeshMessage[]>([]);
  const [draft, setDraft] = useState("");

  async function load() {
    if (!token) return;
    const [s, p, n] = await Promise.all([
      api.meshStatus(token).catch(() => null),
      api.meshPeers(token).catch(() => [] as MeshPeer[]),
      api.meshPoll(token).catch(() => 0),
    ]);
    setStatus(s); setPeers(p);
    if (n > 0 && active) setMessages(await api.meshMessages(token, active).catch(() => []));
  }
  useEffect(() => { void load(); const id = window.setInterval(() => void load(), 3000); return () => window.clearInterval(id); }, [token, active]);

  useEffect(() => { if (active && token) void api.meshMessages(token, active).then(setMessages).catch(() => setMessages([])); }, [active, token]);

  async function start() {
    try {
      await api.meshStart(token!);
      setQr(await api.meshQrSvg(token!));
      await load();
      showToast("NEXUS Mesh is listening on the LAN", "success");
    } catch (e) { showToast(String(e), "error"); }
  }

  const peer = peers.find((p) => p.id === active);

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[1060px]">
        <PageHeader eyebrow="Private communications" title="NEXUS Mesh" description="Device-to-device messaging on your local network. No account, no phone number, no server, no internet."
          actions={<Badge tone="primary"><Radio size={10} /> LAN ONLY</Badge>} />

        <section className="mb-8 grid gap-6 border-y border-[var(--line)] py-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <div className="surface-2 flex h-[240px] w-[240px] max-w-full items-center justify-center rounded-md p-3">
            {qr ? <div className="qr-svg" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="flex flex-col items-center gap-2 text-[var(--faint)]"><Wifi size={26} /><span className="t-micro">QR APPEARS AFTER START</span></div>}
          </div>
          <div>
            <div className="mb-3 flex items-center gap-2"><StatusDot tone={status?.running ? "online" : "idle"} pulse={status?.running} /><span className="text-[12.5px]">{status?.running ? "Mesh is listening" : "Mesh is stopped"}</span>
              {!!status?.queued && <Badge tone="warning">{status.queued} QUEUED</Badge>}</div>
            <p className="t-caption mb-4">Have the other device scan this QR from its NEXUS AI → Mesh screen, or paste the address below.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={start}><Radio size={13} /> Start mesh</Button>
              <Button variant="danger" disabled={!status?.running} onClick={async () => { try { await api.meshStop(token!); setQr(""); await load(); } catch (e) { showToast(String(e), "error"); } }}><Square size={12} /> Stop</Button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Input value={pairUrl} onChange={(e) => setPairUrl(e.target.value)} placeholder="http://192.168.x.x:17891/m?t=..." className="max-w-lg font-mono text-[11px]" />
              <Button onClick={async () => { try { await api.meshPair(token!, pairUrl.trim()); setPairUrl(""); await load(); showToast("Device paired", "success"); } catch (e) { showToast(String(e), "error"); } }} disabled={!pairUrl.trim()}>Pair device</Button>
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <section>
            <SectionHeader eyebrow="CONTACTS" title="Paired devices" />
            {peers.length === 0 ? <p className="text-[12px] text-[var(--muted)]">No devices paired yet.</p> : (
              <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">
                {peers.map((p) => <button key={p.id} onClick={() => setActive(p.id)} className={cn("flex w-full items-center gap-2 py-3 text-left text-[12.5px]", active === p.id ? "text-[var(--primary)]" : "text-[var(--ink-2)]")}>
                  <StatusDot tone={p.last_seen ? "online" : "idle"} /><span className="flex-1 truncate">{p.name}</span><span className="t-micro">{p.address.split(":")[0]}</span>
                </button>)}
              </div>
            )}
            <p className="t-caption mt-4">Messages are encrypted with AES-256-GCM using the secret from the QR pairing. No message travels through the internet.</p>
          </section>

          <section className="min-h-[420px] border border-[var(--line)] bg-[var(--surface)]">
            {!peer ? <EmptyState icon={<MessageSquare />} title="Select a paired device" description="Choose a contact to start a private conversation." /> : (
              <div className="flex h-[520px] flex-col">
                <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3"><span className="text-[13px] font-medium">{peer.name}</span><span className="t-micro">{peer.device_id}</span></div>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {messages.length === 0 && <p className="text-[12px] text-[var(--muted)]">No messages yet.</p>}
                  {messages.map((m) => <div key={m.id} className={cn("max-w-[78%] rounded-md border px-3 py-2 text-[12.5px]", m.direction === "out" ? "ml-auto border-[var(--primary-line)] bg-[var(--primary-soft)]" : "border-[var(--line)] bg-[var(--surface-2)]")}>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    <p className="t-micro mt-1">{m.direction === "out" ? m.state.toUpperCase() : "RECEIVED"} · {new Date(m.created_at).toLocaleTimeString()}</p>
                  </div>)}
                </div>
                <form onSubmit={async (e) => { e.preventDefault(); if (!draft.trim() || !active) return; try { await api.meshSend(token!, active, draft.trim()); setDraft(""); await load(); } catch (err) { showToast(String(err), "error"); } }} className="flex gap-2 border-t border-[var(--line)] p-3">
                  <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Message ${peer.name}…`} />
                  <Button variant="primary" type="submit" disabled={!draft.trim()}><Send size={13} /></Button>
                </form>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
