export type ToolId = "copilot" | "claude" | "openai-platform" | "openai-chatgpt";

export type ProviderHealth = {
  provider: ToolId | "all";
  ok: boolean;
  latencyMs?: number;
  rateLimitRemaining?: string | null;
  message?: string;
};

export type IdentitySource = {
  tool: ToolId;
  externalId: string;
  email?: string;
  displayName?: string;
  role?: string;
  raw?: unknown;
};

export type Seat = {
  tool: ToolId;
  active: boolean;
  assignedAt?: string;
  pendingCancellationDate?: string;
  lastActivityAt?: string;
  lastActivityEditor?: string;
  workspaceOrProject?: string;
  planType?: string;
  raw?: unknown;
};

export type UsageBucket = "1m" | "1h" | "1d";

export type UsageMetrics = {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheCreateTokens?: number;
  requests?: number;
  suggestionsAccepted?: number;
  suggestionsShown?: number;
  chatInteractions?: number;
  cliPrompts?: number;
  estimatedCostUSD?: number;
};

export type UsageWindow = {
  tool: ToolId;
  windowStart: string;
  windowEnd: string;
  bucket: UsageBucket;
  metrics: UsageMetrics;
  dimensions?: {
    model?: string;
    workspaceId?: string;
    projectId?: string;
    apiKeyId?: string;
    editor?: string;
    language?: string;
    feature?: string;
  };
};

export type Developer = {
  key: string;
  email?: string;
  displayName?: string;
  identities: Partial<Record<ToolId, IdentitySource>>;
  seats: Seat[];
  usage: UsageWindow[];
  unresolved: boolean;
  unresolvedReason?: string;
};
