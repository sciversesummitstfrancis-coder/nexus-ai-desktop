import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Fingerprint, LockKeyhole, RefreshCw, ShieldCheck, WifiOff } from "lucide-react";
import { Button, Input, Spinner, StatusDot } from "@/components/ui";
import { api } from "@/lib/ipc";
import { useApp } from "@/store/appStore";

function Constellation() {
  const nodes = [[70,60],[180,110],[120,190],[250,170],[310,70],[390,150],[340,250],[220,280],[90,300],[430,260]];
  const edges = [[0,1],[1,2],[1,3],[3,4],[4,5],[5,6],[6,7],[7,8],[7,9],[2,7],[3,6]];
  return (
    <svg viewBox="0 0 500 340" className="h-full w-full" aria-hidden>
      {edges.map(([a, b], i) => <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="var(--line-strong)" strokeWidth="1" strokeDasharray={i % 3 === 0 ? "3 3" : undefined} />)}
      {nodes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={i % 4 === 0 ? 4 : 2.5} fill={i % 3 === 0 ? "var(--primary)" : i % 3 === 1 ? "var(--cyan)" : "var(--green)"} />
          {i % 4 === 0 && <circle cx={x} cy={y} r="10" fill="none" stroke="var(--primary)" strokeOpacity=".3" strokeDasharray="2 2" />}
        </g>
      ))}
    </svg>
  );
}

