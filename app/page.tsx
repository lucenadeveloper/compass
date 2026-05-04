import { buildDevelopers } from "@/lib/correlate";
import { getEnv, providerEnabled } from "@/lib/env";
import { logAudit } from "@/lib/audit";
import Link from "next/link";

export const dynamic = "force-dynamic";

function formatTokens(n: number | undefined): string {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function daysSince(iso?: string): number | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.floor(ms / (24 * 3600 * 1000));
}

export default async function Home() {
  logAudit({ actor: "anonymous", action: "view", tool: "compass", request: { route: "/" } });
  const env = getEnv();
  const result = await buildDevelopers();

  const totalsByTool = {
    claude: result.developers.filter((d) => d.identities.claude).length,
    "openai-platform": result.developers.filter((d) => d.identities["openai-platform"]).length,
    copilot: result.developers.filter((d) => d.identities.copilot).length,
  };

  const totalTokens7d = result.developers.reduce(
    (sum, d) =>
      sum +
      d.usage.reduce(
        (s, w) => s + (w.metrics.inputTokens ?? 0) + (w.metrics.outputTokens ?? 0),
        0,
      ),
    0,
  );

  const inactive = result.developers
    .map((d) => {
      const lastActivity = d.seats
        .map((s) => s.lastActivityAt)
        .filter(Boolean)
        .sort()
        .reverse()[0];
      return { dev: d, since: daysSince(lastActivity) };
    })
    .filter((x) => x.since !== null && x.since > 14)
    .sort((a, b) => (b.since ?? 0) - (a.since ?? 0))
    .slice(0, 5);

  return (
    <>
      <h1 className="h1">Visão geral</h1>
      <p className="muted">Dados ao vivo das APIs admin · cache {env.CACHE_TTL_SECONDS}s</p>

      {result.warnings.length > 0 && (
        <div className="warning" style={{ marginTop: 16 }}>
          <strong>Avisos:</strong>
          <ul style={{ margin: "6px 0 0 18px" }}>
            {result.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid cols-4" style={{ marginTop: 16 }}>
        <div className="card metric">
          <span className="label">Devs únicos</span>
          <span className="value">{result.totalDevs}</span>
          <span className="sub">{result.unresolvedCount} unresolved</span>
        </div>
        <div className="card metric">
          <span className="label">Claude seats</span>
          <span className="value">{totalsByTool.claude}</span>
          <span className="sub">{providerEnabled(env, "anthropic") ? "ao vivo" : "não configurado"}</span>
        </div>
        <div className="card metric">
          <span className="label">OpenAI users</span>
          <span className="value">{totalsByTool["openai-platform"]}</span>
          <span className="sub">{providerEnabled(env, "openai") ? "ao vivo" : "não configurado"}</span>
        </div>
        <div className="card metric">
          <span className="label">Copilot seats</span>
          <span className="value">{totalsByTool.copilot}</span>
          <span className="sub">{providerEnabled(env, "github") ? "ao vivo" : "não configurado"}</span>
        </div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2 className="h2" style={{ marginTop: 0 }}>Tokens 7d (OpenAI Platform)</h2>
          <div className="metric">
            <span className="value">{formatTokens(totalTokens7d)}</span>
            <span className="sub">soma input + output via /v1/organization/usage</span>
          </div>
          <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
            Anthropic e Copilot têm dimensões diferentes (Claude: tokens por workspace; Copilot:
            sugestões aceitas). Veja cada ferramenta para detalhes.
          </p>
        </div>

        <div className="card">
          <h2 className="h2" style={{ marginTop: 0 }}>Inativos (&gt;14d sem atividade)</h2>
          {inactive.length === 0 && <p className="muted">Nenhum dev inativo identificado.</p>}
          <table>
            <tbody>
              {inactive.map(({ dev, since }) => (
                <tr key={dev.key}>
                  <td>
                    <Link href={`/developers/${dev.key}`}>{dev.email ?? dev.displayName}</Link>
                  </td>
                  <td className="muted">{since}d sem atividade</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
