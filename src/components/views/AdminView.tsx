import { useEffect, useMemo, useState } from "react";
import { KeyRound, MoreHorizontal, Plus, Trash2, UserCheck, UserX } from "lucide-react";
import {
  Button, Dialog, DialogClose, DialogContent, DialogTrigger,
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
  EmptyState, IconButton, Input, PageHeader, Select, Skeleton, StatusDot, Switch, Tabs, Tooltip,
} from "@/components/ui";
import { api } from "@/lib/ipc";
import { cn, formatBytes, relativeTime } from "@/lib/utils";
import { useApp } from "@/store/appStore";
import type { AuditLog, PluginInfo, Provider, Role, SessionInfo, StorageInfo, User } from "@/types";

export function AdminView() {
  const { token, user: me, showToast, setView } = useApp();
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("users");
  useEffect(() => {
    if (token && tab === "sessions") void api.listSessions(token).then(setSessions).catch(() => undefined);
  }, [token, tab]);

  const [createOpen, setCreateOpen] = useState(false);
  const [newUser, setNewUser] = useState({ username: "", displayName: "", password: "", role: "USER" as Role });
  const [dialog, setDialog] = useState<{ kind: "reset" | "delete" | "key"; id: string } | null>(null);
  const [value, setValue] = useState("");
  const isOwner = me?.role === "OWNER";

  async function load() {
    if (!token) return;
    const [u, l, p, pl, s] = await Promise.all([
      api.listUsers(token).catch(() => [] as User[]),
      api.auditLogs(token, 200).catch(() => [] as AuditLog[]),
      api.listProviders(token).catch(() => [] as Provider[]),
      api.listPlugins(token).catch(() => [] as PluginInfo[]),
      api.storageInfo(token).catch(() => null),
    ]);
    setUsers(u);
    setLogs(l);
    setProviders(p);
    setPlugins(pl);
    setStorage(s);
    setLoading(false);
  }
  useEffect(() => { void load(); }, [token]);

  async function act(fn: () => Promise<unknown>, message: string): Promise<boolean> {
    try {
      await fn();
      await load();
      showToast(message, "success");
      return true;
    } catch (e) {
      showToast(String(e), "error");
      return false;
    }
  }

  const stats = useMemo(() => ({
    users: users.length,
    active: users.filter((u) => !u.disabled).length,
    privileged: users.filter((u) => u.role === "ADMIN" || u.role === "OWNER").length,
    tokens: users.reduce((a, u) => a + u.usage_used_tokens, 0),
    providers: providers.filter((p) => p.enabled).length,
    pluginsEnabled: plugins.filter((p) => p.enabled).length,
  }), [users, providers, plugins]);

  // Real 24h bucketed audit activity computed strictly from actual log timestamps.
  const activity24h = useMemo(() => {
    const nowMs = Date.now();
    const hourMs = 3600_000;
    const buckets = Array.from({ length: 24 }, () => 0);
    let recentCount = 0;
    for (const l of logs) {
      const ts = Date.parse(l.created_at);
      if (Number.isNaN(ts)) continue;
      const ageHours = Math.floor((nowMs - ts) / hourMs);
      if (ageHours >= 0 && ageHours < 24) {
        buckets[23 - ageHours] += 1;
        recentCount += 1;
      }
    }
    const max = Math.max(1, ...buckets);
    return { buckets, max, recentCount };
  }, [logs]);

  const tabs = [
    { id: "users", label: "Users" },
    { id: "providers", label: "Providers" },
    { id: "plugins", label: "Plugins" },
    { id: "logs", label: "Audit log" },
    { id: "sessions", label: "Sessions" },
  ];

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-9">
      <div className="mx-auto max-w-[1120px]">
        <PageHeader
          eyebrow="Workstation / Control"
          title="Administration"
          description="Accounts, AI providers, manifests and immutable audit records — all validated in Rust."
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setView("settings")}>Backups</Button>
              <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="primary"><Plus size={14} /> Create user</Button>
                </DialogTrigger>
                <DialogContent title="Create local account" description="Passwords are hashed with Argon2id. No credentials leave this device.">
                  <div className="space-y-3">
                    <Input placeholder="Username" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} />
                    <Input placeholder="Display name" value={newUser.displayName} onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })} />
                    <Input type="password" placeholder="Password (10+ characters)" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
                    <Select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })} className="w-full">
                      <option value="USER">USER — standard access</option>
                      <option value="ADMIN">ADMIN — manage system</option>
                      <option value="GUEST">GUEST — restricted</option>
                      {isOwner && <option value="OWNER">OWNER — full access</option>}
                    </Select>
                    <div className="flex justify-end gap-2 pt-2">
                      <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
                      <Button
                        variant="primary"
                        onClick={async () => {
                          const ok = await act(() => api.createUser(token!, newUser.username, newUser.displayName, newUser.password, newUser.role), "User created");
                          if (ok) {
                            setCreateOpen(false);
                            setNewUser({ username: "", displayName: "", password: "", role: "USER" });
                          }
                        }}
                      >
                        Create account
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </>
          }
        />

        {/* Console ledger readout strip — hairline separated, no KPI cards */}
        <div className="mb-8 grid grid-cols-2 gap-x-8 gap-y-5 border-y border-[var(--line)] py-6 lg:grid-cols-4">
          {loading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />) : (
            <>
              <div className="readout">
                <p className="text-[11px] text-[var(--muted)]">Accounts</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="value">{stats.users}</span>
                  <span className="text-[12px] text-[var(--faint)]">local</span>
                </div>
                <p className="mt-2 text-[10.5px] text-[var(--faint)]">{stats.active} active · {stats.users - stats.active} disabled</p>
              </div>
              <div className="readout alt">
                <p className="text-[11px] text-[var(--muted)]">Privileged</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="value">{stats.privileged}</span>
                  <span className="text-[12px] text-[var(--faint)]">roles</span>
                </div>
                <p className="mt-2 text-[10.5px] text-[var(--faint)]">Owners & administrators</p>
              </div>
              <div className="readout">
                <p className="text-[11px] text-[var(--muted)]">Lifetime tokens</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="value">{stats.tokens > 999 ? (stats.tokens / 1000).toFixed(1) : stats.tokens}</span>
                  <span className="text-[12px] text-[var(--faint)]">{stats.tokens > 999 ? "K" : "tok"}</span>
                </div>
                <p className="mt-2 text-[10.5px] text-[var(--faint)]">Recorded across accounts</p>
              </div>
              <div className="readout warn">
                <p className="text-[11px] text-[var(--muted)]">Providers enabled</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="value">{stats.providers}</span>
                  <span className="text-[12px] text-[var(--faint)]">/ {providers.length}</span>
                </div>
                <p className="mt-2 text-[10.5px] text-[var(--faint)]">{stats.pluginsEnabled} plugins active</p>
              </div>
            </>
          )}
        </div>

        <div className="mb-6"><Tabs items={tabs} value={tab} onChange={setTab} /></div>

        {tab === "users" && (
          <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_280px]">
            <section>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="t-h2">User ledger</h2>
                <span className="t-num t-micro">{users.length} REGISTERED</span>
              </div>
              {loading ? (
                <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
              ) : users.length === 0 ? (
                <EmptyState title="No accounts" description="Create the first user to get started." />
              ) : (
                <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
                  {users.map((u) => {
                    const pct = u.usage_limit_tokens > 0 ? Math.min(100, (u.usage_used_tokens / u.usage_limit_tokens) * 100) : 0;
                    return (
                      <div key={u.id} className="ledger-row group flex flex-wrap items-center gap-4 px-2 py-3.5">
                        <StatusDot tone={u.disabled ? "error" : "online"} />
                        <div className="min-w-[150px] flex-1">
                          <p className="text-[13.5px] font-medium">{u.display_name}</p>
                          <p className="t-micro">@{u.username} · joined {relativeTime(u.created_at)}</p>
                        </div>
                        <div className="w-[104px]">
                          {isOwner && u.id !== me?.id ? (
                            <Select value={u.role} onChange={(e) => void act(() => api.setUserRole(token!, u.id, e.target.value), "Role updated")} className="h-7 w-full font-mono text-[10.5px]">
                              {["OWNER", "ADMIN", "USER", "GUEST"].map((r) => <option key={r}>{r}</option>)}
                            </Select>
                          ) : (
                            <span className={cn("font-mono text-[10.5px] uppercase tracking-wider", u.role === "OWNER" ? "text-[var(--primary)]" : "text-[var(--muted)]")}>
                              {u.role}
                            </span>
                          )}
                        </div>
                        <div className="w-[130px]">
                          <p className="t-num t-micro mb-1">
                            {u.usage_limit_tokens < 0 ? `${u.usage_used_tokens} tok · UNLIM` : `${Math.round(u.usage_used_tokens / 1000)}K / ${Math.round(u.usage_limit_tokens / 1000)}K`}
                          </p>
                          <div className="h-1 w-full bg-[var(--surface-3)]">
                            <div
                              className="h-full"
                              style={{
                                width: `${u.usage_limit_tokens < 0 ? Math.min(100, u.usage_used_tokens > 0 ? 18 : 0) : pct}%`,
                                background: pct > 85 ? "var(--red)" : "var(--primary)",
                              }}
                            />
                          </div>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <IconButton label="User actions" className="opacity-45 group-hover:opacity-100"><MoreHorizontal size={15} /></IconButton>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => { setDialog({ kind: "reset", id: u.id }); setValue(""); }}><KeyRound size={13} /> Reset password</DropdownMenuItem>
                            {u.role !== "OWNER" && u.id !== me?.id && (
                              <>
                                <DropdownMenuItem onSelect={() => void act(() => api.setUserDisabled(token!, u.id, !u.disabled), u.disabled ? "Account enabled" : "Account disabled")}>
                                  {u.disabled ? <UserCheck size={13} /> : <UserX size={13} />}
                                  {u.disabled ? "Enable account" : "Disable account"}
                                </DropdownMenuItem>
                                {isOwner && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-[var(--red)]" onSelect={() => setDialog({ kind: "delete", id: u.id })}><Trash2 size={13} /> Delete account</DropdownMenuItem>
                                  </>
                                )}
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <aside className="space-y-7 border-l border-[var(--line)] pl-0 xl:pl-7">
              <div>
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="t-h2">Audit activity</h2>
                  <span className="t-num t-micro">{activity24h.recentCount} / 24H</span>
                </div>
                <div className="trace" style={{ height: 42 }} aria-label="24-hour audit event density">
                  {activity24h.buckets.map((count, i) => (
                    <i
                      key={i}
                      title={`${count} event${count === 1 ? "" : "s"}`}
                      className={count > 0 && (i === 23 || count === activity24h.max) ? "hot" : ""}
                      style={{ height: count === 0 ? "6%" : `${Math.max(16, (count / activity24h.max) * 100)}%` }}
                    />
                  ))}
                </div>
                <div className="mt-2 flex justify-between font-mono text-[9.5px] text-[var(--faint)]">
                  <span>-24H</span>
                  <span>NOW</span>
                </div>
              </div>

              <div className="border-t border-[var(--line)] pt-5">
                <h2 className="t-h2 mb-3">Provider status</h2>
                <div className="divide-y divide-[var(--line-soft)]">
                  {providers.slice(0, 6).map((p) => (
                    <div key={p.id} className="flex items-center gap-2.5 py-2">
                      <StatusDot tone={p.enabled ? "online" : "idle"} />
                      <span className="min-w-0 flex-1 truncate text-[12px]">{p.name}</span>
                      <span className="t-micro">{p.is_local ? "LOCAL" : "CLOUD"}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-[var(--line)] pt-5">
                <h2 className="t-h2 mb-3">Data footprint</h2>
                {storage ? (
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="t-caption">SQLite DB</span>
                      <span className="t-num text-[12px]">{formatBytes(storage.database_bytes)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="t-caption">Uploads</span>
                      <span className="t-num text-[12px]">{formatBytes(storage.uploads_bytes)}</span>
                    </div>
                    <p className="t-micro truncate pt-1" title={storage.data_dir}>{storage.data_dir}</p>
                  </div>
                ) : <Skeleton className="h-20" />}
              </div>
            </aside>
          </div>
        )}

        {tab === "providers" && (
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="t-h2">Provider connections</h2>
              <span className="t-num t-micro">{stats.providers} ENABLED</span>
            </div>
            {providers.length === 0 ? (
              <EmptyState title="No providers configured" />
            ) : (
              <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
                {providers.map((p) => (
                  <div key={p.id} className="ledger-row flex flex-wrap items-center gap-4 px-2 py-4">
                    <span className={cn("sig w-[108px] shrink-0", p.is_local ? "sig-local" : "sig-cloud")}>
                      {p.is_local ? <span className="wave"><i /><i /><i /><i /></span> : <span className="node-link"><span /></span>}
                      {p.is_local ? "LOCAL" : "CLOUD"}
                    </span>
                    <div className="min-w-[180px] flex-1">
                      <div className="flex items-center gap-2.5">
                        <span className="text-[14px] font-medium">{p.name}</span>
                        {p.has_credentials && <span className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--green)]">● AES-256-GCM KEY</span>}
                      </div>
                      <p className="t-micro mt-0.5 truncate">{p.kind} · {p.base_url || "no endpoint"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {!p.is_local && (
                        <Button size="sm" variant="ghost" onClick={() => { setDialog({ kind: "key", id: p.id }); setValue(""); }}>
                          <KeyRound size={13} /> {p.has_credentials ? "Replace key" : "Set key"}
                        </Button>
                      )}
                      {p.has_credentials && (
                        <Tooltip content="Clear credential">
                          <IconButton label="Clear key" onClick={() => void act(() => api.clearProviderCredential(token!, p.id), "Credential removed")}>
                            <Trash2 size={13} />
                          </IconButton>
                        </Tooltip>
                      )}
                      <Switch
                        checked={p.enabled}
                        onCheckedChange={(v) => void act(() => api.upsertProvider(token!, p.id, p.name, p.kind, p.base_url, v), v ? "Provider enabled" : "Provider disabled")}
                        label={`Enable ${p.name}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "plugins" && (
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="t-h2">Installed manifests</h2>
              <span className="t-num t-micro">{plugins.length} TOTAL</span>
            </div>
            <p className="t-caption mb-4">Declarative manifests with explicit permission scopes. No plugin code is executed.</p>
            {plugins.length === 0 ? (
              <EmptyState title="No plugins installed" description="Install a manifest from the Plugins page." />
            ) : (
              <div className="divide-y divide-[var(--line-soft)] border-t border-[var(--line)]">
                {plugins.map((p) => (
                  <div key={p.id} className="ledger-row flex items-center gap-4 px-2 py-3.5">
                    <span className={cn("w-[76px] shrink-0 font-mono text-[10px] uppercase tracking-wider", p.enabled ? "text-[var(--green)]" : "text-[var(--faint)]")}>
                      {p.enabled ? "● ACTIVE" : "○ IDLE"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium">{p.name} <span className="t-num t-micro ml-1">v{p.version}</span></p>
                      <p className="t-micro mt-0.5 truncate">{p.permissions.join(" · ") || "no permissions"}</p>
                    </div>
                    <Switch
                      checked={p.enabled}
                      onCheckedChange={(v) => void act(() => api.setPluginEnabled(token!, p.id, v), "Plugin updated")}
                      label={`Enable ${p.name}`}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "sessions" && (
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="t-h2">Active sessions</h2>
              <span className="t-num t-micro">{sessions.length} TOKENS</span>
            </div>
            {sessions.length === 0 ? <p className="text-[12px] text-[var(--muted)] py-6">No active sessions recorded yet.</p> : (
              <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)]">
                {sessions.map((s) => <div key={s.token_prefix} className="flex flex-wrap items-center gap-4 py-3">
                  <span className="t-num text-[11.5px] text-[var(--primary)]">{s.token_prefix}</span>
                  <span className="flex-1 text-[12px] text-[var(--muted)]">{users.find((u) => u.id === s.user_id)?.display_name ?? s.user_id}</span>
                  <span className="t-micro">{new Date(s.created_at).toLocaleString()}</span>
                  <Button size="sm" variant="danger" onClick={() => act(() => api.revokeUserSessions(token!, s.user_id), "Sessions revoked")}>Revoke all for user</Button>
                </div>)}
              </div>
            )}
          </section>
        )}

        {tab === "logs" && (
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="t-h2">Audit console</h2>
              <span className="t-num t-micro">{logs.length} ENTRIES</span>
            </div>
            {logs.length === 0 ? (
              <EmptyState title="No activity yet" />
            ) : (
              <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line)] bg-[var(--rail)] font-mono text-[11.5px]">
                {logs.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-3 py-2 hover:bg-[var(--surface)]">
                    <span className="t-num w-[76px] shrink-0 text-[10.5px] text-[var(--faint)]">
                      {new Date(l.created_at).toLocaleTimeString([], { hour12: false })}
                    </span>
                    <span className={cn("w-[40px] shrink-0 text-[10.5px] font-semibold", l.success ? "text-[var(--green)]" : "text-[var(--red)]")}>
                      {l.success ? "OK" : "ERR"}
                    </span>
                    <span className="w-[170px] shrink-0 truncate text-[var(--ink)]">{l.action}</span>
                    <span className="min-w-[120px] flex-1 truncate text-[var(--muted)]">{l.target || "system"}</span>
                    {l.details && <span className="max-w-[260px] truncate text-[10.5px] text-[var(--faint)]">{l.details}</span>}
                    <span className="ml-auto text-[10px] text-[var(--faint)]">{relativeTime(l.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <Dialog open={dialog !== null} onOpenChange={(v) => { if (!v) setDialog(null); }}>
        <DialogContent
          title={dialog?.kind === "delete" ? "Delete account?" : dialog?.kind === "reset" ? "Reset password" : "Store API credential"}
          description={
            dialog?.kind === "delete"
              ? "This permanently removes the account and all of its conversations. This cannot be undone."
              : dialog?.kind === "reset"
              ? "All active sessions for this account will be signed out."
              : "Encrypted with AES-256-GCM before being written to SQLite."
          }
        >
          {dialog?.kind === "key" && <Input type="password" placeholder="API key" value={value} onChange={(e) => setValue(e.target.value)} />}
          {dialog?.kind === "reset" && <Input type="password" placeholder="New password (10+ characters)" value={value} onChange={(e) => setValue(e.target.value)} />}
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button
              variant={dialog?.kind === "delete" ? "danger" : "primary"}
              onClick={async () => {
                if (!dialog || !token) return;
                let ok = false;
                if (dialog.kind === "delete") ok = await act(() => api.deleteUser(token, dialog.id), "Account deleted");
                if (dialog.kind === "reset") ok = await act(() => api.resetPassword(token, dialog.id, value), "Password reset");
                if (dialog.kind === "key") ok = await act(() => api.setProviderCredential(token, dialog.id, value), "Credential encrypted and saved");
                if (ok) {
                  setDialog(null);
                  setValue("");
                }
              }}
            >
              {dialog?.kind === "delete" ? "Delete account" : "Confirm"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
