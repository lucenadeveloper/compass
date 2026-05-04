import { listOrgUsers, listWorkspaces, listApiKeys, getMessagesUsage, usageToWindows } from "@/lib/providers/anthropic";
import { getEnv, providerEnabled } from "@/lib/env";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

function fmt(n: number | undefined) {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function startOf7daysAgo(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 7);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

export default async function ClaudePage() {
  logAudit({ actor: "anonymous", action: "view", tool: "anthropic", request: { route: "/tools/claude" } });
  const env = getEnv();
  if (!providerEnabled(env, "anthropic")) {
    return (
      <>
        <h1 className="h1">Claude (Anthropic)</h1>
        <div className="warning" style={{ marginTop: 16 }}>
          ANTHROPIC_ADMIN_KEY não configurado. Defina a variável e reinicie o app.
        </div>
      </>
    );
  }

  const [users, workspaces, apiKeys] = await Promise.all([
    listOrgUsers().catch((e) => { console.error(e); return []; }),
    listWorkspaces().catch((e) => { console.error(e); return []; }),
    listApiKeys().catch((e) => { console.error(e); return []; }),
  ]);

  const usage = await getMessagesUsage({
    startsAt: startOf7daysAgo(),
    bucketWidth: "1d",
    groupBy: ["workspace_id", "model"],
  }).catch((e) => { console.error(e); return null; });

  const windows = usage ? usageToWindows(usage) : [];
  const totals = windows.reduce(
    (acc, w) => ({
      input: acc.input + (w.metrics.inputTokens ?? 0),
      output: acc.output + (w.metrics.outputTokens ?? 0),
      cacheRead: acc.cacheRead + (w.metrics.cacheReadTokens ?? 0),
    }),
    { input: 0, output: 0, cacheRead: 0 },
  );

  const usageByWorkspace = new Map<string, number>();
  for (const w of windows) {
    const ws = w.dimensions?.workspaceId ?? "_default";
    usageByWorkspace.set(
      ws,
      (usageByWorkspace.get(ws) ?? 0) + (w.metrics.inputTokens ?? 0) + (w.metrics.outputTokens ?? 0),
    );
  }

  return (
    <>
      <h1 className="h1">Claude (Anthropic)</h1>
      <p className="muted">Members, workspaces, API keys e usage report 7d (read-only)</p>

      <div className="grid cols-4" style={{ marginTop: 16 }}>
        <div className="card metric">
          <span className="label">Members</span>
          <span className="value">{users.length}</span>
        </div>
        <div className="card metric">
          <span className="label">Workspaces</span>
          <span className="value">{workspaces.length}</span>
        </div>
        <div className="card metric">
          <span className="label">API keys ativas</span>
          <span className="value">{apiKeys.length}</span>
        </div>
        <div className="card metric">
          <span className="label">Tokens 7d (in+out)</span>
          <span className="value">{fmt(totals.input + totals.output)}</span>
          <span className="sub">cache read: {fmt(totals.cacheRead)}</span>
        </div>
      </div>

      <h2 className="h2">Members</h2>
      <div className="card">
        <table>
          <thead>
            <tr><th>Email</th><th>Nome</th><th>Role</th><th>Adicionado em</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.name ?? "—"}</td>
                <td><span className="badge muted">{u.role}</span></td>
                <td className="mono">{u.added_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="h2">Workspaces</h2>
      <div className="card">
        <table>
          <thead>
            <tr><th>ID</th><th>Nome</th><th>Criado em</th><th>Tokens 7d</th></tr>
          </thead>
          <tbody>
            {workspaces.map((w) => (
              <tr key={w.id}>
                <td className="mono">{w.id}</td>
                <td>{w.name}</td>
                <td className="mono">{w.created_at}</td>
                <td className="mono">{fmt(usageByWorkspace.get(w.id))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="h2">API keys (ativas)</h2>
      <div className="card">
        <table>
          <thead>
            <tr><th>Nome</th><th>Workspace</th><th>Status</th><th>Criada em</th></tr>
          </thead>
          <tbody>
            {apiKeys.map((k) => (
              <tr key={k.id}>
                <td>{k.name}</td>
                <td className="mono">{k.workspace_id ?? "—"}</td>
                <td><span className="badge ok">{k.status}</span></td>
                <td className="mono">{k.created_at}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="muted" style={{ marginTop: 16, fontSize: 12 }}>
        Nota: o usage report agrupa por <span className="mono">account_id</span> só para tráfego OAuth
        (ex.: Claude Code logado). Tráfego via API key bruta aparece agrupado por workspace/api_key.
      </p>
    </>
  );
}
