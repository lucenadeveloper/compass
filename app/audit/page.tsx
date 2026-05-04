import { readAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const events = await readAudit(500);
  return (
    <>
      <h1 className="h1">Audit log</h1>
      <p className="muted">
        Últimos {events.length} eventos. JSONL append-only em <span className="mono">data/audit.jsonl</span>.
        No MVP-1 grava só <span className="mono">view</span> e <span className="mono">provider_error</span>.
      </p>
      <div className="card" style={{ marginTop: 16 }}>
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Tool</th>
              <th>Detalhes</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e, i) => (
              <tr key={i}>
                <td className="mono">{e.ts}</td>
                <td>{e.actor}</td>
                <td>
                  <span className={`badge ${e.action === "provider_error" ? "error" : "muted"}`}>
                    {e.action}
                  </span>
                </td>
                <td>{e.tool ?? "—"}</td>
                <td className="mono" style={{ maxWidth: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {JSON.stringify(e.request ?? e.response ?? {})}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
