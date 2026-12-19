import { useEffect, useMemo, useState } from "react";
import { Check, Download, Flame, RefreshCw, Settings2, Trash2 } from "lucide-react";
import {
  Button, Dialog, DialogContent, EmptyState, IconButton, Input,
  PageHeader, Skeleton, Spinner, Textarea, Tooltip,
} from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, formatBytes } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { HardwareInfo, StreamEvent } from "@/types";

function Ticks({ value, tone = "green" }: { value: number; tone?: "green" | "cyan" | "amber" }) {
  const active = Math.round((Math.max(0, Math.min(100, value)) / 100) * 24);
  return (
    <div className={`ticks ${tone}`} aria-hidden>
      {Array.from({ length: 24 }).map((_, i) => <i key={i} className={i < active ? "on" : ""} />)}
    </div>
  );
}

export function ModelsView() {
  const { token, models, refreshModels, settings, refreshAll, showToast, network } = useApp();
  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [pullName, setPullName] = useState("");
  const [pullLog, setPullLog] = useState<string[]>([]);
  const [pullPercent, setPullPercent] = useState<number | null>(null);
  const [pulling, setPulling] = useState(false);
  const [paramsFor, setParamsFor] = useState<string | null>(null);
  const [paramsDraft, setParamsDraft] = useState("{}");
  const [fits, setFits] = useState<Record<string, { verdict: string; score: number; reason: string }>>({});

  async function load() {
    if (!token) return;
    await refreshModels();
    api.hardwareInfo(token).then(setHardware).catch(() => undefined);
    void api.modelFits(token).then((all) => setFits(Object.fromEntries(all.map((f) => [f.model_id, f])))).catch(() => undefined);
  }
  useEffect(() => { void load(); }, [token]);

  async function discover() {
    setDiscovering(true);
    try {
      await api.discoverModels(token!);
      await refreshModels();
      showToast("Discovery complete", "success");
    } catch (e) {
      showToast(String(e), "error");
    } finally {
      setDiscovering(false);
    }
  }

  async function pull(e: React.FormEvent) {
    e.preventDefault();
    if (!pullName.trim() || pulling) return;
    setPulling(true);
    setPullPercent(0);
    setPullLog(["Connecting to Ollama daemon…"]);
    try {
      const known = models.find((m) => m.name === pullName.trim() || m.display_name.toLowerCase() === pullName.trim().toLowerCase());
      await api.pullModel(token!, pullName.trim(), known?.size_bytes, false, (ev: StreamEvent) => {
        if (ev.kind === "status") {
          const pctMatch = /(\d+)%/.exec(ev.text);
          if (pctMatch) setPullPercent(Number(pctMatch[1]));
          setPullLog((p) => [...p.slice(-24), ev.text]);
        }
      });
      setPullPercent(100);
      await refreshModels();
      showToast(`Installed ${pullName}`, "success");
      setPullName("");
    } catch (err) {
      showToast(String(err), "error");
      setPullLog((p) => [...p, `Error: ${String(err)}`]);
    } finally {
      setPulling(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.removeModel(token!, id);
      await refreshModels();
      showToast("Model removed", "success");
    } catch (e) {
      showToast(String(e), "error");
    }
  }

  async function saveParams(id: string) {
    try {
      JSON.parse(paramsDraft);
      await api.updateModelParams(token!, id, undefined, undefined, paramsDraft);
      setParamsFor(null);
      await refreshModels();
      showToast("Parameters saved", "success");
    } catch (e) {
      showToast(String(e), "error");
    }
  }

  const stats = useMemo(() => {
    const local = models.filter((m) => m.is_local);
    const installedLocal = local.filter((m) => m.installed);
    const vision = models.filter((m) => m.capabilities.includes("vision"));
    const totalBytes = installedLocal.reduce((acc, m) => acc + (m.size_bytes || 0), 0);
    return {
      localCount: installedLocal.length,
      cloudCount: models.length - local.length,
      visionCount: vision.length,
      totalBytes,
    };
  }, [models]);

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[1060px]">
        <PageHeader
          eyebrow="Workstation / Inventory"
          title="AI Models"
          description="Local GGUF weights and remote provider endpoints. Discovery and pulls talk directly to your local Ollama daemon."
          actions={
            <>
              <span className={cn("font-mono text-[10px] uppercase tracking-wider", network?.ollama_available ? "text-[var(--green)]" : "text-[var(--amber)]")}>
                {network?.ollama_available ? "● OLLAMA ONLINE" : "○ OLLAMA OFFLINE"}
              </span>
              <Button size="sm" variant="ghost" onClick={discover} disabled={discovering}>
                {discovering ? <Spinner size={13} /> : <RefreshCw size={13} />} Discover
              </Button>
            </>
          }
        />

        {/* Three-instrument band — matches System Telemetry benchmark */}
        <div className="mb-8 grid grid-cols-1 gap-x-8 gap-y-5 border-y border-[var(--line)] py-6 md:grid-cols-3">
          <div className="readout">
            <p className="text-[11px] text-[var(--muted)]">Installed local</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="value">{stats.localCount}</span>
              <span className="text-[12px] text-[var(--faint)]">models · {formatBytes(stats.totalBytes)}</span>
            </div>
            <p className="mt-3 text-[10.5px] text-[var(--faint)]">
              {stats.visionCount} vision-capable · {stats.cloudCount} cloud configured
            </p>
          </div>

          <div className="readout alt">
            <p className="text-[11px] text-[var(--muted)]">Host memory</p>
            {hardware ? (
              <>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="value">{hardware.total_ram_gb > 0 ? hardware.total_ram_gb.toFixed(1) : "—"}</span>
                  <span className="text-[12px] text-[var(--faint)]">GB</span>
                </div>
                <div className="mt-3"><Ticks value={Math.min(100, (hardware.cpu_cores / 16) * 100)} tone="cyan" /></div>
                <p className="mt-2 text-[10.5px] text-[var(--faint)]">{hardware.cpu_cores} CPU cores · {hardware.arch}</p>
              </>
            ) : <Skeleton className="mt-3 h-12" />}
          </div>

          <div className="readout warn">
            <p className="text-[11px] text-[var(--muted)]">Free disk</p>
            {hardware ? (
              <>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="value">{hardware.free_disk_gb > 0 ? hardware.free_disk_gb.toFixed(0) : "—"}</span>
                  <span className="text-[12px] text-[var(--faint)]">GB</span>
                </div>
                <div className="mt-3"><Ticks value={Math.min(100, (hardware.free_disk_gb / 256) * 100)} tone="amber" /></div>
                <p className="mt-2 text-[10.5px] text-[var(--faint)]">{hardware.os} · {hardware.gpu_hint || "CPU inference"}</p>
              </>
            ) : <Skeleton className="mt-3 h-12" />}
          </div>
        </div>

        {/* Pull & Hardware recommendation split */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_290px]">
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="t-h2">Pull local model</h2>
              <span className="text-[11px] text-[var(--muted)]">Ollama NDJSON stream</span>
            </div>
            <form onSubmit={pull} className="flex flex-wrap items-center gap-2">
              <Input
                value={pullName}
                onChange={(e) => setPullName(e.target.value)}
                placeholder="qwen2.5:3b · llama3.2:3b · llava:7b"
                className="max-w-sm font-mono text-[12.5px]"
              />
              <Button variant="primary" type="submit" disabled={pulling || !pullName.trim()}>
                {pulling ? <Spinner size={13} /> : <Download size={13} />} Pull model
              </Button>
            </form>
            <p className="mt-2 text-[11px] text-[var(--faint)]">
              Weights stay on disk under Ollama. No automatic downloads happen in the background.
            </p>

            {pullLog.length > 0 && (
              <div className="mt-4 border-t border-[var(--line)] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="t-micro">DOWNLOAD LOG</span>
                  {pullPercent !== null && <span className="t-num text-[11px] text-[var(--primary)]">{pullPercent}%</span>}
                </div>
                {pulling && pullPercent !== null && <div className="mb-2.5"><Ticks value={pullPercent} tone="green" /></div>}
                <pre className="max-h-32 overflow-auto bg-[var(--rail)] p-3 font-mono text-[10.5px] leading-relaxed text-[var(--muted)]">
                  {pullLog.join("\n")}
                </pre>
              </div>
            )}
          </section>

          <aside className="border-l border-[var(--line)] pl-0 lg:pl-7">
            <h2 className="t-h2">Hardware recommendation</h2>
            {hardware ? (
              <>
                <p className="mt-2 text-[12px] leading-relaxed text-[var(--muted)]">{hardware.recommendation}</p>
                <div className="mt-4 divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
                  {[
                    ["OS", `${hardware.os} · ${hardware.arch}`],
                    ["CPU", `${hardware.cpu_cores} cores`],
                    ["RAM", hardware.total_ram_gb > 0 ? `${hardware.total_ram_gb.toFixed(1)} GB` : "unknown"],
                    ["GPU", hardware.gpu_hint || "Not reported"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between py-2">
                      <span className="t-micro">{k}</span>
                      <span className="t-num text-[11.5px] text-[var(--ink-2)]">{v}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : <Skeleton className="mt-3 h-32" />}
          </aside>
        </div>

        {/* Model Inventory Ledger */}
        <section className="mt-9 border-t border-[var(--line)] pt-6">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="t-h2">Model inventory</h2>
            <span className="t-num t-micro">{models.length} CONFIGURED</span>
          </div>

          {models.length === 0 ? (
            <EmptyState
              title="No models found"
              description="Start `ollama serve`, then click Discover or pull a compact model above."
            />
          ) : (
            <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
              {models.map((m) => {
                const isDefault = settings.default_model_id === m.id;
                return (
                  <div
                    key={m.id}
                    className={cn(
                      "ledger-row flex flex-wrap items-center gap-x-5 gap-y-2 px-2 py-3.5",
                      isDefault && "border-l-2 border-l-[var(--primary)] pl-3",
                      !m.installed && "opacity-55",
                    )}
                  >
                    <span className={cn("sig w-[108px] shrink-0", m.is_local ? "sig-local" : "sig-cloud")}>
                      {m.is_local ? <span className="wave"><i /><i /><i /><i /></span> : <span className="node-link"><span /></span>}
                      {m.is_local ? "LOCAL" : "REMOTE"}
                    </span>

                    <div className="min-w-[180px] flex-1">
                      <div className="flex items-center gap-2.5">
                        <span className="t-num text-[14px] font-medium text-[var(--ink)]">{m.display_name}</span>
                        {isDefault && <span className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--primary)]">● DEFAULT</span>}
                        {fits[m.id] && <span title={fits[m.id].reason} className="font-mono text-[9px] uppercase text-[var(--muted)]">{fits[m.id].verdict}</span>}
                      </div>
                      <p className="t-micro mt-0.5 truncate">
                        {m.provider_id} · {m.family || "custom"}
                        {m.quant ? ` · ${m.quant}` : ""}
                        {m.capabilities.includes("vision") ? " · VISION" : ""}
                        {!m.installed ? " · NOT INSTALLED" : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-6 text-right">
                      <div>
                        <p className="t-micro">CTX</p>
                        <p className="t-num text-[12.5px]">{Math.round(m.context_window / 1024)}K</p>
                      </div>
                      <div className="w-[68px]">
                        <p className="t-micro">SIZE</p>
                        <p className="t-num text-[12.5px]">{formatBytes(m.size_bytes)}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Tooltip content={isDefault ? "Default model" : "Set as default"}>
                        <IconButton
                          label="Set default"
                          className={isDefault ? "text-[var(--primary)]" : undefined}
                          onClick={async () => {
                            if (!m.installed || m.capabilities.includes("embedding")) { showToast("Install a chat-capable model first", "error"); return; }
                            await api.setDefaultModel(token!, m.id);
                            await refreshAll();
                            showToast("Default model updated", "success");
                          }}
                        >
                          <Check size={14} />
                        </IconButton>
                      </Tooltip>
                      {m.is_local && m.installed && <Tooltip content="Warm model in memory">
                        <IconButton label="Warm model" onClick={async () => {
                          try { await api.warmModel(token!, m.id); showToast(`${m.display_name} is warm`, "success"); }
                          catch (e) { showToast(String(e), "error"); }
                        }}><Flame size={14} /></IconButton>
                      </Tooltip>}
                      <Tooltip content="Parameters">
                        <IconButton label="Parameters" onClick={() => { setParamsFor(m.id); setParamsDraft(m.params_json); }}>
                          <Settings2 size={14} />
                        </IconButton>
                      </Tooltip>
                      {m.provider_id === "ollama" && (
                        <Tooltip content="Remove model">
                          <IconButton label="Remove" className="hover:text-[var(--red)]" onClick={() => void remove(m.id)}>
                            <Trash2 size={14} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <Dialog open={paramsFor !== null} onOpenChange={(v) => { if (!v) setParamsFor(null); }}>
          <DialogContent title="Model parameters" description="JSON passed to the inference engine: temperature, top_p, max_tokens.">
            <Textarea value={paramsDraft} onChange={(e) => setParamsDraft(e.target.value)} className="min-h-40 font-mono text-[12px]" />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setParamsFor(null)}>Cancel</Button>
              <Button variant="primary" onClick={() => paramsFor && void saveParams(paramsFor)}>Save parameters</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
