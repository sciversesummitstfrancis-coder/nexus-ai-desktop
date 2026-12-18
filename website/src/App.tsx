import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Boxes,
  Check,
  ChevronRight,
  CircleDot,
  Cloud,
  Code2,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  Fingerprint,
  Github,
  HardDrive,
  KeyRound,
  Layers3,
  LockKeyhole,
  Menu,
  MessageSquareText,
  Network,
  Orbit,
  Server,
  ShieldCheck,
  TerminalSquare,
  X,
  Zap,
} from "lucide-react";
import { NexusMark } from "./components/NexusMark";
import { Reveal } from "./components/Reveal";

const IntelligenceScene = lazy(() => import("./components/IntelligenceScene"));
const EcosystemScene = lazy(() => import("./components/EcosystemScene"));

const REPOSITORY = "https://github.com/sciversesummitstfrancis-coder/nexus-ai-desktop";

type Status = "Implemented" | "Limited" | "Planned";

const navItems = [
  { label: "Overview", href: "#overview" },
  { label: "Ecosystem", href: "#ecosystem" },
  { label: "Technology", href: "#technology" },
  { label: "Privacy", href: "#privacy" },
  { label: "GitHub", href: "#github" },
  { label: "Get Started", href: "#get-started" },
];

const ecosystemNodes = [
  {
    id: "models",
    label: "Models",
    eyebrow: "01 / intelligence",
    status: "Limited" as Status,
    body: "Ollama discovery, pull, delete and streaming chat are implemented. llama.cpp is discovered, but direct generation is not wired into the chat path.",
  },
  {
    id: "conversations",
    label: "Conversations",
    eyebrow: "02 / continuity",
    status: "Implemented" as Status,
    body: "SQLite-backed conversations support streaming, search, rename, pin, archive, branching, edit-and-regenerate and Markdown export.",
  },
  {
    id: "local",
    label: "Local infrastructure",
    eyebrow: "03 / runtime",
    status: "Implemented" as Status,
    body: "Tauri commands, Rust orchestration, local filesystem storage and SQLite persistence form the offline-capable desktop foundation.",
  },
  {
    id: "data",
    label: "Data & memory",
    eyebrow: "04 / context",
    status: "Limited" as Status,
    body: "Projects, attachments and user-authored memories persist locally. Semantic recall works when the local nomic-embed-text model is available.",
  },
  {
    id: "integrations",
    label: "Integrations",
    eyebrow: "05 / extension",
    status: "Limited" as Status,
    body: "OpenAI-compatible and Anthropic adapters exist; live cloud calls were not verified with provider keys. Plugins are manifests only—there is no dynamic tool runtime.",
  },
];

const modelRows = [
  {
    key: "ollama",
    title: "Ollama",
    meta: "LOCAL / PRIMARY",
    status: "Implemented" as Status,
    detail: "Real model discovery, streamed pull progress, removal, warm-up and NDJSON chat streaming through the local Ollama service.",
  },
  {
    key: "llama",
    title: "llama.cpp",
    meta: "LOCAL / DISCOVERY",
    status: "Limited" as Status,
    detail: "The /v1/models endpoint is discovered. Direct generation is not wired; a custom OpenAI-compatible provider can target a local /v1 endpoint.",
  },
  {
    key: "openai",
    title: "OpenAI-compatible",
    meta: "OPTIONAL / CLOUD OR LOCAL",
    status: "Limited" as Status,
    detail: "Streaming support covers configured OpenAI-compatible endpoints. The implementation is present, but live provider calls were not runtime-verified in the documented environment.",
  },
  {
    key: "anthropic",
    title: "Anthropic Messages",
    meta: "OPTIONAL / CLOUD",
    status: "Limited" as Status,
    detail: "SSE streaming and encrypted credentials are implemented. Cloud providers remain disabled by default and require an explicitly supplied key.",
  },
];

