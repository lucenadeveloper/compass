import { promises as fs } from "node:fs";
import { dirname } from "node:path";
import { getEnv } from "./env";

export type AuditAction =
  | "view"
  | "provider_error"
  | "provider_throttle"
  | "add_seat"
  | "remove_seat"
  | "invite_user"
  | "remove_user"
  | "rotate_key_status";

export type AuditEvent = {
  ts: string;
  actor: string;
  action: AuditAction;
  tool?: "anthropic" | "openai" | "github" | "compass";
  target?: { kind: string; id?: string; email?: string; login?: string };
  request?: Record<string, unknown>;
  response?: { status: number; body?: unknown };
  error?: string;
};

let writing: Promise<void> = Promise.resolve();

async function ensureFile(path: string) {
  await fs.mkdir(dirname(path), { recursive: true });
  await fs.appendFile(path, "");
}

export function logAudit(event: Omit<AuditEvent, "ts">): void {
  const env = getEnv();
  const full: AuditEvent = { ts: new Date().toISOString(), ...event };
  const line = JSON.stringify(full) + "\n";
  writing = writing
    .then(() => ensureFile(env.AUDIT_LOG_PATH))
    .then(() => fs.appendFile(env.AUDIT_LOG_PATH, line))
    .catch((err) => {
      console.error("[audit] write failed", err);
    });
}

export async function readAudit(limit = 200): Promise<AuditEvent[]> {
  const env = getEnv();
  try {
    const content = await fs.readFile(env.AUDIT_LOG_PATH, "utf8");
    const lines = content.split("\n").filter(Boolean);
    const start = Math.max(0, lines.length - limit);
    return lines
      .slice(start)
      .map((l) => {
        try {
          return JSON.parse(l) as AuditEvent;
        } catch {
          return null;
        }
      })
      .filter((e): e is AuditEvent => e !== null)
      .reverse();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}
