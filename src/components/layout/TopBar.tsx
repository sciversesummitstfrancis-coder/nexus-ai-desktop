import { Check, ChevronDown, ChevronRight, Command, Cpu, Menu, RefreshCw, Search, Wifi, WifiOff } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger, IconButton, StatusDot, Tooltip,
} from "@/components/ui";
import { useApp } from "@/store/appStore";
import type { View } from "@/types";

const VIEW_LABELS: Record<View, string> = {
  chat: "Conversation",
  search: "Search",
  projects: "Projects",
  study: "Study",
  graph: "Knowledge Graph",
  mesh: "Mesh",
  messages: "Messages",
  profile: "Profile",
  memories: "Library",
  models: "AI Models",
  plugins: "Plugins",
  settings: "Settings",
  system: "System telemetry",
  admin: "Administration",
};

export function TopBar({ onOpenMobile }: { onOpenMobile: () => void }) {
  const { models, selectedModelId, setModel, network, refreshNetwork, view, conversations, currentId, setView } = useApp();
  const current = models.find((m) => m.id === selectedModelId);
  const activeConv = conversations.find((c) => c.id === currentId);
  const label = VIEW_LABELS[view];

  return (
    <header className="glass relative z-20 flex h-14 shrink-0 items-center gap-3 px-4 sm:px-6">
      <IconButton label="Open menu" className="md:hidden" onClick={onOpenMobile}><Menu size={17} /></IconButton>
      <div className="hidden min-w-0 items-center gap-1.5 text-[12.5px] sm:flex">
        <span className="font-mono text-[10.5px] tracking-wider text-[var(--faint)]">NEXUS</span><ChevronRight size={12} className="text-[var(--faint)]" />
        <span className="font-medium">{label}</span>
        {activeConv && view === "chat" && <><ChevronRight size={12} className="text-[var(--faint)]" /><span className="max-w-[200px] truncate text-[var(--muted)]">{activeConv.title}</span></>}
      </div>

      <button onClick={() => setView("search")} className="mx-auto hidden h-8 w-[min(340px,32vw)] items-center gap-2 rounded-[3px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[12px] text-[var(--faint)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--muted)] lg:flex">
        <Search size={13} /><span className="flex-1 text-left">Search conversations, models, settings…</span>
        <span className="flex items-center gap-0.5 border border-[var(--line)] px-1.5 py-0.5 font-mono text-[9px]"><Command size={9} />K</span>
      </button>

      <div className="ml-auto flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex h-8 max-w-[230px] items-center gap-2 rounded-[3px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[12px] transition-colors hover:border-[var(--line-strong)]">
              <Cpu size={13} className="text-[var(--primary)]" />
              <span className="truncate">{current?.display_name ?? "Select a model"}</span>
              <ChevronDown size={12} className="text-[var(--faint)]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-[420px] w-[320px] overflow-y-auto">
            <p className="t-micro px-2.5 py-2">Local models</p>
            {models.filter((m) => m.is_local && !m.capabilities.includes("embedding")).map((m) => (
              <DropdownMenuItem key={m.id} onSelect={() => setModel(m.id)} className="justify-between">
                <span className="truncate">{m.display_name}</span>
                <span className="flex items-center gap-2">{m.capabilities.includes("vision") && <span className="font-mono text-[9px] tracking-wider text-[var(--cyan)]">VISION</span>}{m.id === selectedModelId && <Check size={13} className="text-[var(--primary)]" />}</span>
              </DropdownMenuItem>
            ))}
            {models.some((m) => !m.is_local) && <><DropdownMenuSeparator /><p className="t-micro px-2.5 py-2">Cloud providers</p>
              {models.filter((m) => !m.is_local && m.installed && !m.capabilities.includes("embedding")).map((m) => <DropdownMenuItem key={m.id} onSelect={() => setModel(m.id)} className="justify-between"><span className="truncate">{m.display_name}</span>{m.id === selectedModelId && <Check size={13} className="text-[var(--primary)]" />}</DropdownMenuItem>)}
            </>}
            {models.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-[var(--muted)]">No models configured yet.</p>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setView("models")}><Cpu size={13} /> Manage models</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip content="Recheck connection">
          <button onClick={() => refreshNetwork()} className="flex h-8 items-center gap-2 rounded-[3px] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[11px] text-[var(--muted)] hover:border-[var(--line-strong)]">
            {network?.online ? <Wifi size={13} className="text-[var(--green)]" /> : <WifiOff size={13} className="text-[var(--amber)]" />}
            <span className="font-mono uppercase tracking-wider">{network?.online ? "Online" : "Offline"}</span>
            <StatusDot tone={network?.ollama_available ? "online" : "idle"} />
            <RefreshCw size={11} className="opacity-50" />
          </button>
        </Tooltip>
      </div>
    </header>
  );
}