const architecture = [
  { key: "react", name: "React 19", role: "Interface", detail: "Lazy-loaded views and reusable UI primitives form the desktop workspace." },
  { key: "zustand", name: "Zustand", role: "State", detail: "Authentication, conversations, models, streaming and preferences share a typed state layer." },
  { key: "tauri", name: "Tauri 2", role: "Boundary", detail: "A typed invoke and channel bridge is the only route from the React UI to privileged Rust commands." },
  { key: "rust", name: "Rust", role: "Runtime", detail: "Provider orchestration, role checks, local files, cryptography and streaming execute behind the IPC boundary." },
  { key: "sqlite", name: "SQLite", role: "Persistence", detail: "A bundled, versioned database stores identity, conversations, projects, memory, settings and audit records." },
  { key: "providers", name: "AI integrations", role: "Inference", detail: "Ollama is the verified local path; optional adapters cover OpenAI-compatible endpoints and Anthropic." },
];

function StatusPill({ children }: { children: Status }) {
  return <span className={`status status-${children.toLowerCase()}`}>{children}</span>;
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Navigation() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("overview");

  useEffect(() => {
    const sections = navItems
      .map((item) => document.querySelector(item.href))
      .filter((item): item is Element => Boolean(item));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActive(visible.target.id);
      },
      { rootMargin: "-35% 0px -55%", threshold: [0, 0.25, 0.6] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <header className="floating-nav" aria-label="Primary navigation">
      <a className="nav-brand" href="#top" aria-label="NEXUS AI home" onClick={() => setOpen(false)}>
        <NexusMark />
        <span>NEXUS <b>AI</b></span>
      </a>
      <nav className="desktop-nav" aria-label="Site sections">
        {navItems.map((item) => (
          <a key={item.href} href={item.href} className={active === item.href.slice(1) ? "active" : ""}>
            {item.label}
          </a>
        ))}
      </nav>
      <a className="nav-github" href={REPOSITORY} target="_blank" rel="noreferrer" aria-label="View NEXUS AI on GitHub">
        <Github size={16} />
      </a>
      <button className="menu-button" type="button" aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen((value) => !value)}>
        {open ? <X size={20} /> : <Menu size={20} />}
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
      </button>
      <div id="mobile-navigation" className={`mobile-nav ${open ? "open" : ""}`}>
        {navItems.map((item, index) => (
          <a key={item.href} href={item.href} onClick={() => setOpen(false)}>
            <span>0{index + 1}</span>{item.label}<ChevronRight size={16} />
          </a>
        ))}
        <a href={REPOSITORY} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
          <Github size={15} /> Repository <ExternalLink size={14} />
        </a>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      <div className="hero-grid" aria-hidden="true" />
      <Suspense fallback={<div className="scene-skeleton" aria-hidden="true"><Orbit /></div>}>
        <IntelligenceScene />
      </Suspense>
      <div className="hero-vignette" aria-hidden="true" />
      <div className="hero-topline">
        <span>OFFLINE-FIRST DESKTOP INTELLIGENCE</span>
        <span>TAURI / RUST / REACT</span>
      </div>
      <div className="hero-copy">
        <p className="hero-kicker">Your AI ecosystem. Your models. Your data. Your control.</p>
        <h1 id="hero-title">NEXUS <span>AI</span></h1>
        <p className="hero-tagline">Intelligence Without Boundaries.</p>
      </div>
      <div className="hero-actions">
        <button className="button button-primary" type="button" onClick={() => scrollToId("overview")}>
          Explore NEXUS <ArrowDown size={16} />
        </button>
        <a className="button button-quiet" href={REPOSITORY} target="_blank" rel="noreferrer">
          <Github size={16} /> View on GitHub
        </a>
      </div>
      <div className="hero-scroll" aria-hidden="true"><span>SCROLL TO ENTER</span><i /></div>
    </section>
  );
}

