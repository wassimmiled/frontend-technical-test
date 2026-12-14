// HTTP transport: the only place that calls fetch. Timeouts, error classification, retries with backoff,
// a circuit breaker, early-fetch pickup. Knows nothing about conversations or messages (see api.ts).
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3005'
const TIMEOUT_MS = 8000
const MAX_GET_RETRIES = 2
const MAX_RETRY_AFTER_MS = 5000
const MAX_RESPONSE_CHARS = 2_000_000
const BREAKER_THRESHOLD = 5
const BREAKER_COOLDOWN_MS = 10_000

// What went wrong, in terms the UI can act on (it picks the screen and the wording from this).
export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'server'
  | 'rate-limited'
  | 'unavailable'
  | 'client'
  | 'not-found'
  | 'invalid-response'

// The only error type the data layer throws. `retryable` marks failures worth trying again.
export class ApiError extends Error {
  constructor(public kind: ApiErrorKind, public status?: number, public retryAfterMs?: number) {
    super(`API error: ${kind}${status ? ` (${status})` : ''}`)
    this.name = 'ApiError'
  }

  get retryable(): boolean {
    return this.kind === 'network' || this.kind === 'timeout' || this.kind === 'server' || this.kind === 'rate-limited'
  }
}

// Anything thrown becomes an ApiError (unknown errors are treated as network problems).
export const toApiError = (err: unknown): ApiError =>
  err instanceof ApiError ? err : new ApiError('network')

// Circuit breaker: after repeated failures, fail fast for a cooldown instead of hammering a struggling backend
// (with millions of clients, naive retries turn an incident into an outage). After the cooldown the next request is a trial.
let consecutiveFailures = 0
let openUntil = 0
export const getBreakerRemainingMs = () => Math.max(0, openUntil - Date.now())
export const resetCircuitBreaker = () => {
  consecutiveFailures = 0
  openUntil = 0
}
// Only failures that say the backend is unhealthy count (a 4xx or 404 is the caller's problem).
const breakerCounts = (err: ApiError) => err.kind === 'network' || err.kind === 'timeout' || err.kind === 'server'

// Waits, but stops at once if the caller aborts.
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(id)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })

// Exponential backoff with jitter so clients don't retry in lockstep.
const backoff = (i: number) => 300 * 2 ** i * (0.5 + Math.random())

interface EarlyEntry {
  at: number
  promise: Promise<Response>
}

// Responses prefetched by public/early-fetch.js while the JS was still loading. Single use, and only fresh ones.
function takeEarlyFetch(path: string): Promise<Response> | undefined {
  if (typeof window === 'undefined') return undefined
  const stash = (window as unknown as { __earlyFetch?: Record<string, EarlyEntry> }).__earlyFetch
  const entry = stash?.[path]
  if (!stash || !entry) return undefined
  delete stash[path]
  return Date.now() - entry.at < 10_000 ? entry.promise : undefined
}

// Turns an HTTP status into the matching ApiError (nothing happens on success).
function assertOk(res: Response): void {
  if (res.status === 404) throw new ApiError('not-found', 404)
  if (res.status === 429) {
    const seconds = Number(res.headers?.get?.('Retry-After'))
    throw new ApiError('rate-limited', 429, Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : undefined)
  }
  if (res.status >= 500) throw new ApiError('server', res.status)
  if (!res.ok) throw new ApiError('client', res.status)
}

// Reads the body as JSON, refusing oversized or malformed ones.
async function readJson(res: Response): Promise<unknown> {
  try {
    const text = await res.text()
    if (text.length > MAX_RESPONSE_CHARS) throw new ApiError('invalid-response', res.status)
    return JSON.parse(text)
  } catch (err) {
    throw err instanceof ApiError ? err : new ApiError('invalid-response', res.status)
  }
}

// One request: breaker check, 8 s timeout, early-fetch pickup, status check, JSON, breaker bookkeeping.
async function attempt(path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
  if (Date.now() < openUntil) throw new ApiError('unavailable', 503)

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, TIMEOUT_MS)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)

  try {
    const live = () => fetch(`${API_URL}${path}`, { ...init, signal: controller.signal })
    const early = init.method === 'GET' ? takeEarlyFetch(path) : undefined
    const res = await (early ? early.catch(live) : live())
    assertOk(res)
    const data = await readJson(res)
    consecutiveFailures = 0
    return data
  } catch (err) {
    if (signal?.aborted) throw err
    const apiErr = err instanceof ApiError ? err : new ApiError(timedOut ? 'timeout' : 'network')
    if (breakerCounts(apiErr) && ++consecutiveFailures >= BREAKER_THRESHOLD) openUntil = Date.now() + BREAKER_COOLDOWN_MS
    throw apiErr
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

// Public entry point of the transport. Only idempotent GETs are retried automatically. POSTs are never auto-retried; the caller retries with the same
// idempotency key (clientId), which the server uses to de-duplicate.
export async function request(
  path: string,
  { method = 'GET', body, signal }: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {}
): Promise<unknown> {
  const init: RequestInit = {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }
  const retries = method === 'GET' ? MAX_GET_RETRIES : 0
  for (let i = 0; ; i++) {
    try {
      return await attempt(path, init, signal)
    } catch (err) {
      if (i >= retries || !(err instanceof ApiError) || !err.retryable) throw err
      await sleep(err.retryAfterMs ?? backoff(i), signal)
    }
  }
}
