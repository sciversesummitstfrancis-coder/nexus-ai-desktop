import { Activity, BookOpen, Bot, FolderOpen, LayoutGrid, MessageSquare, Plug, Search, Settings, Shield, Wifi } from "lucide-react";
import { Avatar, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { View } from "@/types";

const ITEMS: { id: View; label: string; icon: React.ReactNode }[] = [
  { id: "chat", label: "Conversations", icon: <MessageSquare size={18} /> },
  { id: "search", label: "Search", icon: <Search size={18} /> },
  { id: "projects", label: "Projects", icon: <FolderOpen size={18} /> },
  { id: "memories", label: "Library", icon: <LayoutGrid size={18} /> },
  { id: "models", label: "AI Models", icon: <Bot size={18} /> },
  { id: "plugins", label: "Plugins", icon: <Plug size={18} /> },
  { id: "system", label: "System telemetry", icon: <Activity size={18} /> },
  { id: "study", label: "Study", icon: <BookOpen size={18} /> },
  { id: "graph", label: "Knowledge graph", icon: <Activity size={18} /> },
  { id: "messages", label: "Messages", icon: <MessageSquare size={18} /> },
  { id: "mesh", label: "Mesh settings", icon: <Wifi size={18} /> },
];

export function Rail() {
  const { view, setView, user } = useApp();
  const admin = user?.role === "ADMIN" || user?.role === "OWNER";
  return (
    <nav className="relative z-40 hidden h-full w-14 shrink-0 flex-col items-center border-r border-[var(--line)] bg-[var(--rail)] py-3 md:flex">
      <button onClick={() => setView("chat")} className="group relative mb-5 flex h-9 w-9 items-center justify-center" aria-label="NEXUS AI home">
        <span className="absolute h-3.5 w-3.5 rotate-45 border-2 border-[var(--primary)] transition-transform duration-300 group-hover:rotate-[135deg]" />
        <span className="absolute h-1.5 w-1.5 rotate-45 bg-[var(--cyan)]" />
      </button>
      <div className="flex flex-1 flex-col items-center gap-1.5">
        {ITEMS.map((item) => (
          <Tooltip key={item.id} content={item.label}>
            <button onClick={() => setView(item.id)} aria-label={item.label}
              className={cn("relative flex h-9 w-9 items-center justify-center rounded-[3px] transition-colors duration-150",
                view === item.id ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--faint)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]")}>
              {view === item.id && <span className="absolute -left-2.5 h-5 w-0.5 bg-[var(--primary)]" />}
              {item.icon}
            </button>
          </Tooltip>
        ))}
        {admin && (
          <Tooltip content="Administration">
            <button onClick={() => setView("admin")} aria-label="Administration"
              className={cn("relative flex h-9 w-9 items-center justify-center rounded-[3px] transition-colors duration-150",
                view === "admin" ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--faint)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]")}>
              {view === "admin" && <span className="absolute -left-2.5 h-5 w-0.5 bg-[var(--primary)]" />}
              <Shield size={18} />
            </button>
          </Tooltip>
        )}
      </div>
      <Tooltip content="Settings">
        <button onClick={() => setView("settings")} aria-label="Settings"
          className={cn("relative mb-2 flex h-9 w-9 items-center justify-center rounded-[3px] transition-colors duration-150",
            view === "settings" ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--faint)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]")}>
          {view === "settings" && <span className="absolute -left-2.5 h-5 w-0.5 bg-[var(--primary)]" />}
          <Settings size={18} />
        </button>
      </Tooltip>
      {user && <Avatar name={user.display_name} size={30} />}
    </nav>
  );
}
