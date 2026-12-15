/**
 * Token bucket: allows short bursts but caps the sustained rate. Pure (clock injected) so it is easy to test.
 *
 * @param options.capacity - Burst size (tokens available at rest).
 * @param options.refillPerSecond - Sustained rate.
 * @param options.now - Clock in milliseconds (injectable for tests).
 * @returns An object whose `tryTake()` returns `{ ok: true }` or `{ ok: false, retryAfterMs }`.
 */
export function createRateLimiter({ capacity, refillPerSecond, now = Date.now }: { capacity: number; refillPerSecond: number; now?: () => number }) {
  let tokens = capacity
  let last = now()

  return {
    tryTake(): { ok: true } | { ok: false; retryAfterMs: number } {
      const t = now()
      tokens = Math.min(capacity, tokens + ((t - last) / 1000) * refillPerSecond)
      last = t
      if (tokens >= 1) {
        tokens -= 1
        return { ok: true }
      }
      return { ok: false, retryAfterMs: Math.ceil(((1 - tokens) / refillPerSecond) * 1000) }
    },
  }
}