function RealityMap() {
  const groups: { status: Status; title: string; items: string[] }[] = [
    {
      status: "Implemented",
      title: "Working foundation",
      items: [
        "Local owner setup, Argon2id sign-in and four-role access control",
        "Ollama discovery, pull, remove and streamed local chat",
        "SQLite conversations, projects, user-authored memory and audit data",
        "Search, branching, edit/regenerate and Markdown export",
        "Encrypted provider credentials and automatic local fallback",
      ],
    },
    {
      status: "Limited",
      title: "Implemented with boundaries",
      items: [
        "Cloud adapters exist but were not live-tested with provider keys",
        "llama.cpp generation is not directly wired into chat",
        "Semantic memory requires a local embedding model",
        "PDF, DOCX and XLSX extraction depends on installed local tools",
        "Plugins validate manifests but execute no dynamic code",
      ],
    },
    {
      status: "Planned",
      title: "Not represented as shipped",
      items: [
        "Local speech-to-text and text-to-speech adapters",
        "Permission-sandboxed dynamic plugin runtime",
        "OS keyring integration for the local master key",
        "Direct llama.cpp generation and a dedicated workspace switcher",
        "Windows and macOS packaging verification",
      ],
    },
  ];
  const [selected, setSelected] = useState<Status>("Implemented");
  const current = groups.find((group) => group.status === selected) ?? groups[0];

  return (
    <Reveal as="section" className="reality section-shell" aria-labelledby="reality-title">
      <div className="section-index"><span>01.5</span><i /></div>
      <div className="reality-head">
        <div>
          <p className="eyebrow">EVIDENCE, NOT PROMISES</p>
          <h2 id="reality-title">Reality, mapped.</h2>
        </div>
        <p>Every statement here is constrained by the repository source and its evidence-backed feature record. Select a state to inspect the boundary.</p>
      </div>
      <div className="status-tabs" role="tablist" aria-label="Feature implementation status">
        {groups.map((group) => (
          <button key={group.status} type="button" role="tab" aria-selected={selected === group.status} onClick={() => setSelected(group.status)}>
            <StatusPill>{group.status}</StatusPill>
            <span>{group.title}</span>
          </button>
        ))}
      </div>
      <div className="status-panel" role="tabpanel" aria-live="polite">
        <div className="status-panel-number">{String(groups.indexOf(current) + 1).padStart(2, "0")}</div>
        <div>
          <p className="mono-label">{current.status.toUpperCase()} / REPOSITORY STATUS</p>
          <h3>{current.title}</h3>
          <ul>{current.items.map((item) => <li key={item}><Check size={15} />{item}</li>)}</ul>
        </div>
      </div>
      <p className="source-note">Inspected at repository revision <code>9ab594a</code> · 18 December 2026. No capability is inferred from marketing copy alone.</p>
    </Reveal>
  );
}

