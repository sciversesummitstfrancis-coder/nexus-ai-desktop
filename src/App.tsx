import { Suspense, lazy, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Sparkles } from "lucide-react";
import { Rail } from "@/components/layout/Rail";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { Skeleton, TooltipProvider } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/appStore";

// Split screens so startup only parses what the active route needs.
const AuthScreen = lazy(() => import("@/components/auth/AuthScreen").then((m) => ({ default: m.AuthScreen })));
const ChatView = lazy(() => import("@/components/chat/ChatView").then((m) => ({ default: m.ChatView })));
const ModelsView = lazy(() => import("@/components/views/ModelsView").then((m) => ({ default: m.ModelsView })));
const SettingsView = lazy(() => import("@/components/views/SettingsView").then((m) => ({ default: m.SettingsView })));
const AdminView = lazy(() => import("@/components/views/AdminView").then((m) => ({ default: m.AdminView })));
const ProjectsView = lazy(() => import("@/components/views/OtherViews").then((m) => ({ default: m.ProjectsView })));
const MemoriesView = lazy(() => import("@/components/views/OtherViews").then((m) => ({ default: m.MemoriesView })));
const SearchView = lazy(() => import("@/components/views/OtherViews").then((m) => ({ default: m.SearchView })));
const PluginsView = lazy(() => import("@/components/views/OtherViews").then((m) => ({ default: m.PluginsView })));
const SystemView = lazy(() => import("@/components/views/SystemView"));
const StudyView = lazy(() => import("@/components/views/StudyView"));
const ProfileView = lazy(() => import("@/components/views/ProfileView"));
const GraphView = lazy(() => import("@/components/views/GraphView"));
const MeshView = lazy(() => import("@/components/views/MeshView"));
const MessagesView = lazy(() => import("@/components/views/MessagesView"));

function PageFallback() {
  return (
    <div className="mx-auto w-full max-w-[1060px] space-y-6 p-4 sm:p-9">
      <div className="space-y-2"><Skeleton className="h-3 w-28" /><Skeleton className="h-8 w-48" /></div>
      <div className="grid grid-cols-1 gap-8 border-y border-[var(--line)] py-6 md:grid-cols-3"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
    </div>
  );
}

export default function App() {
  const { authReady, token, view, toast, settings, streaming, lowSpec } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [splash, setSplash] = useState(() => /Android/i.test(navigator.userAgent));

  useEffect(() => { void useApp.getState().init(); }, []);
  useEffect(() => {
    if (!splash) return;
    const id = window.setTimeout(() => setSplash(false), 1900);
    return () => window.clearTimeout(id);
  }, [splash]);

  useEffect(() => {
    if (!token) return;
    // Poll slowly and only when useful; no permanent background work while idle.
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const s = useApp.getState();
      if (s.view !== "chat" || s.streaming) void s.refreshNetwork();
    }, 60000);
    return () => window.clearInterval(id);
  }, [token]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => useApp.getState().applyTheme();
    media.addEventListener("change", handler);
    return () => media.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); useApp.getState().setView("search"); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") { e.preventDefault(); void useApp.getState().newConversation(); }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  useEffect(() => { useApp.getState().applyTheme(); }, [settings.theme, lowSpec]);

  if (splash) return <SplashScreen />;

  if (!authReady) {
    return <div className="relative z-10 flex h-full flex-col items-center justify-center gap-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-md border border-[var(--primary-line)] text-[var(--primary)]"><Sparkles size={22} /></div>
      <Skeleton className="h-1 w-28" />
      <p className="t-micro">PREPARING LOCAL WORKSPACE</p>
    </div>;
  }
  if (!token) return <Suspense fallback={<PageFallback />}><AuthScreen /></Suspense>;

  return (
    <TooltipProvider>
    <div className="relative z-10 flex h-full w-full overflow-hidden">
      <Rail />
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <main className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenMobile={() => setMobileOpen(true)} />
        <div key={view} className="anim-page flex min-h-0 flex-1 flex-col">
          <Suspense fallback={<PageFallback />}>
            {view === "chat" && <ChatView onOpenMobile={() => setMobileOpen(true)} />}
            {view === "models" && <ModelsView />}
            {view === "settings" && <SettingsView />}
            {view === "admin" && <AdminView />}
            {view === "projects" && <ProjectsView />}
            {view === "memories" && <MemoriesView />}
            {view === "search" && <SearchView />}
            {view === "plugins" && <PluginsView />}
            {view === "system" && <SystemView />}
            {view === "study" && <StudyView />}
            {view === "profile" && <ProfileView />}
            {view === "graph" && <GraphView />}
            {view === "mesh" && <MeshView />}
            {view === "messages" && <MessagesView />}
          </Suspense>
        </div>
      </main>
      {toast && <div
        className={cn("nexus-toast fixed bottom-5 left-1/2 z-[60] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-md border px-4 py-2.5 text-xs",
          toast.tone === "error" ? "border-[color-mix(in_srgb,var(--red)_40%,transparent)] bg-[var(--surface-2)] text-[var(--red)]"
            : toast.tone === "success" ? "border-[color-mix(in_srgb,var(--green)_35%,transparent)] bg-[var(--surface-2)] text-[var(--green)]"
            : "border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--ink)]")}
        role={toast.tone === "error" ? "alert" : "status"}
        onPointerEnter={() => useApp.getState().pauseToast()}
        onPointerLeave={() => useApp.getState().resumeToast()}
        onClick={() => useApp.getState().dismissToast()}
      >
        {toast.tone === "error" ? <AlertCircle size={14} /> : toast.tone === "success" ? <CheckCircle2 size={14} /> : <Info size={14} />}
        <span className="max-w-[70vw] truncate">{toast.message}</span>
      </div>}
      {streaming && <span className="sr-only" aria-live="polite">Generating response</span>}
    </div>
    </TooltipProvider>
  );
}


function SplashScreen() {
  return <div className="splash-root">
    <div className="splash-field" />
    <div className="splash-core">
      <div className="splash-mark">
        <span className="splash-diamond" />
        <span className="splash-orbit" />
        <span className="splash-orbit splash-orbit-2" />
      </div>
      <p className="splash-kicker">NEXUS / LOCAL INTELLIGENCE</p>
      <h1 className="splash-title">NEXUS<span>AI</span></h1>
      <div className="splash-rule"><span /></div>
      <div className="splash-log">
        <p><span>01</span> initializing local runtime</p>
        <p><span>02</span> mounting encrypted workspace</p>
        <p><span>03</span> loading NEXUS models</p>
      </div>
      <p className="splash-foot">OFFLINE BY DESIGN · YOUR DATA STAYS HERE</p>
    </div>
  </div>;
}
