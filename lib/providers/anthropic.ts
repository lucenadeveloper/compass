import { getEnv } from "../env";
import { memoize } from "../cache";
import { providerFetch } from "../ratelimit";
import { logAudit } from "../audit";
import type { IdentitySource, Seat, UsageWindow } from "@/types/domain";

const BASE = "https://api.anthropic.com";

type RawUser = {
  id: string;
  type: "user";
  email: string;
  name?: string;
  role: string;
  added_at: string;
};
type RawWorkspace = {
  id: string;
  type: "workspace";
  name: string;
  created_at: string;
  archived_at?: string | null;
  display_color?: string;
};
type RawApiKey = {
  id: string;
  type: "api_key";
  name: string;
  workspace_id?: string | null;
  created_at: string;
  created_by?: { id: string; type: string };
  partial_key_hint?: string;
  status: "active" | "inactive" | "archived";
};
type UsageReportPage = {
  data: Array<{
    starting_at: string;
    ending_at: string;
    results: Array<{
      account_id?: string;
      api_key_id?: string;
      workspace_id?: string;
      model?: string;
      service_tier?: string;
      uncached_input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
      server_tool_use?: { web_search_requests?: number };
    }>;
  }>;
  has_more: boolean;
  next_page?: string;
};

function headers(): HeadersInit {
  const env = getEnv();
  if (!env.ANTHROPIC_ADMIN_KEY) throw new Error("ANTHROPIC_ADMIN_KEY not configured");
  return {
    "x-api-key": env.ANTHROPIC_ADMIN_KEY,
    "anthropic-version": env.ANTHROPIC_API_VERSION,
    "content-type": "application/json",
  };
}

async function getJson<T>(path: string): Promise<T> {
  const env = getEnv();
  const res = await providerFetch(
    "anthropic",
    `${BASE}${path}`,
    { method: "GET", headers: headers(), timeoutMs: env.PROVIDER_TIMEOUT_MS },
  );
  if (!res.ok) {
    const body = await res.text();
    logAudit({
      actor: "system",
      action: "provider_error",
      tool: "anthropic",
      response: { status: res.status, body },
      request: { path },
    });
    throw new Error(`Anthropic ${path} ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

async function listAll<T>(path: string, dataKey = "data"): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const sep = path.includes("?") ? "&" : "?";
    const url = cursor ? `${path}${sep}after_id=${encodeURIComponent(cursor)}` : path;
    const page = await getJson<{ data: T[]; has_more: boolean; last_id?: string }>(url);
    const data = (page as Record<string, unknown>)[dataKey] as T[] | undefined;
    if (!Array.isArray(data)) break;
    out.push(...data);
    if (!page.has_more || !page.last_id) break;
    cursor = page.last_id;
  }
  return out;
}

export async function listOrgUsers(): Promise<RawUser[]> {
  return memoize("anthropic:users", getEnv().CACHE_TTL_SECONDS, () =>
    listAll<RawUser>("/v1/organizations/users?limit=100"),
  );
}

export async function listWorkspaces(): Promise<RawWorkspace[]> {
  return memoize("anthropic:workspaces", getEnv().CACHE_TTL_SECONDS, () =>
    listAll<RawWorkspace>("/v1/organizations/workspaces?limit=100"),
  );
}

export async function listApiKeys(): Promise<RawApiKey[]> {
  return memoize("anthropic:api_keys", getEnv().CACHE_TTL_SECONDS, () =>
    listAll<RawApiKey>("/v1/organizations/api_keys?limit=100&status=active"),
  );
}

export async function getMessagesUsage(opts: {
  startsAt: string;
  endsAt?: string;
  bucketWidth?: "1m" | "1h" | "1d";
  groupBy?: Array<"workspace_id" | "api_key_id" | "model" | "account_id">;
}) {
  const params = new URLSearchParams();
  params.set("starting_at", opts.startsAt);
  if (opts.endsAt) params.set("ending_at", opts.endsAt);
  if (opts.bucketWidth) params.set("bucket_width", opts.bucketWidth);
  for (const g of opts.groupBy ?? ["workspace_id", "model"]) {
    params.append("group_by[]", g);
  }
  const cacheKey = `anthropic:usage:${params.toString()}`;
  return memoize(cacheKey, getEnv().CACHE_TTL_REPORTS_SECONDS, () =>
    getJson<UsageReportPage>(`/v1/organizations/usage_report/messages?${params.toString()}`),
  );
}

export async function ping(): Promise<{ ok: boolean; latencyMs: number; message?: string }> {
  const start = Date.now();
  try {
    await getJson("/v1/organizations/me");
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export function toIdentities(users: RawUser[]): IdentitySource[] {
  return users.map((u) => ({
    tool: "claude",
    externalId: u.id,
    email: u.email.toLowerCase(),
    displayName: u.name,
    role: u.role,
    raw: u,
  }));
}

export function toSeats(users: RawUser[], _workspaces: RawWorkspace[]): Map<string, Seat[]> {
  const out = new Map<string, Seat[]>();
  for (const u of users) {
    out.set(u.email.toLowerCase(), [
      {
        tool: "claude",
        active: true,
        assignedAt: u.added_at,
        planType: u.role,
        raw: u,
      },
    ]);
  }
  return out;
}

export function usageToWindows(report: UsageReportPage): UsageWindow[] {
  const out: UsageWindow[] = [];
  for (const bucket of report.data) {
    for (const r of bucket.results) {
      out.push({
        tool: "claude",
        windowStart: bucket.starting_at,
        windowEnd: bucket.ending_at,
        bucket: "1d",
        metrics: {
          inputTokens: r.uncached_input_tokens,
          outputTokens: r.output_tokens,
          cacheReadTokens: r.cache_read_input_tokens,
          cacheCreateTokens: r.cache_creation_input_tokens,
        },
        dimensions: {
          model: r.model,
          workspaceId: r.workspace_id,
          apiKeyId: r.api_key_id,
        },
      });
    }
  }
  return out;
}