function Ecosystem() {
  const [selected, setSelected] = useState("local");
  const current = ecosystemNodes.find((node) => node.id === selected) ?? ecosystemNodes[2];
  return (
    <section id="ecosystem" className="ecosystem section-shell" aria-labelledby="ecosystem-title">
      <Reveal className="ecosystem-heading">
        <div className="section-index"><span>02</span><i /></div>
        <p className="eyebrow">THE NEXUS ECOSYSTEM</p>
        <h2 id="ecosystem-title">One system.<br />Five connected layers.</h2>
        <p>Rotate, drag and select the procedural node field. Each layer reflects a documented part of the desktop foundation.</p>
      </Reveal>
      <div className="ecosystem-stage">
        <div className="ecosystem-canvas" aria-label="Interactive 3D visualization of the NEXUS AI ecosystem">
          <Suspense fallback={<div className="scene-skeleton"><Network /></div>}>
            <EcosystemScene selected={selected} onSelect={setSelected} />
          </Suspense>
          <div className="canvas-instruction"><CircleDot size={12} /> DRAG TO ROTATE · SELECT A NODE</div>
        </div>
        <div className="ecosystem-readout" aria-live="polite">
          <div className="readout-top"><span>{current.eyebrow}</span><StatusPill>{current.status}</StatusPill></div>
          <h3>{current.label}</h3>
          <p>{current.body}</p>
          <div className="node-selector" aria-label="Select ecosystem layer">
            {ecosystemNodes.map((node, index) => (
              <button key={node.id} className={selected === node.id ? "active" : ""} type="button" onClick={() => setSelected(node.id)}>
                <span>{String(index + 1).padStart(2, "0")}</span>{node.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function ModelIntelligence() {
  const [selected, setSelected] = useState("ollama");
  return (
    <section className="models section-shell" aria-labelledby="models-title">
      <Reveal className="models-intro">
        <div className="section-index"><span>03</span><i /></div>
        <p className="eyebrow">MULTI-MODEL INTELLIGENCE</p>
        <h2 id="models-title">Different minds.<br /><em>One environment.</em></h2>
        <p>NEXUS resolves local and optional provider-backed models through one desktop interface—without pretending every path has the same verification level.</p>
      </Reveal>
      <Reveal className="model-ledger" delay={100}>
        {modelRows.map((model, index) => (
          <button key={model.key} className={selected === model.key ? "active" : ""} type="button" onClick={() => setSelected(model.key)} aria-expanded={selected === model.key}>
            <span className="model-number">0{index + 1}</span>
            <span className="model-name">{model.title}<small>{model.meta}</small></span>
            <StatusPill>{model.status}</StatusPill>
            <span className="model-toggle">{selected === model.key ? "—" : "+"}</span>
            <span className="model-detail">{model.detail}</span>
          </button>
        ))}
      </Reveal>
    </section>
  );
}

function OfflineFirst() {
  const [mode, setMode] = useState<"local" | "cloud">("local");
  return (
    <section className="offline section-shell" aria-labelledby="offline-title">
      <Reveal className="offline-copy">
        <div className="section-index"><span>04</span><i /></div>
        <p className="eyebrow">OFFLINE-FIRST BY CONSTRUCTION</p>
        <h2 id="offline-title">Your intelligence.<br />Your machine.<br /><span>Your control.</span></h2>
        <p>The core path has no remote authentication server. Local conversations, files, settings and Ollama inference are designed to remain available without internet.</p>
      </Reveal>
      <Reveal className="execution-console" delay={120}>
        <div className="console-tabs" role="tablist" aria-label="Compare local and cloud execution">
          <button type="button" className={mode === "local" ? "active" : ""} onClick={() => setMode("local")}><HardDrive size={15} /> Local path</button>
          <button type="button" className={mode === "cloud" ? "active" : ""} onClick={() => setMode("cloud")}><Cloud size={15} /> Optional cloud</button>
        </div>
        {mode === "local" ? (
          <div className="console-body" role="tabpanel">
            <div className="execution-signature"><span className="signal-wave"><i /><i /><i /><i /><i /></span><b>LOCAL / OLLAMA</b><small>VERIFIED PATH</small></div>
            <div className="flow-line"><span>You</span><i /><span>NEXUS desktop</span><i /><span>Local model</span></div>
            <ul>
              <li><Check size={14} />No internet required after dependencies and a model are available</li>
              <li><Check size={14} />Conversations and attachments persist under the OS app-data directory</li>
              <li><Check size={14} />Automatic fallback can switch an unavailable cloud selection to an installed local model</li>
            </ul>
          </div>
        ) : (
          <div className="console-body" role="tabpanel">
            <div className="execution-signature cloud-signature"><Network size={32} /><b>REMOTE / PROVIDER</b><small>USER-ENABLED</small></div>
            <div className="flow-line"><span>You</span><i /><span>NEXUS desktop</span><i /><span>Chosen provider</span></div>
            <ul>
              <li><Check size={14} />Disabled by default in the seeded provider configuration</li>
              <li><Check size={14} />Requires an explicitly configured endpoint and credential</li>
              <li><Check size={14} />Provider credentials are encrypted locally; prompts necessarily leave the device when a cloud model is selected</li>
            </ul>
          </div>
        )}
      </Reveal>
    </section>
  );
}

function Privacy() {
  const controls = [
    { icon: KeyRound, title: "Argon2id", body: "Passwords are salted and hashed locally using the Rust argon2 crate. The first account becomes the owner." },
    { icon: LockKeyhole, title: "AES-256-GCM", body: "Provider API credentials are encrypted before SQLite storage with a locally generated 256-bit master key." },
    { icon: ShieldCheck, title: "Role-based access", body: "OWNER, ADMIN, USER and GUEST policy is rechecked by privileged Rust commands—not trusted to UI gating." },
    { icon: Database, title: "Local persistence", body: "SQLite, uploads, plugin manifests and the master key live in the operating system's application-data directory." },
  ];
  return (
    <section id="privacy" className="privacy section-shell" aria-labelledby="privacy-title">
      <Reveal className="privacy-heading">
        <div className="section-index"><span>05</span><i /></div>
        <p className="eyebrow">SECURITY BOUNDARIES</p>
        <h2 id="privacy-title">Privacy is an<br /><span>architectural decision.</span></h2>
        <p>NEXUS does not promise magic. It defines concrete boundaries: local identity, encrypted credentials, scoped commands and user-selected network paths.</p>
      </Reveal>
      <div className="privacy-grid">
        {controls.map((control, index) => (
          <Reveal key={control.title} className="privacy-control" delay={index * 70}>
            <control.icon size={21} aria-hidden="true" />
            <span className="control-index">0{index + 1}</span>
            <h3>{control.title}</h3>
            <p>{control.body}</p>
          </Reveal>
        ))}
      </div>
      <Reveal className="privacy-caveat">
        <Fingerprint size={28} />
        <div><b>Verified boundary</b><p>The local master key is stored as a permission-restricted file on Unix systems. OS keyring integration is explicitly future work. Cloud prompts leave the machine only when the user chooses a cloud provider.</p></div>
      </Reveal>
    </section>
  );
}

function Technology() {
  const [selected, setSelected] = useState("tauri");
  const current = architecture.find((item) => item.key === selected) ?? architecture[2];
  return (
    <section id="technology" className="technology section-shell" aria-labelledby="technology-title">
      <Reveal className="technology-heading">
        <div className="section-index"><span>06</span><i /></div>
        <p className="eyebrow">TECHNICAL ARCHITECTURE</p>
        <h2 id="technology-title">A narrow boundary.<br />A durable core.</h2>
        <p>Choose a layer to trace the source-verified desktop stack.</p>
      </Reveal>
      <Reveal className="architecture-board" delay={100}>
        <div className="architecture-stack" role="group" aria-label="NEXUS architecture layers">
          {architecture.map((item, index) => (
            <button key={item.key} type="button" className={selected === item.key ? "active" : ""} onClick={() => setSelected(item.key)}>
              <span>0{index + 1}</span><b>{item.name}</b><small>{item.role}</small><ChevronRight size={15} />
            </button>
          ))}
        </div>
        <div className="architecture-detail" aria-live="polite">
          <span className="architecture-role">{current.role.toUpperCase()} LAYER</span>
          <div className="architecture-icon">{current.key === "rust" ? <Cpu /> : current.key === "sqlite" ? <Database /> : current.key === "providers" ? <Network /> : <Layers3 />}</div>
          <h3>{current.name}</h3>
          <p>{current.detail}</p>
          <div className="type-path"><span>UI</span><i /><span>IPC</span><i /><span>RUST</span><i /><span>DATA / INFERENCE</span></div>
        </div>
      </Reveal>
      <div className="integration-strip" aria-label="Supported AI integration status">
        <span><b>OLLAMA</b><small>VERIFIED</small></span>
        <span><b>LLAMA.CPP</b><small>DISCOVERY ONLY</small></span>
        <span><b>OPENAI-COMPAT</b><small>IMPLEMENTED / UNVERIFIED LIVE</small></span>
        <span><b>ANTHROPIC</b><small>IMPLEMENTED / UNVERIFIED LIVE</small></span>
      </div>
    </section>
  );
}

function DesktopShowcase() {
  const shots = [
    { src: "/screenshots/chat.png", label: "Conversation workspace", note: "Threaded transcript, execution strip and command-line composer" },
    { src: "/screenshots/system-telemetry.png", label: "System telemetry", note: "Real app RSS, system RAM, CPU and model memory" },
    { src: "/screenshots/administration.png", label: "Administration", note: "Console ledger, roles, audit and sessions" },
    { src: "/screenshots/models.png", label: "AI Models", note: "NEXUS inventory, capabilities and model execution" },
  ];
  return (
    <section className="showcase section-shell" aria-labelledby="showcase-title">
      <Reveal className="showcase-heading">
        <div className="section-index"><span>07</span><i /></div>
        <p className="eyebrow">DESKTOP APPLICATION</p>
        <h2 id="showcase-title">A workspace,<br />not a browser tab.</h2>
      </Reveal>
      <Reveal className="showcase-body" delay={100}>
        <div className="genuine-asset">
          <div className="asset-light" aria-hidden="true" />
          <img src="/nexus-app-icon.png" alt="The genuine NEXUS AI application icon from the desktop repository" loading="lazy" />
          <span>GENUINE REPOSITORY ASSET</span>
        </div>
        <div className="showcase-copy">
          <p className="mono-label">REAL INTERFACE CAPTURES</p>
          <h3>Designed as a workstation, not a chat window.</h3>
          <p>Graphite surfaces, a single acid-lime signal accent, mono instrumentation and a command rail. These are captures of the running application, shipped as real files in the repository.</p>
          <a href={`${REPOSITORY}/tree/master/docs/screenshots`} target="_blank" rel="noreferrer">View all captures <ArrowRight size={15} /></a>
        </div>
      </Reveal>
      <Reveal delay={140}>
        <div className="screenshot-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 18, marginTop: 34 }}>
          {shots.map((shot) => (
            <figure key={shot.src} style={{ margin: 0, border: "1px solid var(--line, #2c352b)", borderRadius: 4, overflow: "hidden", background: "var(--surface, #151a23)" }}>
              <img src={shot.src} alt={shot.label} loading="lazy" style={{ width: "100%", height: "auto", display: "block" }} />
              <figcaption style={{ padding: "12px 14px" }}>
                <strong style={{ display: "block", fontSize: 13 }}>{shot.label}</strong>
                <span style={{ display: "block", marginTop: 4, fontSize: 11, opacity: 0.65 }}>{shot.note}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function OpenSource() {
  return (
    <section id="github" className="open-source section-shell" aria-labelledby="open-title">
      <Reveal className="open-visual">
        <div className="code-orbit" aria-hidden="true"><Github /><span /><span /><span /></div>
      </Reveal>
      <Reveal className="open-copy" delay={90}>
        <div className="section-index"><span>08</span><i /></div>
        <p className="eyebrow">PUBLIC SOURCE REPOSITORY</p>
        <h2 id="open-title">Built in<br /><span>the open.</span></h2>
        <p>Read the frontend, Rust commands, database migrations, security primitives, Tauri configuration and evidence-backed feature record directly. No stars, download counts or adoption statistics are claimed here.</p>
        <div className="repo-card">
          <Github size={22} />
          <span><small>GITHUB REPOSITORY</small>sciversesummitstfrancis-coder / nexus-ai-desktop</span>
          <ExternalLink size={16} />
        </div>
        <a className="button button-primary" href={REPOSITORY} target="_blank" rel="noreferrer">Explore the source <ArrowRight size={16} /></a>
      </Reveal>
    </section>
  );
}

function CopyCommand({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(children);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return <div className="command"><code>{children}</code><button type="button" onClick={copy} aria-label={`Copy command: ${children}`}>{copied ? <Check size={15} /> : <Copy size={15} />}</button></div>;
}

function GetStarted() {
  return (
    <section id="get-started" className="get-started section-shell" aria-labelledby="start-title">
      <Reveal className="start-copy">
        <div className="section-index"><span>09</span><i /></div>
        <p className="eyebrow">FROM THE DOCUMENTED QUICK START</p>
        <h2 id="start-title">Run the real<br />desktop foundation.</h2>
        <p>You need Node/npm, the Rust toolchain and Tauri 2 platform prerequisites. Run Ollama separately if you want local model discovery and inference.</p>
        <a href={`${REPOSITORY}/blob/master/DEVELOPMENT.md`} target="_blank" rel="noreferrer">Read development requirements <ExternalLink size={14} /></a>
      </Reveal>
      <Reveal className="terminal" delay={100}>
        <div className="terminal-head"><span /><span /><span /><b>NEXUS / QUICK START</b></div>
        <div className="terminal-body">
          <p><span>01</span>Clone and enter the repository</p>
          <CopyCommand>{`git clone ${REPOSITORY}.git`}</CopyCommand>
          <CopyCommand>cd nexus-ai-desktop</CopyCommand>
          <p><span>02</span>Install frontend dependencies</p>
          <CopyCommand>npm install</CopyCommand>
          <p><span>03</span>Launch Tauri development</p>
          <CopyCommand>npm run tauri dev</CopyCommand>
        </div>
        <div className="terminal-note"><TerminalSquare size={15} /> The first launch creates a local owner account. No download count or installer availability is assumed.</div>
      </Reveal>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="final-cta" aria-labelledby="cta-title">
      <div className="cta-geometry" aria-hidden="true"><span /><span /><span /></div>
      <Reveal>
        <NexusMark large />
        <p className="eyebrow">LOCAL BY DEFAULT · EXTENSIBLE BY CHOICE</p>
        <h2 id="cta-title">The future of AI<br />should belong to you.</h2>
        <p>Inspect the architecture. Understand the boundaries. Run NEXUS on your machine.</p>
        <div className="cta-actions">
          <button className="button button-primary" type="button" onClick={() => scrollToId("ecosystem")}>Explore NEXUS <ArrowRight size={16} /></button>
          <a className="button button-quiet" href={REPOSITORY} target="_blank" rel="noreferrer"><Github size={16} /> GitHub</a>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-brand"><NexusMark /><span>NEXUS <b>AI</b><small>Intelligence Without Boundaries.</small></span></div>
      <div className="footer-links">
        <div><b>Navigate</b>{navItems.slice(0, 4).map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}</div>
        <div><b>Documentation</b><a href={`${REPOSITORY}/blob/master/README.md`} target="_blank" rel="noreferrer">README</a><a href={`${REPOSITORY}/blob/master/FEATURE_STATUS.md`} target="_blank" rel="noreferrer">Feature status</a><a href={`${REPOSITORY}/blob/master/ARCHITECTURE.md`} target="_blank" rel="noreferrer">Architecture</a><a href={`${REPOSITORY}/blob/master/DEVELOPMENT.md`} target="_blank" rel="noreferrer">Development</a></div>
        <div><b>Source</b><a href={REPOSITORY} target="_blank" rel="noreferrer">GitHub</a><a href={`${REPOSITORY}/releases`} target="_blank" rel="noreferrer">Releases</a></div>
      </div>
      <div className="footer-bottom"><span>© 2026 NEXUS AI</span><span>Repository reviewed 18 Dec 2026</span><button type="button" onClick={() => scrollToId("top")}>Back to top <ArrowRight size={13} /></button></div>
    </footer>
  );
}

function App() {
  const progressRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? window.scrollY / max : 0;
      progressRef.current?.style.setProperty("transform", `scaleX(${progress})`);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <div className="site-frame">
      <a className="skip-link" href="#overview">Skip to content</a>
      <div className="scroll-progress" ref={progressRef} aria-hidden="true" />
      <Navigation />
      <main>
        <Hero />
        <section id="overview" className="intro section-shell" aria-labelledby="intro-title">
          <Reveal className="intro-layout">
            <div className="section-index"><span>01</span><i /></div>
            <p className="eyebrow">NEXUS / A LOCAL-FIRST AI DESKTOP</p>
            <h2 id="intro-title">One ecosystem.<br /><span>Infinite intelligence.</span></h2>
            <div className="intro-copy">
              <p>NEXUS AI brings models, conversations, local data and optional provider integrations into one Tauri desktop foundation.</p>
              <p>It is not an everything-is-finished claim. It is a working Rust, React and SQLite base with explicit seams between what ships, what is limited and what comes next.</p>
            </div>
            <div className="intro-marks"><span><Cpu />LOCAL INFERENCE</span><span><MessageSquareText />PERSISTENT CONTEXT</span><span><Boxes />MODULAR CORE</span></div>
          </Reveal>
        </section>
        <RealityMap />
        <Ecosystem />
        <ModelIntelligence />
        <OfflineFirst />
        <Privacy />
        <Technology />
        <DesktopShowcase />
        <OpenSource />
        <GetStarted />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}

export default App;
