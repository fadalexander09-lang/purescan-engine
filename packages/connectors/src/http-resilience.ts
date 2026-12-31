export type FetchLike = typeof fetch;

function positive(n: number, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isFinite(n) || n <= 0 || n > max) throw new RangeError('Invalid positive bound');
}

export function trustedBase(defaultUrl: string, override?: string, testFetch?: FetchLike): string {
  const url = new URL(override ?? defaultUrl);
  const localMock = testFetch && testFetch !== globalThis.fetch && process.env.NODE_ENV !== 'production'
    && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    && ['http:', 'https:'].includes(url.protocol);
  if ((!localMock && url.origin !== new URL(defaultUrl).origin) ||
      url.username || url.password || url.search || url.hash) throw new Error('Untrusted connector base URL');
  return url.href.replace(/\/$/, '');
}

export function encodeSegment(value: string) {
  if (!value || value === '.' || value === '..' || value.length > 512) throw new Error('Invalid path segment');
  return encodeURIComponent(value);
}

export async function mapBounded<T, R>(values: T[], limit: number, fn: (value: T) => Promise<R>): Promise<R[]> {
  positive(limit);
  if (!Number.isInteger(limit)) throw new RangeError('Invalid concurrency');
  const result: R[] = [];
  let next = 0;
  async function worker() {
    while (next < values.length) {
      const i = next++;
      result[i] = await fn(values[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));
  return result;
}

export class TtlCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number; bytes: number }>();
  private bytes = 0;
  constructor(
    private readonly defaultTtlMs: number,
    private readonly maxEntries = 500,
    private readonly maxBytes = 8 * 1024 * 1024
  ) {
    for (const n of [defaultTtlMs, maxEntries, maxBytes]) positive(n);
    if (!Number.isInteger(maxEntries) || !Number.isInteger(maxBytes)) throw new RangeError('Invalid cache bounds');
  }

  private remove(key: string) {
    const entry = this.store.get(key);
    if (entry) this.bytes -= entry.bytes;
    this.store.delete(key);
  }

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now >= entry.expiresAt) {
      this.remove(key);
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    positive(ttlMs);
    const bytes = new TextEncoder().encode(JSON.stringify([key, value])).length;
    this.remove(key);
    if (bytes > this.maxBytes) return;
    while (this.store.size >= this.maxEntries || this.bytes + bytes > this.maxBytes) {
      this.remove(this.store.keys().next().value!);
    }
    this.store.set(key, { value, expiresAt: now + ttlMs, bytes });
    this.bytes += bytes;
  }

  get size() { return this.store.size; }
  clear() {
    this.store.clear();
    this.bytes = 0;
  }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// A rolling window prevents a full bucket and its refills from bursting together.
export class TokenBucketRateLimiter {
  private readonly grants: number[] = [];
  private readonly windowMs: number;
  constructor(private readonly capacity: number, refillPerSecond: number, private readonly parent?: TokenBucketRateLimiter) {
    positive(capacity);
    positive(refillPerSecond);
    if (!Number.isInteger(capacity)) throw new RangeError('Invalid bucket capacity');
    this.windowMs = 1000 * capacity / refillPerSecond;
    positive(this.windowMs, 2 ** 31 - 1);
  }

  acquire(deadline = Infinity): Promise<void> {
    return this.dispatch(() => undefined, deadline);
  }

  async dispatch<T>(start: () => T, deadline: number): Promise<T> {
    while (true) {
      const now = Date.now();
      if (now >= deadline) throw new Error('Rate limit deadline exceeded');
      while (this.grants.length && now - this.grants[0]! >= this.windowMs) this.grants.shift();
      if (this.grants.length < this.capacity) {
        // Start synchronously within the slot, recording the dispatch time before yielding.
        const result = this.parent ? this.parent.dispatch(start, deadline) : start();
        this.grants.push(Date.now());
        return await result;
      }
      const ready = this.grants[0]! + this.windowMs;
      if (ready >= deadline) throw new Error('Rate limit deadline exceeded');
      await sleep(Math.ceil(ready - now));
    }
  }
}

export interface FetchJsonOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  totalTimeoutMs?: number;
  maxResponseBytes?: number;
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

async function readJson<T>(response: Response, limit: number, signal: AbortSignal): Promise<T> {
  if (Number(response.headers.get('content-length')) > limit) throw new RangeError('Response too large');
  const reader = response.body?.getReader();
  if (!reader) throw new SyntaxError('Missing response body');
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new RangeError('Response too large');
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as T;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

function retryAfter(header: string | null) {
  if (!header) return 0;
  if (/^\d+$/.test(header)) return Number(header) * 1000;
  const time = Date.parse(header);
  return Number.isFinite(time) ? Math.max(0, time - Date.now()) : 0;
}

export async function fetchJsonWithRetry<T>(
  url: string, options: FetchJsonOptions = {}
): Promise<FetchJsonResponse<T>> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeout = options.timeoutMs ?? 8000;
  const total = options.totalTimeoutMs ?? 25000;
  const retries = options.maxRetries ?? 2;
  const delay = options.retryDelayMs ?? 300;
  const limit = options.maxResponseBytes ?? 2 * 1024 * 1024;
  positive(timeout, 2 ** 31 - 1);
  positive(total, 2 ** 31 - 1);
  positive(limit);
  if (!Number.isInteger(retries) || retries < 0 || retries > 10 ||
      !Number.isFinite(delay) || delay < 0) throw new RangeError('Invalid retry settings');

  const deadline = Date.now() + total;
  let status = 0;
  let error = 'Request deadline exceeded';
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (Date.now() >= deadline) break;
    const controller = new AbortController();
    let response: Response | undefined;
    let wait = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    status = 0;
    try {
      let expired: Promise<never>;
      const start = () => {
        const budget = Math.min(timeout, deadline - Date.now());
        expired = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Timeout'));
            controller.abort();
          }, budget);
        });
        return Promise.race([fetchImpl(url, {
          method: 'GET', redirect: 'error', signal: controller.signal,
          headers: { Accept: 'application/json', ...options.headers },
        }), expired]);
      };
      response = await (options.rateLimiter ? options.rateLimiter.dispatch(start, deadline) : start());
      status = response.status;
      const quota = Number.parseInt(response.headers.get('x-ratelimit-remaining') ?? '', 10);
      const rateLimitRemaining = Number.isFinite(quota) ? quota : null;
      if (response.ok) {
        const data = await Promise.race([readJson<T>(response, limit, controller.signal), expired!]);
        return { ok: true, status, data, rateLimitRemaining };
      }
      error = 'HTTP ' + status;
      if ((status !== 429 && status < 500) || attempt === retries) {
        return { ok: false, status, data: null, rateLimitRemaining, error };
      }
      wait = retryAfter(response.headers.get('retry-after'));
    } catch (err) {
      if (!timer) break;
      if (err instanceof RangeError || err instanceof SyntaxError) {
        return { ok: false, status, data: null, error: 'Invalid or oversized JSON response' };
      }
      error = controller.signal.aborted ? 'Request timed out' : 'Network error';
    } finally {
      clearTimeout(timer);
      controller.abort();
      if (response?.body && !response.body.locked) void response.body.cancel().catch(() => {});
    }
    const backoff = Math.max(wait, delay * 2 ** attempt) + Math.random() * Math.min(100, delay);
    if (attempt === retries || Date.now() + backoff >= deadline) break;
    await sleep(Math.ceil(backoff));
  }
  return { ok: false, status, data: null, error };
}
