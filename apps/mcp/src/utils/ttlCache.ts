/**
 * Tiny in-process TTL cache for read-only backend lookups.
 *
 * Rules this enforces, because a cache is the easiest way to reintroduce the
 * exact bug this project spent its time removing:
 *
 *  1. Only SUCCESSFUL results are cached. An error is never stored, so an
 *     outage cannot be served back as a cached answer.
 *  2. A cached value is never served past its TTL. There is no
 *     stale-while-revalidate here — serving a stale menu means quoting a price
 *     for something that sold out, which is worse than a moment of latency.
 *  3. Concurrent misses share one in-flight request rather than stampeding the
 *     backend. Three tool calls arriving together used to mean three identical
 *     /menu fetches.
 *
 * In-process, not Redis, deliberately: the values are small, the TTLs are
 * seconds, and a second cache tier would be another thing that can disagree
 * with the source of truth.
 */

interface Entry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache {
  private store = new Map<string, Entry<unknown>>();
  private inflight = new Map<string, Promise<unknown>>();
  private hits = 0;
  private misses = 0;

  constructor(private readonly defaultTtlMs: number) {}

  /**
   * Returns the cached value, or runs `loader` and caches its result.
   *
   * If `loader` throws, nothing is cached and the error propagates — callers
   * such as getLiveMenu() rely on distinguishing BACKEND_UNAVAILABLE from an
   * empty result, and a cache that swallowed that would break the distinction.
   */
  async get<T>(key: string, loader: () => Promise<T>, ttlMs = this.defaultTtlMs): Promise<T> {
    const now = Date.now();
    const hit = this.store.get(key) as Entry<T> | undefined;

    if (hit && hit.expiresAt > now) {
      this.hits++;
      return hit.value;
    }

    // Collapse concurrent misses onto one request.
    const existing = this.inflight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    this.misses++;
    const promise = loader()
      .then((value) => {
        this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  /** Drops a key so the next read goes to the backend. */
  invalidate(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  stats() {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: total === 0 ? 0 : Math.round((this.hits / total) * 100) / 100,
      size: this.store.size,
    };
  }
}
