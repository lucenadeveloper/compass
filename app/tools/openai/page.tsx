import { listOrgUsers, listProjects, getCompletionsUsage, groupUsageByUser } from "@/lib/providers/openai";
import { getEnv, providerEnabled } from "@/lib/env";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

function fmt(n: number | undefined) {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export default async function OpenAIPage() {
  logAudit({ actor: "anonymous", action: "view", tool: "openai", request: { route: "/tools/openai" } });
  const env = getEnv();

  if (!providerEnabled(env, "openai")) {
    return (
      <>
        <h1 className="h1">OpenAI</h1>
        <div className="warning" style={{ marginTop: 16 }}>
          OPENAI_ADMIN_KEY não configurado.
        </div>
      </>
    );
  }

  const [users, projects] = await Promise.all([
    listOrgUsers().catch((e) => { console.error(e); return []; }),
    listProjects().catch((e) => { console.error(e); return []; }),
  ]);

  const since = Math.floor(Date.now() / 1000) - 7 * 24 * 3600;
  const usage = await getCompletionsUsage({
    startTime: since,
    bucketWidth: "1d",
    groupBy: ["user_id", "model"],
  }).catch((e) => { console.error(e); return null; });

  const usageByUser = usage ? groupUsageByUser(usage) : new Map();
  const totalsByUser = new Map<string, { input: number; output: number; requests: number }>();
  for (const [uid, windows] of usageByUser) {
    const totals = (windows as { metrics: { inputTokens?: number; outputTokens?: number; requests?: number } }[]).reduce(
      (acc, w) => ({
        input: acc.input + (w.metrics.inputTokens ?? 0),
        output: acc.output + (w.metrics.outputTokens ?? 0),
        requests: acc.requests + (w.metrics.requests ?? 0),
      }),
      { input: 0, output: 0, requests: 0 },
    );
    totalsByUser.set(uid, totals);
  }

  const compliance = Boolean(env.OPENAI_COMPLIANCE_API_KEY && env.OPENAI_WORKSPACE_ID);

  return (
    <>
      <h1 className="h1">OpenAI</h1>
      <p className="muted">Platform API + ChatGPT product (separados em abas)</p>

      <div className="grid cols-3" style={{ marginTop: 16 }}>
        <div className="card metric">
          <span className="label">Users (org)</span>
          <span className="value">{users.length}</span>
        </div>
        <div className="card metric">
          <span className="label">Projects</span>
          <span className="value">{projects.length}</span>
        </div>
        <div className="card metric">
          <span className="label">Users com uso 7d</span>
          <span className="value">{usageByUser.size}</span>
        </div>
      </div>

      <h2 className="h2">Platform API · uso por usuário (7d)</h2>
      <div className="card">
        <table>
          <thead>
            <tr><th>Email</th><th>Role</th><th>Input tokens</th><th>Output tokens</th><th>Requests</th></tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const t = totalsByUser.get(u.id);
              return (
                <tr key={u.id}>
                  <td>{u.email}</td>
                  <td><span className="badge muted">{u.role}</span></td>
                  <td className="mono">{fmt(t?.input)}</td>
                  <td className="mono">{fmt(t?.output)}</td>
                  <td className="mono">{fmt(t?.requests)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2 className="h2">Projects</h2>
      <div className="card">
        <table>
          <thead>
            <tr><th>ID</th><th>Nome</th><th>Status</th><th>Criado em</th></tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td className="mono">{p.id}</td>
                <td>{p.name}</td>
                <td><span className="badge muted">{p.status}</span></td>
                <td className="mono">{new Date(p.created_at * 1000).toISOString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="h2">ChatGPT (produto)</h2>
      <div className="card">
        {compliance ? (
          <p className="muted">
            Compliance API configurada — granularidade por usuário disponível via importer JSONL
            (não implementado neste MVP-1).
          </p>
        ) : (
          <div className="warning">
            ChatGPT Business não expõe API pública por usuário; apenas Workspace Analytics na UI.
            Para uso por desenvolvedor, configure ChatGPT Enterprise/Edu e preencha
            <span className="mono"> OPENAI_COMPLIANCE_API_KEY</span> e
            <span className="mono"> OPENAI_WORKSPACE_ID</span>.
          </div>
        )}
      </div>
    </>
  );
}
