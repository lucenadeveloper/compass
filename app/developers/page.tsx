import Link from "next/link";
import { buildDevelopers } from "@/lib/correlate";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

function tokensTotal(d: { usage: { metrics: { inputTokens?: number; outputTokens?: number } }[] }): number {
  return d.usage.reduce(
    (s, w) => s + (w.metrics.inputTokens ?? 0) + (w.metrics.outputTokens ?? 0),
    0,
  );
}

function fmt(n: number): string {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export default async function DevelopersPage() {
  logAudit({
    actor: "anonymous",
    action: "view",
    tool: "compass",
    request: { route: "/developers" },
  });
  const { developers, warnings, unresolvedCount, totalDevs } = await buildDevelopers();

  return (
    <>
      <h1 className="h1">Developers ({totalDevs})</h1>
      <p className="muted">
        Cruzamento por e-mail. {unresolvedCount} não correlacionados (logins GitHub sem mapping em
        identity-map.yaml).
      </p>

      {warnings.length > 0 && (
        <div className="warning" style={{ marginTop: 16 }}>
          {warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <table>
          <thead>
            <tr>
              <th>Identidade</th>
              <th>Claude</th>
              <th>OpenAI</th>
              <th>Copilot</th>
              <th>Tokens 7d</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {developers.map((d) => (
              <tr key={d.key}>
                <td>
                  <Link href={`/developers/${d.key}`}>
                    {d.email ?? d.displayName ?? d.key}
                  </Link>
                  {d.displayName && d.email && (
                    <div className="muted" style={{ fontSize: 11 }}>{d.displayName}</div>
                  )}
                </td>
                <td>{d.identities.claude ? <span className="badge ok">sim</span> : <span className="muted">—</span>}</td>
                <td>{d.identities["openai-platform"] ? <span className="badge ok">sim</span> : <span className="muted">—</span>}</td>
                <td>{d.identities.copilot ? <span className="badge ok">sim</span> : <span className="muted">—</span>}</td>
                <td className="mono">{fmt(tokensTotal(d))}</td>
                <td>
                  {d.unresolved ? (
                    <span className="badge warn" title={d.unresolvedReason}>unresolved</span>
                  ) : (
                    <span className="badge muted">ok</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {unresolvedCount > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="h2" style={{ marginTop: 0 }}>Como reconciliar</h2>
          <p className="muted">
            Edite <span className="mono">data/identity-map.yaml</span> e adicione mapeamentos no formato:
          </p>
          <pre>{`octocat: alice@empresa.com\noutroLogin: bob@empresa.com`}</pre>
          <p className="muted" style={{ fontSize: 12 }}>
            O cache do mapping expira em 60s. Recarregue esta página para ver as mudanças.
          </p>
        </div>
      )}
    </>
  );
}