export function AuthScreen() {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [syncUrl, setSyncUrl] = useState("");
  const [syncUser, setSyncUser] = useState("");
  const [syncPass, setSyncPass] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const setupOwner = useApp((s) => s.setupOwner);
  const login = useApp((s) => s.login);
  const syncLogin = useApp((s) => s.syncLogin);

  useEffect(() => {
    api.needsSetup().then(setNeedsSetup).catch((e) => setError(String(e)));
    api.networkStatus().then((n) => setOffline(!n.online)).catch(() => setOffline(true));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (needsSetup && password !== confirm) { setError("Passwords do not match"); return; }
    setBusy(true);
    try {
      if (needsSetup) await setupOwner(username, displayName, password);
      else await login(username, password);
    } catch (err) { setError(String(err).replace(/^Error:\s*/, "")); }
    finally { setBusy(false); }
  }

  return (
    <div className="relative z-10 flex h-full w-full overflow-auto">
      <section className="relative hidden w-[46%] max-w-[640px] shrink-0 flex-col overflow-hidden border-r border-[var(--line)] bg-[var(--sidebar)] p-10 lg:flex xl:p-14">
        <div className="t-micro flex items-center gap-2.5"><span className="h-2.5 w-2.5 rotate-45 border-2 border-[var(--primary)]" />NEXUS / PRIVATE RUNTIME</div>
        <div className="pointer-events-none absolute bottom-[16%] left-[28%] right-[-6%] top-[34%] opacity-45"><Constellation /></div>
        <div className="relative my-auto mt-24">
          <h1 className="t-display"><span className="text-[var(--ink)]">Nexus</span><br /><span className="text-[var(--primary)]">Intelligence,</span><br />on your terms.</h1>
          <p className="t-lead mt-7 max-w-md">A workspace for thinking, building and creating — powered by models that run on your machine.</p>
          <div className="mt-10 grid max-w-md grid-cols-2 gap-x-8 gap-y-0">
            {[["INFERENCE", "Local-first"],["IDENTITY", "On this device"],["NETWORK", "Optional"],["DATA", "Never shared"]].map(([k, v]) => (
              <div key={k} className="border-t border-[var(--line)] py-3.5"><p className="t-micro">{k}</p><p className="mt-1 text-[13px] font-medium">{v}</p></div>
            ))}
          </div>
        </div>
        <div className="t-micro flex items-center gap-2"><StatusDot tone={offline ? "offline" : "online"} />{offline ? "OFFLINE — FULLY OPERATIONAL" : "CONNECTED — LOCAL BY DEFAULT"}</div>
      </section>

      <section className="flex min-w-0 flex-1 items-center justify-center p-6 sm:p-10">
        <div className="anim-up w-full max-w-[420px]">
          <p className="t-micro mb-6 flex items-center gap-2"><Fingerprint size={13} className="text-[var(--primary)]" /> 01 / {needsSetup ? "INITIALIZE" : "AUTHENTICATE"}</p>
          <h2 className="t-h1">{needsSetup ? "Create the owner account" : "Welcome back"}</h2>
          <p className="t-caption mt-3 max-w-sm">{needsSetup ? "The first account owns this installation. Credentials never leave this device." : "Sign in to your local workspace. No remote authentication server exists."}</p>

          {needsSetup === null ? (
            <div className="mt-10 flex items-center gap-3 text-[var(--muted)]"><Spinner size={18} /><span className="text-[12.5px]">Checking installation…</span></div>
          ) : (
            <form onSubmit={submit} className="mt-9 space-y-6">
              <label className="block"><span className="t-label mb-2 block">Username</span>
                <Input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="owner" required className="h-11" /></label>
              {needsSetup && <label className="block"><span className="t-label mb-2 block">Display name</span>
                <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" required className="h-11" /></label>}
              <label className="block"><span className="t-label mb-2 block">Password</span>
                <div className="relative"><Input type={showPassword ? "text" : "password"} autoComplete={needsSetup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={needsSetup ? "At least 12 characters" : "Your password"} minLength={needsSetup ? 12 : undefined} required className="h-11 pr-11" />
                  <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--faint)] hover:text-[var(--ink)]">{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                </div></label>
              {needsSetup && <label className="block"><span className="t-label mb-2 block">Confirm password</span>
                <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat password" minLength={12} required className="h-11" /></label>}
              {error && <div className="flex items-center gap-2 rounded-[3px] border border-[color-mix(in_srgb,var(--red)_35%,transparent)] bg-[color-mix(in_srgb,var(--red)_10%,transparent)] px-3 py-2.5 text-[12px] text-[var(--red)]"><ShieldCheck size={14} />{error}</div>}
              <Button variant="primary" size="lg" type="submit" disabled={busy} className="w-full justify-between">{busy ? <Spinner /> : <span>{needsSetup ? "Create account" : "Sign in"}</span>}{!busy && <ArrowRight size={16} />}</Button>
            </form>
          )}

          {needsSetup === false && <div className="mt-9 border-t border-[var(--line)] pt-6 lg:hidden">
            <p className="t-micro mb-2 flex items-center gap-2"><RefreshCw size={12} className="text-[var(--primary)]" /> SYNC FROM LAPTOP</p>
            <p className="t-caption mb-4">Scan the QR on the desktop Profile screen, then paste the address here. Your local account and workspace are created from the laptop snapshot.</p>
            <div className="space-y-3">
              <Input value={syncUrl} onChange={(e) => setSyncUrl(e.target.value)} placeholder="http://192.168.x.x:17890/snapshot?token=..." className="font-mono text-[11px]" />
              <div className="grid grid-cols-2 gap-2">
                <Input value={syncUser} onChange={(e) => setSyncUser(e.target.value)} placeholder="Username" autoComplete="username" />
                <Input type="password" value={syncPass} onChange={(e) => setSyncPass(e.target.value)} placeholder="Password" autoComplete="current-password" />
              </div>
              <Button variant="primary" className="w-full justify-between" disabled={syncBusy || !syncUrl.trim() || !syncUser.trim() || !syncPass}
                onClick={async () => {
                  setError(""); setSyncBusy(true);
                  try { await syncLogin(syncUrl.trim(), syncUser.trim(), syncPass); }
                  catch (err) { setError(String(err).replace(/^Error:\s*/, "")); }
                  finally { setSyncBusy(false); }
                }}>
                {syncBusy ? "Syncing…" : "Sync & sign in"}<ArrowRight size={15} />
              </Button>
            </div>
          </div>}

          <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--line)] pt-4 text-[11px] text-[var(--muted)]">
            <span className="flex items-center gap-1.5"><LockKeyhole size={12} /> Argon2id · AES-256-GCM</span>
            <span className="flex items-center gap-1.5"><ShieldCheck size={12} /> No remote auth</span>
            {offline && <span className="flex items-center gap-1.5 text-[var(--amber)]"><WifiOff size={12} /> Offline ready</span>}
          </div>
        </div>
      </section>
    </div>
  );
}
