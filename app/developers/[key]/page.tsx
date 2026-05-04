import { notFound } from "next/navigation";
import Link from "next/link";
import { buildDevelopers, getDeveloperByKey } from "@/lib/correlate";
import { logAudit } from "@/lib/audit";
import type { ToolId, UsageWindow } from "@/types/domain";

export const dynamic = "force-dynamic";

const toolLabel: Record<ToolId, string> = {
  claude: "Claude",
  "openai-platform": "OpenAI Platform",
  "openai-chatgpt": "ChatGPT",
  copilot: "GitHub Copilot",
};

function fmt(n: number | undefined): string {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function groupUsageByTool(usage: UsageWindow[]) {
  const map = new Map<ToolId, UsageWindow[]>();
  for (const w of usage) {
    const arr = map.get(w.tool) ?? [];
    arr.push(w);
    map.set(w.tool, arr);
  }
  return map;
}

export default async function DeveloperDetail({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  logAudit({
    actor: "anonymous",
    action: "view",
    tool: "compass",
    request: { route: `/developers/${key}` },
  });

  const { developers } = await buildDevelopers();
  const dev = getDeveloperByKey(developers, key);
  if (!dev) notFound();

  const byTool = groupUsageByTool(dev.usage);

  return (
    <>
      <p className="muted" style={{ fontSize: 12 }}>
        <Link href="/developers">← Developers</Link>
      </p>
      <h1 className="h1">{dev.email ?? dev.displayName ?? dev.key}</h1>
      <p className="muted">
        {dev.displayName && dev.email ? dev.displayName : null}
        {dev.unresolved && <span className="badge warn" style={{ marginLeft: 8 }}>unresolved</span>}
      </p>

      <h2 className="h2">Identidades por ferramenta</h2>
      <div className="grid cols-3">
        {(["claude", "openai-platform", "copilot"] as ToolId[]).map((tool) => {
          const id = dev.identities[tool];
          return (
            <div key={tool} className="card">
              <div className="metric">
                <span className="label">{toolLabel[tool]}</span>
                {id ? (
                  <>
                    <span className="value" style={{ fontSize: 14 }}>{id.email ?? id.externalId}</span>
                    <span className="sub">role: {id.role ?? "—"}</span>
                  </>
                ) : (
                  <span className="muted">sem identidade detectada</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="h2">Seats</h2>
      <div className="card">
        {dev.seats.length === 0 ? (
          <p className="muted">Nenhum seat detectado.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Tool</th>
                <th>Status</th>
                <th>Atribuído em</th>
                <th>Última atividade</th>
                <th>Editor</th>
                <th>Plano/Workspace</th>
              </tr>
            </thead>
            <tbody>
              {dev.seats.map((s, i) => (
                <tr key={i}>
                  <td>{toolLabel[s.tool]}</td>
                  <td>
                    {s.active ? (
                      <span className="badge ok">ativo</span>
                    ) : (
                      <span className="badge warn">pending cancel</span>
                    )}
                  </td>
                  <td className="mono">{s.assignedAt ?? "—"}</td>
                  <td className="mono">{s.lastActivityAt ?? "—"}</td>
                  <td>{s.lastActivityEditor ?? "—"}</td>
                  <td>{s.planType ?? s.workspaceOrProject ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <h2 className="h2">Uso por ferramenta</h2>
      <div className="grid cols-2">
        {Array.from(byTool.entries()).map(([tool, windows]) => {
          const totals = windows.reduce(
            (acc, w) => ({
              input: acc.input + (w.metrics.inputTokens ?? 0),
              output: acc.output + (w.metrics.outputTokens ?? 0),
              accepted: acc.accepted + (w.metrics.suggestionsAccepted ?? 0),
              shown: acc.shown + (w.metrics.suggestionsShown ?? 0),
              requests: acc.requests + (w.metrics.requests ?? 0),
            }),
            { input: 0, output: 0, accepted: 0, shown: 0, requests: 0 },
          );
          return (
            <div key={tool} className="card">
              <div className="metric">
                <span className="label">{toolLabel[tool]}</span>
              </div>
              <div className="grid cols-3" style={{ marginTop: 12 }}>
                <div className="metric">
                  <span className="label">Input tokens</span>
                  <span className="value" style={{ fontSize: 16 }}>{fmt(totals.input)}</span>
                </div>
                <div className="metric">
                  <span className="label">Output tokens</span>
                  <span className="value" style={{ fontSize: 16 }}>{fmt(totals.output)}</span>
                </div>
                <div className="metric">
                  <span className="label">Requests</span>
                  <span className="value" style={{ fontSize: 16 }}>{fmt(totals.requests)}</span>
                </div>
                {tool === "copilot" && (
                  <>
                    <div className="metric">
                      <span className="label">Suggestions aceitas</span>
                      <span className="value" style={{ fontSize: 16 }}>{fmt(totals.accepted)}</span>
                    </div>
                    <div className="metric">
                      <span className="label">Suggestions mostradas</span>
                      <span className="value" style={{ fontSize: 16 }}>{fmt(totals.shown)}</span>
                    </div>
                  </>
                )}
              </div>
              <details style={{ marginTop: 12 }}>
                <summary>Janelas detalhadas ({windows.length})</summary>
                <pre>{JSON.stringify(windows, null, 2)}</pre>
              </details>
            </div>
          );
        })}
      </div>

      <details style={{ marginTop: 24 }}>
        <summary>Payloads brutos</summary>
        <pre>{JSON.stringify({ identities: dev.identities, seats: dev.seats }, null, 2)}</pre>
      </details>
    </>
  );
}
