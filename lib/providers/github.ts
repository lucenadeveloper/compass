import { getEnv } from "../env";
import { memoize } from "../cache";
import { providerFetch } from "../ratelimit";
import { logAudit } from "../audit";
import type { IdentitySource, Seat, UsageWindow } from "@/types/domain";

const BASE = "https://api.github.com";

type RawSeat = {
  created_at: string;
  updated_at?: string;
  pending_cancellation_date?: string | null;
  last_activity_at?: string | null;
  last_activity_editor?: string | null;
  last_authenticated_at?: string | null;
  plan_type?: string;
  assignee: { login: string; id: number; type: string } | null;
};
type SeatsPage = {
  total_seats: number;
  seats: RawSeat[];
};

export type CopilotUserMetric = {
  user_id: number;
  user_login: string;
  code_acceptance_activity_count?: number;
  code_generation_activity_count?: number;
  totals_by_ide?: Array<{ ide: string; lines_added?: number; lines_suggested?: number }>;
  totals_by_language_feature?: Array<{ language: string; feature: string; lines_added?: number }>;
  totals_by_feature?: Array<{ feature: string; lines_added?: number }>;
  used_agent?: boolean;
  used_chat?: boolean;
  used_cli?: boolean;
};

type MetricsReport = {
  download_links?: string[];
  report_day?: string;
  report_start_day?: string;
  report_end_day?: string;
  message?: string;
};

function headers(): HeadersInit {
  const env = getEnv();
  if (!env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN not configured");
  return {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function getJson<T>(path: string): Promise<T> {
  const env = getEnv();
  const res = await providerFetch(
    "github",
    `${BASE}${path}`,
    { method: "GET", headers: headers(), timeoutMs: env.PROVIDER_TIMEOUT_MS },
  );
  if (!res.ok) {
    const body = await res.text();
    logAudit({
      actor: "system",
      action: "provider_error",
      tool: "github",
      response: { status: res.status, body },
      request: { path },
    });
    throw new Error(`GitHub ${path} ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

async function getRaw(url: string): Promise<Response> {
  const env = getEnv();
  return providerFetch("github", url, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: env.PROVIDER_TIMEOUT_MS,
  });
}

export async function listCopilotSeats(): Promise<RawSeat[]> {
  const env = getEnv();
  if (!env.GITHUB_ORG) throw new Error("GITHUB_ORG not configured");
  return memoize(`github:seats:${env.GITHUB_ORG}`, env.CACHE_TTL_SECONDS, async () => {
    const out: RawSeat[] = [];
    for (let page = 1; page <= 50; page++) {
      const res = await getJson<SeatsPage>(
        `/orgs/${env.GITHUB_ORG}/copilot/billing/seats?per_page=100&page=${page}`,
      );
      const seats = res.seats ?? [];
      out.push(...seats);
      if (seats.length < 100) break;
    }
    return out;
  });
}

export async function getCopilotUsersMetrics28d(): Promise<CopilotUserMetric[]> {
  const env = getEnv();
  if (!env.GITHUB_ORG) throw new Error("GITHUB_ORG not configured");
  return memoize(
    `github:metrics:users-28-day:${env.GITHUB_ORG}`,
    env.CACHE_TTL_REPORTS_SECONDS,
    async () => {
      const report = await getJson<MetricsReport>(
        `/orgs/${env.GITHUB_ORG}/copilot/metrics/reports/users-28-day/latest`,
      ).catch(() => ({}) as MetricsReport);
      const links = report.download_links ?? [];
      const all: CopilotUserMetric[] = [];
      for (const link of links) {
        const res = await getRaw(link);
        if (!res.ok) continue;
        const text = await res.text();
        const trimmed = text.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith("[")) {
          try {
            const arr = JSON.parse(trimmed) as CopilotUserMetric[];
            all.push(...arr);
          } catch {
            /* ignore */
          }
        } else {
          for (const line of trimmed.split("\n")) {
            try {
              all.push(JSON.parse(line) as CopilotUserMetric);
            } catch {
              /* ignore */
            }
          }
        }
      }
      return all;
    },
  );
}

export async function ping(): Promise<{
  ok: boolean;
  latencyMs: number;
  message?: string;
  rateLimitRemaining?: string | null;
}> {
  const env = getEnv();
  const start = Date.now();
  try {
    if (!env.GITHUB_ORG) throw new Error("GITHUB_ORG not configured");
    const res = await providerFetch(
      "github",
      `${BASE}/orgs/${env.GITHUB_ORG}/copilot/billing`,
      { method: "GET", headers: headers(), timeoutMs: env.PROVIDER_TIMEOUT_MS },
    );
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (!res.ok) {
      const body = await res.text();
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: `${res.status}: ${body}`,
        rateLimitRemaining: remaining,
      };
    }
    return { ok: true, latencyMs: Date.now() - start, rateLimitRemaining: remaining };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export function toIdentities(seats: RawSeat[]): IdentitySource[] {
  return seats
    .filter((s) => s.assignee)
    .map((s) => ({
      tool: "copilot",
      externalId: s.assignee!.login,
      displayName: s.assignee!.login,
      raw: s.assignee,
    }));
}

export function toSeats(seats: RawSeat[]): Map<string, Seat[]> {
  const out = new Map<string, Seat[]>();
  for (const s of seats) {
    if (!s.assignee) continue;
    out.set(s.assignee.login.toLowerCase(), [
      {
        tool: "copilot",
        active: !s.pending_cancellation_date,
        assignedAt: s.created_at,
        pendingCancellationDate: s.pending_cancellation_date ?? undefined,
        lastActivityAt: s.last_activity_at ?? undefined,
        lastActivityEditor: s.last_activity_editor ?? undefined,
        planType: s.plan_type,
        raw: s,
      },
    ]);
  }
  return out;
}

export function metricsToUsage(m: CopilotUserMetric): UsageWindow[] {
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 28);
  const baseDims = {
    feature: m.used_chat ? "chat" : m.used_cli ? "cli" : "completion",
  };
  const out: UsageWindow[] = [];
  out.push({
    tool: "copilot",
    windowStart: start.toISOString(),
    windowEnd: now.toISOString(),
    bucket: "1d",
    metrics: {
      suggestionsAccepted: m.code_acceptance_activity_count,
      suggestionsShown: m.code_generation_activity_count,
    },
    dimensions: baseDims,
  });
  return out;
}
