import { useEffect, useState } from "react";
import { Download, QrCode, Smartphone, Square, Wifi } from "lucide-react";
import { Avatar, Badge, Button, Input, PageHeader, SectionHeader, StatusDot } from "@/components/ui";
import { api } from "@/lib/ipc";
import { useApp } from "@/store/appStore";
import type { SyncStatus } from "@/types";

export default function ProfileView() {
  const { token, user, showToast, refreshAll, settings, setSettingValue } = useApp();
  const isPhone = /Android/i.test(navigator.userAgent);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [qr, setQr] = useState("");
  const [url, setUrl] = useState("");
  const [pulled, setPulled] = useState<number | null>(null);
  const [ledger, setLedger] = useState<{ id: string; kind: string; target: string; details: string; created_at: string }[]>([]);
  const [conflicts, setConflicts] = useState<{ id: string; entity: string; entity_id: string; local_updated: string; remote_updated: string }[]>([]);

  async function load() {
    if (!token) return;
    try { setStatus(await api.syncStatus(token)); } catch { /* optional */ }
    try { setLedger(await api.privacyLedger(token, 60)); } catch { /* optional */ }
    try { setConflicts(await api.listSyncConflicts(token)); } catch { /* optional */ }
  }
  useEffect(() => { void load(); }, [token]);

  async function start() {
    try {
      const u = await api.startLanSync(token!);
      setUrl(u);
      setQr(await api.syncQrSvg(token!));
      await load();
      showToast("LAN sync running — scan the QR on your phone", "success");
    } catch (e) { showToast(String(e), "error"); }
  }

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[900px]">
        <PageHeader eyebrow="Account / Identity" title="Profile" description="Local account, role and device-to-device sync — no cloud service involved."
          actions={<Badge tone={isPhone ? "cyan" : "primary"}>{isPhone ? "PHONE" : "DESKTOP"}</Badge>} />

        <section className="mb-8 flex flex-wrap items-center gap-5 border-y border-[var(--line)] py-6">
          {user && <Avatar name={user.display_name} size={56} />}
          <div className="min-w-0 flex-1"><h2 className="t-h2">{user?.display_name}</h2><p className="t-caption">@{user?.username} · {user?.role} · joined {new Date(user?.created_at ?? "").toLocaleDateString()}</p></div>
          <div className="flex items-center gap-2"><StatusDot tone="online" /><span className="t-caption">Local identity</span></div>
        </section>

        {!isPhone ? (
          <section>
            <SectionHeader eyebrow="DEVICE SYNC" title="Sync with your phone" />
            <p className="t-caption mb-5">NEXUS AI serves an encrypted-token snapshot over your local network. Scan the QR from your phone's NEXUS AI app, or copy the address into its Sync screen.</p>
            <div className="flex flex-wrap items-start gap-8">
              <div className="surface-2 flex h-[264px] w-[264px] max-w-full items-center justify-center rounded-md p-3">
                {qr ? <div className="qr-svg" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="flex flex-col items-center gap-2 text-[var(--faint)]"><QrCode size={28} /><span className="t-micro">QR APPEARS AFTER START</span></div>}
              </div>
              <div className="min-w-[260px] flex-1">
                <div className="mb-4 flex items-center gap-2"><StatusDot tone={status?.running ? "online" : "idle"} pulse={status?.running} /><span className="text-[12.5px]">{status?.running ? "LAN sync is running" : "LAN sync is stopped"}</span></div>
                <div className="space-y-2">
                  <Input readOnly value={url} placeholder="Address appears after start" className="font-mono text-[11px]" />
                  {status?.token && <Input readOnly value={status.token} className="font-mono text-[10px]" />}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="primary" onClick={start}><Wifi size={13} /> Start sync</Button>
                  <Button variant="danger" onClick={async () => { try { await api.stopLanSync(token!); setQr(""); setUrl(""); await load(); showToast("LAN sync stopped", "info"); } catch (e) { showToast(String(e), "error"); } }} disabled={!status?.running}><Square size={12} /> Stop</Button>
                </div>
                <p className="t-caption mt-4">The token is random and never sent anywhere. Only devices on your local network that have the token can read the snapshot.</p>
              </div>
            </div>
          </section>
        ) : (
          <section>
            <SectionHeader eyebrow="DEVICE SYNC" title="Pull from laptop" />
            <p className="t-caption mb-5">Scan the QR on your laptop with your camera, then paste the address here — or open it directly if your camera app supports NEXUS links.</p>
            <div className="flex flex-wrap gap-2">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.x.x:17890/snapshot?token=..." className="max-w-lg font-mono text-[11px]" />
              <Button variant="primary" onClick={async () => { try { const n = await api.pullSync(token!, url.trim()); setPulled(n); await refreshAll(); showToast(`Synced ${n} records`, "success"); } catch (e) { showToast(String(e), "error"); } }} disabled={!url.trim()}><Download size={13} /> Pull</Button>
            </div>
            {pulled !== null && <p className="t-caption mt-4 text-[var(--green)]">{pulled} records imported into this device.</p>}
            <div className="mt-6 flex items-center gap-2 border-t border-[var(--line)] pt-4"><Smartphone size={13} className="text-[var(--cyan)]" /><span className="t-caption">Sync is local-network only. No account or internet required.</span></div>
          </section>
        )}

        <section className="mt-9">
          <SectionHeader eyebrow="SELECTIVE SYNC" title="What to share" />
          <p className="t-caption mb-4">Choose which local data categories are included in the next LAN snapshot. Changes require restarting sync.</p>
          <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">
            {[
              ["sync_conversations", "Conversations & messages"],
              ["sync_notes", "Notes & documents"],
              ["sync_study", "Cards, maps & deadlines"],
              ["sync_sketches", "Sketches"],
            ].map(([key, label]) => <div key={key} className="flex items-center justify-between py-3">
              <span className="text-[12.5px]">{label}</span>
              <button onClick={() => void setSettingValue(key, settings[key] === "0" ? "1" : "0")} role="switch" aria-checked={settings[key] !== "0"} aria-label={label}
                className={`relative h-6 w-11 rounded-full border transition-colors ${settings[key] !== "0" ? "border-transparent bg-[var(--primary)]" : "border-[var(--line-strong)] bg-[var(--surface-3)]"}`}>
                <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-transform ${settings[key] !== "0" ? "translate-x-[23px]" : "translate-x-[3px]"}`} />
              </button>
            </div>)}
          </div>
        </section>

        {conflicts.length > 0 && <section className="mt-9">
          <SectionHeader eyebrow="SYNC" title="Conflicts" />
          <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">
            {conflicts.map((c) => <div key={c.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="text-[12px] font-medium">{c.entity} · {c.entity_id.slice(0, 8)}</span>
              <span className="t-micro">LOCAL {new Date(c.local_updated).toLocaleString()}</span>
              <span className="t-micro">REMOTE {new Date(c.remote_updated).toLocaleString()}</span>
              <div className="ml-auto flex gap-1.5">
                <Button size="sm" onClick={async () => { await api.resolveSyncConflict(token!, c.id, "local"); setConflicts((all) => all.filter((x) => x.id !== c.id)); }}>Keep local</Button>
                <Button size="sm" variant="primary" onClick={async () => { await api.resolveSyncConflict(token!, c.id, "remote"); setConflicts((all) => all.filter((x) => x.id !== c.id)); }}>Use remote</Button>
              </div>
            </div>)}
          </div>
        </section>}

        <section className="mt-9">
          <SectionHeader eyebrow="ACCOUNTABILITY" title="Privacy Ledger" />
          <p className="t-caption mb-4">Every local inference, cloud request, document extraction and LAN sync event — with no keys or credentials stored.</p>
          {ledger.length === 0 ? <p className="text-[12px] text-[var(--muted)] py-6">No events recorded yet.</p> : (
            <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">
              {ledger.map((e) => <div key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="t-num w-20 text-[10px] text-[var(--primary)]">{e.kind.replaceAll("_", " ")}</span>
                <span className="min-w-0 flex-1 text-[11.5px] text-[var(--ink-2)] truncate" title={e.details}>{e.details || e.target}</span>
                <span className="t-micro">{new Date(e.created_at).toLocaleString()}</span>
              </div>)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
