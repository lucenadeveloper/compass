import { listCopilotSeats, getCopilotUsersMetrics28d } from "@/lib/providers/github";
import { getEnv, providerEnabled } from "@/lib/env";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

function fmt(n: number | undefined) {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function daysSince(iso?: string | null) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 3600 * 1000));
}

export default async function CopilotPage() {
  logAudit({ actor: "anonymous", action: "view", tool: "github", request: { route: "/tools/copilot" } });
  const env = getEnv();

  if (!providerEnabled(env, "github")) {
    return (
      <>
        <h1 className="h1">GitHub Copilot</h1>
        <div className="warning" style={{ marginTop: 16 }}>
          GITHUB_TOKEN ou GITHUB_ORG não configurados.
        </div>
      </>
    );
  }

  const [seats, metrics] = await Promise.all([
    listCopilotSeats().catch((e) => { console.error(e); return []; }),
    getCopilotUsersMetrics28d().catch((e) => { console.error(e); return []; }),
  ]);

  const metricsByLogin = new Map(metrics.map((m) => [m.user_login.toLowerCase(), m]));
  const inactive = seats.filter((s) => {
    const d = daysSince(s.last_activity_at);
    return d !== null && d > 14;
  }).length;

  const totalAccept = metrics.reduce((s, m) => s + (m.code_acceptance_activity_count ?? 0), 0);
  const totalShown = metrics.reduce((s, m) => s + (m.code_generation_activity_count ?? 0), 0);

  return (
    <>
      <h1 className="h1">GitHub Copilot</h1>
      <p className="muted">Org: <span className="mono">{env.GITHUB_ORG}</span> · seats e metrics 28d</p>

      <div className="grid cols-4" style={{ marginTop: 16 }}>
        <div className="card metric">
          <span className="label">Seats</span>
          <span className="value">{seats.length}</span>
        </div>
        <div className="card metric">
          <span className="label">Inativos &gt;14d</span>
          <span className="value">{inactive}</span>
        </div>
        <div className="card metric">
          <span className="label">Sugestões aceitas (28d)</span>
          <span className="value">{fmt(totalAccept)}</span>
        </div>
        <div className="card metric">
          <span className="label">Sugestões mostradas (28d)</span>
          <span className="value">{fmt(totalShown)}</span>
        </div>
      </div>

      {metrics.length === 0 && (
        <div className="warning" style={{ marginTop: 16 }}>
          Métricas per-user 28d indisponíveis. GitHub Copilot exige <strong>5+ devs ativos</strong>{" "}
          na org para liberar a API. Reports começaram em 2025-10-10.
        </div>
      )}

      <h2 className="h2">Seats</h2>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Login</th>
              <th>Plano</th>
              <th>Última atividade</th>
              <th>Editor</th>
              <th>Status</th>
              <th>Aceitas (28d)</th>
            </tr>
          </thead>
          <tbody>
            {seats.map((s, i) => {
              const login = s.assignee?.login.toLowerCase() ?? "";
              const m = metricsByLogin.get(login);
              const d = daysSince(s.last_activity_at);
              return (
                <tr key={i}>
                  <td>{s.assignee?.login ?? "—"}</td>
                  <td><span className="badge muted">{s.plan_type ?? "—"}</span></td>
                  <td className="mono">{s.last_activity_at ?? "—"}</td>
                  <td>{s.last_activity_editor ?? "—"}</td>
                  <td>
                    {s.pending_cancellation_date ? (
                      <span className="badge warn">cancelando</span>
                    ) : d === null ? (
                      <span className="badge muted">sem dados</span>
                    ) : d > 14 ? (
                      <span className="badge warn">{d}d inativo</span>
                    ) : (
                      <span className="badge ok">ativo</span>
                    )}
                  </td>
                  <td className="mono">{fmt(m?.code_acceptance_activity_count)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
