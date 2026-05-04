import { z } from "zod";

const schema = z.object({
  APP_PUBLIC_BASE_URL: z.string().url().default("http://localhost:3000"),

  ANTHROPIC_ADMIN_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_VERSION: z.string().default("2023-06-01"),

  OPENAI_ADMIN_KEY: z.string().min(1).optional(),
  OPENAI_ORG_ID: z.string().optional(),

  OPENAI_COMPLIANCE_API_KEY: z.string().optional(),
  OPENAI_WORKSPACE_ID: z.string().optional(),

  GITHUB_TOKEN: z.string().min(1).optional(),
  GITHUB_ORG: z.string().optional(),

  LOGIN_EMAIL_MAP_PATH: z.string().default("./data/identity-map.yaml"),
  AUDIT_LOG_PATH: z.string().default("./data/audit.jsonl"),

  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(120),
  CACHE_TTL_REPORTS_SECONDS: z.coerce.number().int().positive().default(600),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),

  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export type ProviderId = "anthropic" | "openai" | "github";

export function providerEnabled(env: Env, provider: ProviderId): boolean {
  switch (provider) {
    case "anthropic":
      return Boolean(env.ANTHROPIC_ADMIN_KEY);
    case "openai":
      return Boolean(env.OPENAI_ADMIN_KEY);
    case "github":
      return Boolean(env.GITHUB_TOKEN && env.GITHUB_ORG);
  }
}
