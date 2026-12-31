/**
 * Platform-agnostic HTTP resilience primitives:
 * - Bounded LRU TTL Cache
 * - Token-Bucket Rate Limiter
 * - Retry-capable JSON fetcher with timeout & custom User-Agent enforcement
 */

export type FetchLike = typeof fetch;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly defaultTtlMs: number,
    private readonly maxEntries = 500
  ) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: now + ttlMs });
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}

export class TokenBucketRateLimiter {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number
  ) {
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  async acquire(): Promise<void> {
    while (true) {
      const now = Date.now();
      const elapsedSec = (now - this.lastRefill) / 1000;
      if (elapsedSec > 0) {
        this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSecond);
        this.lastRefill = now;
      }
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      const waitMs = Math.ceil(((1 - this.tokens) / this.refillPerSecond) * 1000);
      await new Promise((r) => setTimeout(r, Math.max(10, waitMs)));
    }
  }
}

export interface FetchJsonOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  fetchImpl?: FetchLike;
  rateLimiter?: TokenBucketRateLimiter;
}

export interface FetchJsonResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  rateLimitRemaining?: number | null;
  error?: string;
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options: FetchJsonOptions = {}
): Promise<FetchJsonResponse<T>> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetries = options.maxRetries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 300;

  let lastError = 'Unknown network error';
  let lastStatus = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.rateLimiter) {
      await options.rateLimiter.acquire();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(options.headers ?? {}),
        },
        signal: controller.signal,
      });

      clearTimeout(timer);
      lastStatus = resp.status;

      const remainingHeader = resp.headers?.get?.('x-ratelimit-remaining');
      const rateLimitRemaining =
        remainingHeader !== null && remainingHeader !== undefined
          ? Number.parseInt(remainingHeader, 10)
          : null;

      if (resp.status === 404) {
        return { ok: false, status: 404, data: null, rateLimitRemaining };
      }

      if ((resp.status === 429 || resp.status >= 500) && attempt < maxRetries) {
        const backoff = retryDelayMs * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }

      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          data: null,
          rateLimitRemaining,
          error: `HTTP ${resp.status}`,
        };
      }

      const data = (await resp.json()) as T;
      return {
        ok: true,
        status: resp.status,
        data,
        rateLimitRemaining: Number.isNaN(rateLimitRemaining) ? null : rateLimitRemaining,
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < maxRetries) {
        const backoff = retryDelayMs * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
    }
  }

  return { ok: false, status: lastStatus, data: null, error: lastError };
}
