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

/**
 * The only error type the data layer throws. `retryable` marks failures worth trying again.
 *
 * @param kind - What went wrong (see ApiErrorKind).
 * @param status - HTTP status, when there is one.
 * @param retryAfterMs - Delay requested by the server (Retry-After), when there is one.
 */
export class ApiError extends Error {
  constructor(public kind: ApiErrorKind, public status?: number, public retryAfterMs?: number) {
    super(`API error: ${kind}${status ? ` (${status})` : ''}`)
    this.name = 'ApiError'
  }

  get retryable(): boolean {
    return this.kind === 'network' || this.kind === 'timeout' || this.kind === 'server' || this.kind === 'rate-limited'
  }
}

/**
 * Anything thrown becomes an ApiError (unknown errors are treated as network problems).
 *
 * @param err - Anything that was thrown.
 * @returns The same error if it is an ApiError, otherwise a `network` ApiError.
 */
export const toApiError = (err: unknown): ApiError =>
  err instanceof ApiError ? err : new ApiError('network')

// Circuit breaker: after repeated failures, fail fast for a cooldown instead of hammering a struggling backend
// (with millions of clients, naive retries turn an incident into an outage). After the cooldown the next request is a trial.
let consecutiveFailures = 0
let openUntil = 0
/**
 * Time left before the circuit breaker closes.
 *
 * @returns Milliseconds until the circuit breaker lets requests through again (0 if closed).
 */
export const getBreakerRemainingMs = () => Math.max(0, openUntil - Date.now())
/**
 * Closes the circuit breaker (tests call it before each test).
 */
export const resetCircuitBreaker = () => {
  consecutiveFailures = 0
  openUntil = 0
}
/**
 * Only failures that say the backend is unhealthy count (a 4xx or 404 is the caller's problem).
 *
 * @param err - The failure.
 * @returns True if it counts towards opening the breaker.
 */
const breakerCounts = (err: ApiError) => err.kind === 'network' || err.kind === 'timeout' || err.kind === 'server'

/**
 * Waits, but stops at once if the caller aborts.
 *
 * @param ms - Duration in milliseconds.
 * @param signal - Optional abort signal.
 * @returns A promise that resolves after `ms`, or rejects with an AbortError if aborted.
 */
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(id)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })

/**
 * Exponential backoff with jitter so clients don't retry in lockstep.
 *
 * @param i - Zero-based retry number.
 * @returns The delay in milliseconds, between 0.5x and 1.5x of 300 * 2^i.
 */
const backoff = (i: number) => 300 * 2 ** i * (0.5 + Math.random())

interface EarlyEntry {
  at: number
  promise: Promise<Response>
}

/**
 * Responses prefetched by public/early-fetch.js while the JS was still loading. Single use, and only fresh ones.
 *
 * @param path - API path.
 * @returns The pending early response for that path (consumed), or undefined if none or too old.
 */
function takeEarlyFetch(path: string): Promise<Response> | undefined {
  if (typeof window === 'undefined') return undefined
  const stash = (window as unknown as { __earlyFetch?: Record<string, EarlyEntry> }).__earlyFetch
  const entry = stash?.[path]
  if (!stash || !entry) return undefined
  delete stash[path]
  return Date.now() - entry.at < 10_000 ? entry.promise : undefined
}

/**
 * Turns an HTTP status into the matching ApiError (nothing happens on success).
 *
 * @param res - The HTTP response.
 * @throws ApiError matching its status (not-found, rate-limited, server, client); returns normally on success.
 */
function assertOk(res: Response): void {
  if (res.status === 404) throw new ApiError('not-found', 404)
  if (res.status === 429) {
    const seconds = Number(res.headers?.get?.('Retry-After'))
    throw new ApiError('rate-limited', 429, Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : undefined)
  }
  if (res.status >= 500) throw new ApiError('server', res.status)
  if (!res.ok) throw new ApiError('client', res.status)
}

/**
 * Reads the body as JSON, refusing oversized or malformed ones.
 *
 * @param res - A successful HTTP response.
 * @returns The parsed JSON body.
 * @throws ApiError `invalid-response` if the body is too large or not JSON.
 */
async function readJson(res: Response): Promise<unknown> {
  try {
    const text = await res.text()
    if (text.length > MAX_RESPONSE_CHARS) throw new ApiError('invalid-response', res.status)
    return JSON.parse(text)
  } catch (err) {
    throw err instanceof ApiError ? err : new ApiError('invalid-response', res.status)
  }
}

/**
 * One request: breaker check, 8 s timeout, early-fetch pickup, status check, JSON, breaker bookkeeping.
 *
 * @param path - API path.
 * @param init - Request options (method, headers, body).
 * @param signal - Optional abort signal from the caller.
 * @returns The parsed JSON body.
 * @throws ApiError on any failure.
 */
async function attempt(path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
  if (Date.now() < openUntil) throw new ApiError('unavailable', 503)

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, TIMEOUT_MS)
  /**
   * Aborting the caller's signal aborts this request too.
   */
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)

  try {
    /**
     * The network request itself.
     *
     * @returns The pending fetch of the real request.
     */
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

/**
 * Public entry point of the transport. Only idempotent GETs are retried automatically. POSTs are never auto-retried; the caller retries with the same
 * idempotency key (clientId), which the server uses to de-duplicate.
 *
 * @param path - API path (appended to API_URL).
 * @param options.method - `GET` (default) or `POST`.
 * @param options.body - Sent as JSON when present.
 * @param options.signal - Optional abort signal.
 * @returns The parsed JSON body.
 * @throws ApiError once the retries are used up or the failure is not retryable.
 */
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
