import type { ProviderId } from "./env";

type Bucket = { tokens: number; capacity: number; refillPerSec: number; updatedAt: number };

const buckets: Record<ProviderId, Bucket> = {
  anthropic: { tokens: 50, capacity: 50, refillPerSec: 50 / 60, updatedAt: Date.now() },
  openai: { tokens: 60, capacity: 60, refillPerSec: 60 / 60, updatedAt: Date.now() },
  github: { tokens: 60, capacity: 60, refillPerSec: 60 / 60, updatedAt: Date.now() },
};

function take(bucket: Bucket): number {
  const now = Date.now();
  const elapsedSec = (now - bucket.updatedAt) / 1000;
  bucket.tokens = Math.min(bucket.capacity, bucket.tokens + elapsedSec * bucket.refillPerSec);
  bucket.updatedAt = now;
  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return 0;
  }
  const need = 1 - bucket.tokens;
  return Math.ceil((need / bucket.refillPerSec) * 1000);
}

async function waitForToken(provider: ProviderId): Promise<void> {
  const wait = take(buckets[provider]);
  if (wait > 0) {
    await new Promise((r) => setTimeout(r, wait));
  }
}

export type FetchOptions = RequestInit & { timeoutMs?: number };

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

export async function providerFetch(
  provider: ProviderId,
  url: string,
  init: FetchOptions = {},
  maxRetries = 5,
): Promise<Response> {
  const { timeoutMs = 15000, ...rest } = init;
  let attempt = 0;
  let lastErr: unknown;

  while (attempt <= maxRetries) {
    await waitForToken(provider);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...rest, signal: ctrl.signal });
      clearTimeout(timer);

      if (res.ok || (!RETRYABLE_STATUS.has(res.status) && res.status !== 429)) {
        return res;
      }

      const retryAfter = res.headers.get("retry-after");
      const backoffMs = retryAfter
        ? Number(retryAfter) * 1000
        : Math.min(5000, 200 * Math.pow(2, attempt));
      await new Promise((r) => setTimeout(r, backoffMs));
      attempt++;
      continue;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const backoffMs = Math.min(5000, 200 * Math.pow(2, attempt));
      await new Promise((r) => setTimeout(r, backoffMs));
      attempt++;
    }
  }

  throw new Error(
    `providerFetch(${provider}) gave up after ${maxRetries} retries: ${
      lastErr instanceof Error ? lastErr.message : String(lastErr)
    }`,
  );
}
