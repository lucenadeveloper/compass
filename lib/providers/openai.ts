import { getEnv } from "../env";
import { memoize } from "../cache";
import { providerFetch } from "../ratelimit";
import { logAudit } from "../audit";
import type { IdentitySource, Seat, UsageWindow } from "@/types/domain";

const BASE = "https://api.openai.com";

type RawOrgUser = {
  object: "organization.user";
  id: string;
  name?: string;
  email: string;
  role: "owner" | "reader";
  added_at: number;
};
type RawProject = {
  object: "organization.project";
  id: string;
  name: string;
  created_at: number;
  archived_at?: number | null;
  status: string;
};
type UsagePage = {
  object: "page";
  data: Array<{
    object: "bucket";
    start_time: number;
    end_time: number;
    results: Array<{
      object: string;
      input_tokens?: number;
      output_tokens?: number;
      input_cached_tokens?: number;
      num_model_requests?: number;
      project_id?: string;
      user_id?: string;
      api_key_id?: string;
      model?: string;
    }>;
  }>;
  has_more: boolean;
  next_page?: string;
};
type CostsPage = {
  object: "page";
  data: Array<{
    start_time: number;
    end_time: number;
    results: Array<{
      object: string;
      amount: { value: number; currency: string };
      project_id?: string;
      organization_id?: string;
    }>;
  }>;
};

function headers(): HeadersInit {
  const env = getEnv();
  if (!env.OPENAI_ADMIN_KEY) throw new Error("OPENAI_ADMIN_KEY not configured");
  const h: Record<string, string> = {
    Authorization: `Bearer ${env.OPENAI_ADMIN_KEY}`,
    "content-type": "application/json",
  };
  if (env.OPENAI_ORG_ID) h["OpenAI-Organization"] = env.OPENAI_ORG_ID;
  return h;
}

async function getJson<T>(path: string): Promise<T> {
  const env = getEnv();
  const res = await providerFetch(
    "openai",
    `${BASE}${path}`,
    { method: "GET", headers: headers(), timeoutMs: env.PROVIDER_TIMEOUT_MS },
  );
  if (!res.ok) {
    const body = await res.text();
    logAudit({
      actor: "system",
      action: "provider_error",
      tool: "openai",
      response: { status: res.status, body },
      request: { path },
    });
    throw new Error(`OpenAI ${path} ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

async function listAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let after: string | undefined;
  for (let i = 0; i < 50; i++) {
    const sep = path.includes("?") ? "&" : "?";
    const url = after ? `${path}${sep}after=${encodeURIComponent(after)}` : path;
    const page = await getJson<{ data: T[]; has_more: boolean; last_id?: string }>(url);
    if (!Array.isArray(page.data)) break;
    out.push(...page.data);
    if (!page.has_more || !page.last_id) break;
    after = page.last_id;
  }
  return out;
}

export async function listOrgUsers(): Promise<RawOrgUser[]> {
  return memoize("openai:users", getEnv().CACHE_TTL_SECONDS, () =>
    listAll<RawOrgUser>("/v1/organization/users?limit=100"),
  );
}

export async function listProjects(): Promise<RawProject[]> {
  return memoize("openai:projects", getEnv().CACHE_TTL_SECONDS, () =>
    listAll<RawProject>("/v1/organization/projects?limit=100"),
  );
}

export async function getCompletionsUsage(opts: {
  startTime: number;
  endTime?: number;
  bucketWidth?: "1m" | "1h" | "1d";
  groupBy?: Array<"user_id" | "project_id" | "model" | "api_key_id">;
}): Promise<UsagePage> {
  const params = new URLSearchParams();
  params.set("start_time", String(opts.startTime));
  if (opts.endTime) params.set("end_time", String(opts.endTime));
  if (opts.bucketWidth) params.set("bucket_width", opts.bucketWidth);
  for (const g of opts.groupBy ?? ["user_id", "model"]) params.append("group_by[]", g);
  params.set("limit", "100");
  const cacheKey = `openai:usage:completions:${params.toString()}`;
  return memoize(cacheKey, getEnv().CACHE_TTL_REPORTS_SECONDS, () =>
    getJson<UsagePage>(`/v1/organization/usage/completions?${params.toString()}`),
  );
}

export async function getCosts(opts: { startTime: number; endTime?: number }): Promise<CostsPage> {
  const params = new URLSearchParams();
  params.set("start_time", String(opts.startTime));
  if (opts.endTime) params.set("end_time", String(opts.endTime));
  params.set("bucket_width", "1d");
  const cacheKey = `openai:costs:${params.toString()}`;
  return memoize(cacheKey, getEnv().CACHE_TTL_REPORTS_SECONDS, () =>
    getJson<CostsPage>(`/v1/organization/costs?${params.toString()}`),
  );
}

export async function ping(): Promise<{ ok: boolean; latencyMs: number; message?: string }> {
  const start = Date.now();
  try {
    await getJson("/v1/organization/users?limit=1");
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export function toIdentities(users: RawOrgUser[]): IdentitySource[] {
  return users.map((u) => ({
    tool: "openai-platform",
    externalId: u.id,
    email: u.email.toLowerCase(),
    displayName: u.name,
    role: u.role,
    raw: u,
  }));
}

export function toSeats(users: RawOrgUser[]): Map<string, Seat[]> {
  const out = new Map<string, Seat[]>();
  for (const u of users) {
    out.set(u.email.toLowerCase(), [
      {
        tool: "openai-platform",
        active: true,
        assignedAt: new Date(u.added_at * 1000).toISOString(),
        planType: u.role,
        raw: u,
      },
    ]);
  }
  return out;
}

export function usageToWindows(report: UsagePage): UsageWindow[] {
  const out: UsageWindow[] = [];
  for (const bucket of report.data) {
    for (const r of bucket.results) {
      out.push({
        tool: "openai-platform",
        windowStart: new Date(bucket.start_time * 1000).toISOString(),
        windowEnd: new Date(bucket.end_time * 1000).toISOString(),
        bucket: "1d",
        metrics: {
          inputTokens: r.input_tokens,
          outputTokens: r.output_tokens,
          cacheReadTokens: r.input_cached_tokens,
          requests: r.num_model_requests,
        },
        dimensions: {
          model: r.model,
          projectId: r.project_id,
          apiKeyId: r.api_key_id,
        },
      });
    }
  }
  return out;
}

export type UsageByUser = Map<string, UsageWindow[]>;

export function groupUsageByUser(report: UsagePage): UsageByUser {
  const map: UsageByUser = new Map();
  for (const bucket of report.data) {
    for (const r of bucket.results) {
      if (!r.user_id) continue;
      const arr = map.get(r.user_id) ?? [];
      arr.push({
        tool: "openai-platform",
        windowStart: new Date(bucket.start_time * 1000).toISOString(),
        windowEnd: new Date(bucket.end_time * 1000).toISOString(),
        bucket: "1d",
        metrics: {
          inputTokens: r.input_tokens,
          outputTokens: r.output_tokens,
          cacheReadTokens: r.input_cached_tokens,
          requests: r.num_model_requests,
        },
        dimensions: { model: r.model, projectId: r.project_id },
      });
      map.set(r.user_id, arr);
    }
  }
  return map;
}
