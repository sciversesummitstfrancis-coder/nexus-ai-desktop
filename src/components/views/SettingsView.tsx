import { useEffect, useState } from "react";
import { Download, Moon, RefreshCw, Sun, Upload, Wifi, WifiOff } from "lucide-react";
import { Button, Input, PageHeader, Select, StatusDot, Switch } from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, formatBytes } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { StorageInfo } from "@/types";

export function SettingsView() {
  const { token, settings, refreshAll, refreshNetwork, network, models, showToast, user, setSettingValue, lowSpec, projects } = useApp();
  const [draft, setDraft] = useState<Record<string, string>>(settings);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [backupPath, setBackupPath] = useState("");
  const [restorePath, setRestorePath] = useState("");
  const [oceanicPath, setOceanicPath] = useState("");
  const [oceanicNotes, setOceanicNotes] = useState("");
  const [importProject, setImportProject] = useState("");
  const admin = user?.role === "ADMIN" || user?.role === "OWNER";

  useEffect(() => {
    setDraft(settings);
    if (admin && token) api.storageInfo(token).then(setStorage).catch(() => undefined);
  }, [settings, admin, token]);

  async function save(key: string, value: string) {
    if (!admin) {
      showToast("Administrator role required to change system settings", "error");
      return;
    }
    const ok = await setSettingValue(key, value);
    if (ok) {
      await refreshAll();
      showToast("Setting saved", "success");
    }
  }

  const localModels = models.filter((m) => m.is_local && m.installed);

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-9">
      <div className="mx-auto max-w-[960px]">
        <PageHeader
          eyebrow="Workstation / Configuration"
          title="Settings"
          description="Appearance, offline routing, local runtime parameters and storage backups — persisted locally in SQLite."
          actions={!admin ? <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--amber)]">READ-ONLY · ADMIN REQUIRED</span> : undefined}
        />

        <div className="space-y-10">
          {/* 01 Appearance */}
          <section className="border-t border-[var(--line)] pt-6">
            <ChapterHeader num="01" title="Appearance & performance" subtitle="Display polarity and low-memory adaptation" />
            <div className="divide-y divide-[var(--line-soft)]">
              <Setting label="Theme" description="Light, dark, or follow your desktop environment.">
                <div className="flex gap-1 border border-[var(--line)] bg-[var(--rail)] p-0.5">
                  {(["light", "dark", "system"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => { setDraft((d) => ({ ...d, theme: t })); void save("theme", t); }}
                      className={cn(
                        "flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 text-[11.5px] capitalize transition-colors",
                        draft.theme === t ? "bg-[var(--surface-2)] text-[var(--primary)]" : "text-[var(--muted)] hover:text-[var(--ink)]",
                      )}
                    >
                      {t === "light" ? <Sun size={12} /> : t === "dark" ? <Moon size={12} /> : <RefreshCw size={12} />}
                      {t}
                    </button>
                  ))}
                </div>
              </Setting>
              <Setting label="Low-spec mode" description="Reduces motion to instant and caps visible transcript to 60 entries.">
                <Switch
                  checked={lowSpec}
                  onCheckedChange={(v) => { setDraft((d) => ({ ...d, low_spec: v ? "1" : "0" })); void save("low_spec", v ? "1" : "0"); }}
                  label="Low-spec mode"
                />
              </Setting>
            </div>
          </section>

          {/* 02 Offline & Routing */}
          <section className="border-t border-[var(--line)] pt-6">
            <ChapterHeader num="02" title="Offline & routing" subtitle="Fallback rules when internet connectivity drops" />

            <div className="mb-4 flex flex-wrap items-center gap-3 border-l-2 border-[var(--line-strong)] bg-[var(--rail)] px-4 py-3">
              {network?.online ? <Wifi size={15} className="text-[var(--green)]" /> : <WifiOff size={15} className="text-[var(--amber)]" />}
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-medium">{network?.online ? "Internet reachable" : "Operating offline"}</p>
                <p className="t-micro mt-0.5">
                  OLLAMA {network?.ollama_available ? "ONLINE" : "OFFLINE"} · LLAMA.CPP {network?.llamacpp_available ? "ONLINE" : "OFFLINE"}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={refreshNetwork}>
                <RefreshCw size={13} /> Recheck
              </Button>
            </div>

            <div className="divide-y divide-[var(--line-soft)]">
              <Setting label="Automatic offline switch" description="Substitute an installed local model when a cloud provider cannot be reached.">
                <Switch
                  checked={draft.auto_offline_switch !== "0"}
                  onCheckedChange={(v) => { setDraft((d) => ({ ...d, auto_offline_switch: v ? "1" : "0" })); void save("auto_offline_switch", v ? "1" : "0"); }}
                  label="Automatic offline switch"
                />
              </Setting>
              <Setting label="Offline fallback model" description="Preferred local model for automatic cloud-to-local failover.">
                <Select
                  value={draft.offline_fallback_model_id ?? ""}
                  onChange={(e) => { setDraft((d) => ({ ...d, offline_fallback_model_id: e.target.value })); void save("offline_fallback_model_id", e.target.value); }}
                >
                  <option value="">First installed local model</option>
                  {localModels.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
                </Select>
              </Setting>
              <Setting label="Default model" description="Used when a conversation has no model explicitly chosen.">
                <Select
                  value={draft.default_model_id ?? ""}
                  onChange={(e) => { setDraft((d) => ({ ...d, default_model_id: e.target.value })); void save("default_model_id", e.target.value); }}
                >
                  <option value="">None</option>
                  {models.filter((m) => m.installed).map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
                </Select>
              </Setting>
            </div>
          </section>

          {/* 03 Local Services */}
          <section className="border-t border-[var(--line)] pt-6">
            <ChapterHeader num="03" title="Local services" subtitle="Endpoints, CPU thread budget and weight retention" />
            <div className="divide-y divide-[var(--line-soft)]">
              <Setting label="Ollama endpoint" description="Default http://127.0.0.1:11434">
                <Input
                  value={draft.ollama_base_url ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, ollama_base_url: e.target.value }))}
                  onBlur={(e) => {
                    if (e.target.value !== (settings.ollama_base_url ?? "")) void save("ollama_base_url", e.target.value);
                  }}
                  className="max-w-xs font-mono text-[12px]"
                />
              </Setting>
              <Setting label="llama.cpp endpoint" description="Default http://127.0.0.1:8080">
                <Input
                  value={draft.llamacpp_base_url ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, llamacpp_base_url: e.target.value }))}
                  onBlur={(e) => {
                    if (e.target.value !== (settings.llamacpp_base_url ?? "")) void save("llamacpp_base_url", e.target.value);
                  }}
                  className="max-w-xs font-mono text-[12px]"
                />
              </Setting>
              <Setting label="Ollama CPU threads" description="Passed as num_thread during inference. Auto lets Ollama decide.">
                <Select
                  value={draft.ollama_num_thread ?? ""}
                  onChange={(e) => { setDraft((d) => ({ ...d, ollama_num_thread: e.target.value })); void save("ollama_num_thread", e.target.value); }}
                >
                  <option value="">Auto</option>
                  {["2", "4", "6", "8", "12", "16"].map((n) => <option key={n} value={n}>{n} threads</option>)}
                </Select>
              </Setting>
              <Setting label="Model memory retention" description="How long Ollama keeps weights resident after a turn completes.">
                <Select
                  value={draft.ollama_keep_alive ?? "10m"}
                  onChange={(e) => { setDraft((d) => ({ ...d, ollama_keep_alive: e.target.value })); void save("ollama_keep_alive", e.target.value); }}
                >
                  <option value="0">0 — Unload immediately (saves RAM)</option>
                  <option value="2m">2 minutes</option>
                  <option value="5m">5 minutes</option>
                  <option value="10m">10 minutes (default)</option>
                  <option value="30m">30 minutes</option>
                </Select>
              </Setting>
              <Setting label="Concurrent models" description="Keep at 1 on memory-constrained machines.">
                <Select
                  value={draft.max_concurrent_models ?? "1"}
                  onChange={(e) => { setDraft((d) => ({ ...d, max_concurrent_models: e.target.value })); void save("max_concurrent_models", e.target.value); }}
                >
                  {["1", "2", "3", "4"].map((n) => <option key={n}>{n}</option>)}
                </Select>
              </Setting>
              <Setting label="Memory system" description="Inject user-approved Library entries into conversation prompts.">
                <Switch
                  checked={draft.memory_enabled !== "0"}
                  onCheckedChange={(v) => { setDraft((d) => ({ ...d, memory_enabled: v ? "1" : "0" })); void save("memory_enabled", v ? "1" : "0"); }}
                  label="Memory system"
                />
              </Setting>
            </div>
          </section>

          {/* 04 Storage & Backup */}
          <section className="border-t border-[var(--line)] pt-6 pb-6">
            <ChapterHeader num="04" title="Storage & backup" subtitle="Local SQLite snapshots and validated restoration" />

            {storage && (
              <div className="mb-6 grid grid-cols-1 gap-6 border-b border-[var(--line-soft)] pb-5 sm:grid-cols-3">
                <div className="readout">
                  <p className="text-[11px] text-[var(--muted)]">SQLite database</p>
                  <p className="value mt-1.5 text-[24px]">{formatBytes(storage.database_bytes)}</p>
                </div>
                <div className="readout alt">
                  <p className="text-[11px] text-[var(--muted)]">Uploads directory</p>
                  <p className="value mt-1.5 text-[24px]">{formatBytes(storage.uploads_bytes)}</p>
                </div>
                <div className="readout">
                  <p className="text-[11px] text-[var(--muted)]">App data root</p>
                  <p className="mt-2 truncate font-mono text-[11.5px] text-[var(--ink-2)]" title={storage.data_dir}>{storage.data_dir}</p>
                </div>
              </div>
            )}

            {admin ? (
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="t-label mb-2">Export SQLite snapshot</p>
                  <div className="flex gap-2">
                    <Input value={backupPath} onChange={(e) => setBackupPath(e.target.value)} placeholder="/absolute/path/backup.db" className="font-mono text-[12px]" />
                    <Button
                      onClick={async () => {
                        try { await api.exportBackup(token!, backupPath); showToast("Backup exported", "success"); }
                        catch (e) { showToast(String(e), "error"); }
                      }}
                      disabled={!backupPath}
                    >
                      <Download size={13} /> Export
                    </Button>
                  </div>
                </div>
                <div>
                  <p className="t-label mb-2">Restore snapshot</p>
                  <div className="flex gap-2">
                    <Input value={restorePath} onChange={(e) => setRestorePath(e.target.value)} placeholder="/absolute/path/backup.db" className="font-mono text-[12px]" />
                    <Button
                      variant="danger"
                      disabled={!restorePath || user?.role !== "OWNER"}
                      onClick={async () => {
                        try { await api.restoreBackup(token!, restorePath); await refreshAll(); showToast("Backup restored", "success"); }
                        catch (e) { showToast(String(e), "error"); }
                      }}
                    >
                      <Upload size={13} /> Restore
                    </Button>
                  </div>
                  {user?.role !== "OWNER" && <p className="t-caption mt-1.5">Owner role required to restore.</p>}
                </div>
              </div>
            ) : (
              <p className="t-caption">Administrators can export and restore local backups here.</p>
            )}

            <div className="mt-6 flex items-center gap-2 border-t border-[var(--line-soft)] pt-4">
              <StatusDot tone="online" />
              <span className="t-caption">All configuration lives locally in SQLite. No remote configuration server is contacted.</span>
            </div>
          </section>

          {/* 05 External integrations */}
          <section className="border-t border-[var(--line)] pt-6 pb-6">
            <ChapterHeader num="05" title="External integrations" subtitle="Explicit, user-consented bridges to other local apps" />
            <p className="t-caption mb-5">NEXUS AI launches Oceanic as a separate application from a path you choose, and can import its notes through the permission-gated folder importer. No Oceanic source is bundled into this app.</p>
            <div className="flex flex-wrap gap-2">
              <Input value={oceanicPath} onChange={(e) => setOceanicPath(e.target.value)} placeholder="/absolute/path/to/oceanic.AppImage" className="max-w-md font-mono text-[12px]" />
              <Button size="sm" variant="ghost" onClick={async () => { try { const ok = await api.checkOceanic(token!, oceanicPath.trim()); showToast(ok ? "Oceanic executable found" : "Executable not found", ok ? "success" : "error"); } catch (e) { showToast(String(e), "error"); } }} disabled={!oceanicPath.trim()}>Check</Button>
              <Button size="sm" variant="primary" onClick={async () => { try { await api.launchOceanic(token!, oceanicPath.trim()); showToast("Oceanic launched", "success"); } catch (e) { showToast(String(e), "error"); } }} disabled={!oceanicPath.trim()}>Launch</Button>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--line-soft)] pt-5">
              <Select value={importProject} onChange={(e) => setImportProject(e.target.value)} className="max-w-[220px]"><option value="">Project to import into</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
              <Input value={oceanicNotes} onChange={(e) => setOceanicNotes(e.target.value)} placeholder="/absolute/path/to/oceanic/notes" className="max-w-md font-mono text-[12px]" />
              <Button size="sm" onClick={async () => { if (!importProject || !oceanicNotes.trim()) { showToast("Choose a project and folder", "error"); return; } try { const n = await api.importProjectFolder(token!, importProject, oceanicNotes.trim(), 150); showToast(`${n} notes imported into project`, "success"); } catch (e) { showToast(String(e), "error"); } }}>Import notes</Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function ChapterHeader({ num, title, subtitle }: { num: string; title: string; subtitle: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-[var(--primary)]">{num}</span>
        <h2 className="t-h2">{title}</h2>
      </div>
      <span className="text-[11px] text-[var(--muted)]">{subtitle}</span>
    </div>
  );
}

function Setting({ label, description, children }: { label: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="max-w-md">
        <p className="text-[13px] font-medium">{label}</p>
        <p className="t-caption mt-0.5">{description}</p>
      </div>
      {children}
    </div>
  );
}
