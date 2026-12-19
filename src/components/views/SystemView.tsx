import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Badge, Button, PageHeader, Skeleton, StatusDot } from "@/components/ui";
import { api } from "@/lib/ipc";
import { useApp } from "@/store/appStore";

export default function SystemView() {
  const { token, resources, refreshResources, streaming, setSettingValue, lowSpec, models, network } = useApp();
  const [samples, setSamples] = useState<number[]>([]);
  const [bench, setBench] = useState<{ startup_ms: number; app_rss_mb: number; peak_rss_mb: number; uptime_s: number; tokens_per_sec: number; conversations: number; messages: number; models: number } | null>(null);
  const lastRef = useRef<number | null>(null);

  useEffect(() => {
    void refreshResources();
    if (token) void api.benchmarkSnapshot(token).then(setBench).catch(() => undefined);
    const id = window.setInterval(() => {
      if (!document.hidden) void refreshResources();
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshResources, token]);
  useEffect(() => {
    if (!resources || resources.app_rss_mb === lastRef.current) return;
    lastRef.current = resources.app_rss_mb;
    setSamples((s) => [...s, resources.app_rss_mb].slice(-24));
  }, [resources]);

  const r = resources;
  const active = models.find((m) => m.display_name === r?.active_model);
  const state = streaming || r?.inference_status === "STREAMING" ? "STREAMING" : "IDLE";

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[1060px]">
        <PageHeader eyebrow="Workstation / Runtime" title="System" description="Measured locally. Application memory and external model memory are reported as separate processes."
          actions={<><Badge tone={r?.execution === "LOCAL" ? "success" : "primary"}>{r?.execution ?? "—"}</Badge><Button size="sm" variant="ghost" onClick={() => refreshResources()}><RefreshCw size={13} /> Refresh</Button></>} />

        {/* Machine band — three instruments, no cards */}
        <div className="mb-8 grid grid-cols-1 gap-x-8 gap-y-5 border-y border-[var(--line)] py-6 md:grid-cols-3">
          {!r ? <><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></> : <>
            <Readout label="Application RSS" value={r.app_rss_mb.toFixed(0)} unit="MB" caption="this process · excludes model weights">
              <Trace values={samples.length > 1 ? samples : [r.app_rss_mb, r.app_rss_mb]} />
            </Readout>
            <Readout label="System memory" value={r.system_total_gb.toFixed(1)} unit="GB" caption={`${r.system_available_gb.toFixed(1)} GB available`} variant="alt">
              <Ticks value={r.system_total_gb > 0 ? (r.system_available_gb / r.system_total_gb) * 100 : 0} tone="cyan" />
            </Readout>
            <Readout label="CPU load" value={r.cpu_percent.toFixed(0)} unit="%" caption="sampled on this page only" variant="warn">
              <Ticks value={r.cpu_percent} tone="amber" />
            </Readout>
          </>}
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_290px]">
          {/* Active inference — distinct from generic metrics */}
          <section>
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 className="t-h2">Active inference</h2>
              <span className="text-[11px] text-[var(--muted)]">model execution</span>
            </div>
            {r ? <>
              <div className="flex flex-wrap items-center gap-4 border-l-2 border-[var(--primary)] py-3 pl-4">
                <StatusDot tone={r.execution === "LOCAL" ? "online" : "idle"} pulse={state === "STREAMING"} />
                <div className="min-w-0 flex-1">
                  <p className="t-num text-[22px] leading-tight">{r.active_model}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    {r.execution === "LOCAL" ? <span className="sig sig-local"><span className="wave"><i /><i /><i /><i /></span> LOCAL / CPU</span>
                      : <span className="sig sig-cloud"><span className="node-link"><span /></span> REMOTE / PROVIDER</span>}
                    <span className="text-[11px] text-[var(--muted)]">{active ? `${(active.context_window / 1024).toFixed(0)}K context · ${active.quant || "gguf"}` : "no model metadata"}</span>
                  </div>
                </div>
                <span className={`font-mono text-[11px] tracking-wider ${state === "STREAMING" ? "text-[var(--primary)]" : "text-[var(--muted)]"}`}>{state}</span>
              </div>

              <div className="mt-6 space-y-5">
                <Gauge title="Resource pressure" detail="NEXUS RSS + resident model ÷ total RAM" value={r.pressure_percent} tone={r.pressure_percent > 85 ? "amber" : "green"} right={`${r.pressure_percent.toFixed(0)}%`} />
                <Gauge title="Memory headroom" detail="available to the system right now" value={r.system_total_gb > 0 ? (r.system_available_gb / r.system_total_gb) * 100 : 0} tone="cyan" right={`${r.system_available_gb.toFixed(1)} GB`} />
              </div>
              <p className="mt-5 text-[11px] leading-relaxed text-[var(--muted)]">
                External model memory is never added to the application RSS figure. It is listed separately below.
              </p>
            </> : <Skeleton className="h-40" />}
          </section>

          {/* Right column — system setting + real sampled history */}
          <aside className="space-y-7 border-l border-[var(--line)] pl-0 lg:pl-7">
            <div>
              <h2 className="t-h2">Low-spec mode</h2>
              <p className="mt-2 text-[12px] leading-relaxed text-[var(--muted)]">A system setting for constrained machines. Nothing is silently disabled.</p>
              <div className="mt-4 flex rounded border border-[var(--line)] p-0.5">
                {[["Standard", false], ["Low-spec", true]].map(([label, on]) => (
                  <button key={String(label)} onClick={() => void setSettingValue("low_spec", on ? "1" : "0")}
                    className={`flex-1 rounded-sm px-2 py-1.5 text-[11px] ${lowSpec === on ? "bg-[var(--surface-2)] text-[var(--primary)]" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}>
                    {label as string}
                  </button>
                ))}
              </div>
              <ul className="mt-4 space-y-2 text-[11.5px] text-[var(--muted)]">
                {["Motion reduced to instant", "Transcript capped to 60 entries", "Nonessential loading deferred"].map((t) => <li key={t} className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 bg-[var(--primary)]" />{t}</li>)}
              </ul>
            </div>

            <div>
              <div className="mb-3 flex items-baseline justify-between"><h2 className="t-h2">Sample history</h2><span className="text-[10px] text-[var(--faint)]">RSS · 5s intervals</span></div>
              {samples.length === 0 ? <p className="text-[11px] text-[var(--muted)]">Collecting samples…</p> : <>
                <Trace values={samples} tall />
                <div className="mt-2 flex justify-between text-[10px] text-[var(--faint)]"><span>{samples[0].toFixed(0)} MB</span><span>{samples[samples.length - 1].toFixed(0)} MB</span></div>
              </>}
            </div>
          </aside>
        </div>

        {/* Measured benchmark dashboard */}
        <section className="mt-9 border-t border-[var(--line)] pt-6">
          <div className="mb-5 flex items-baseline justify-between"><h2 className="t-h2">Benchmarks</h2><span className="text-[11px] text-[var(--muted)]">measured in this process</span></div>
          {!bench ? <p className="text-[12px] text-[var(--muted)]">Measuring…</p> : (
            <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
              {[
                ["STARTUP", `${bench.startup_ms} ms`], ["IDLE RSS", `${bench.app_rss_mb.toFixed(0)} MB`],
                ["PEAK RSS", `${bench.peak_rss_mb.toFixed(0)} MB`], ["UPTIME", `${bench.uptime_s} s`],
                ["TOKENS/S", bench.tokens_per_sec.toFixed(1)], ["CONVERSATIONS", String(bench.conversations)],
                ["MESSAGES", String(bench.messages)], ["MODELS", String(bench.models)],
              ].map(([k, v]) => <div key={k} className="readout"><p className="t-micro">{k}</p><p className="value mt-1.5 text-[22px]">{v}</p></div>)}
            </div>
          )}
        </section>

        {/* External inference processes — deliberately separate */}
        <section className="mt-9 border-t border-[var(--line)] pt-6">
          <div className="mb-5 flex items-baseline justify-between">
            <h2 className="t-h2">External inference processes</h2>
            <span className="text-[11px] text-[var(--muted)]">{network?.ollama_available ? "Ollama reachable" : "Ollama unavailable"}</span>
          </div>
          {!r || r.model_memory.length === 0 ? <p className="py-6 text-[12px] text-[var(--muted)]">No local model is resident. Memory appears here only while a model is loaded.</p> : (
            <div className="divide-y divide-[var(--line-soft)]">
              {r.model_memory.map((m) => <div key={m.name} className="flex flex-wrap items-center gap-4 py-3.5">
                <span className="sig sig-local"><span className="wave"><i /><i /><i /><i /></span></span>
                <span className="t-num min-w-0 flex-1 text-[13px]">{m.name}</span>
                <span className="text-[11px] text-[var(--muted)]">{m.processor} · external process</span>
                <span className="t-num text-[13px]">{m.size_gb.toFixed(2)} GB</span>
                <span className="text-[11px] text-[var(--cyan)]">{m.vram_gb > 0 ? `${m.vram_gb.toFixed(2)} GB VRAM` : "no VRAM reported"}</span>
              </div>)}
            </div>
          )}
          <p className="mt-4 flex items-center gap-2 text-[11px] text-[var(--muted)]"><span className="h-1 w-1 rounded-full bg-[var(--faint)]" />{r?.vram_note ?? "GPU telemetry unavailable"} · measured {r?.checked_at ? new Date(r.checked_at).toLocaleTimeString() : "—"}</p>
        </section>
      </div>
    </div>
  );
}

function Readout({ label, value, unit, caption, variant, children }: { label: string; value: string; unit: string; caption: string; variant?: "alt" | "warn"; children?: React.ReactNode }) {
  return (
    <div className={`readout ${variant ?? ""}`}>
      <p className="text-[11px] text-[var(--muted)]">{label}</p>
      <div className="mt-2 flex items-baseline gap-2"><span key={value} className="value value-flash">{value}</span><span className="text-[12px] text-[var(--faint)]">{unit}</span></div>
      {children && <div className="mt-3">{children}</div>}
      <p className="mt-2 text-[10.5px] text-[var(--faint)]">{caption}</p>
    </div>
  );
}

function Gauge({ title, detail, value, right, tone }: { title: string; detail: string; value: number; right: string; tone: "green" | "cyan" | "amber" }) {
  return <div>
    <div className="mb-2 flex items-baseline justify-between"><div><p className="text-[12px] font-medium">{title}</p><p className="text-[10.5px] text-[var(--faint)]">{detail}</p></div><span className="t-num text-[13px]">{right}</span></div>
    <Ticks value={value} tone={tone} />
  </div>;
}

function Ticks({ value, tone = "green" }: { value: number; tone?: "green" | "cyan" | "amber" }) {
  const active = Math.round((Math.max(0, Math.min(100, value)) / 100) * 24);
  return <div className={`ticks ${tone}`} aria-hidden>{Array.from({ length: 24 }).map((_, i) => <i key={i} className={i < active ? "on" : ""} />)}</div>;
}

function Trace({ values, tall = false }: { values: number[]; tall?: boolean }) {
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  return <div className="trace" style={tall ? { height: 40 } : undefined} aria-hidden>
    {values.map((v, i) => <i key={i} className={i === values.length - 1 ? "hot" : ""} style={{ height: `${Math.max(8, ((v - min) / span) * 100)}%` }} />)}
  </div>;
}
