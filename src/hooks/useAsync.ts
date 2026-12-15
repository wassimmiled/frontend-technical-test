import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { toApiError, type ApiError } from '../lib/http'

// What a screen needs to render a request: data, a typed error, or loading.
interface State<T> {
  data?: T
  error?: ApiError
  loading: boolean
}

// Small bounded cache: a revisited screen renders instantly, and fresh entries skip the network entirely.
const MAX_CACHE_ENTRIES = 50
const FRESH_MS = 5000
const cache = new Map<string, { value: unknown; at: number }>()
const inflight = new Map<string, Promise<unknown>>()

/**
 * Inserts at the end (most recent) and evicts the oldest entry beyond the limit.
 *
 * @param key - Cache key.
 * @param value - The data to keep.
 */
const cacheSet = (key: string, value: unknown) => {
  cache.delete(key)
  cache.set(key, { value, at: Date.now() })
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string)
}
/**
 * Fresh = loaded less than FRESH_MS ago: shown as is, no new request.
 *
 * @param key - Cache key.
 * @returns True if the entry was stored less than FRESH_MS ago.
 */
const isFresh = (key: string) => Date.now() - (cache.get(key)?.at ?? 0) < FRESH_MS

/**
 * Lets late results (e.g. a message that finished sending after the user left the screen) still reach the cache.
 *
 * @param key - Cache key (nothing happens if it is not cached).
 * @param update - Receives the cached value and returns the new one.
 */
export function updateAsyncCache<T>(key: string, update: (prev: T | undefined) => T): void {
  if (!cache.has(key)) return // never create a partial entry for data that was never loaded
  cacheSet(key, update(cache.get(key)!.value as T))
}

/**
 * Test helper: forget everything.
 */
export const clearAsyncCache = () => {
  cache.clear()
  inflight.clear()
}

/**
 * One network call per key at a time, shared between prefetch and components.
 * Not tied to a component's AbortSignal: the result still warms the cache if the user navigates away.
 *
 * @param key - Cache key; one request per key at a time.
 * @param fn - Starts the request.
 * @returns The shared promise; its result is also stored in the cache.
 */
function dedupe<T>(key: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const existing = inflight.get(key)
  if (existing) return existing as Promise<T>
  const p = fn(new AbortController().signal)
    .then(v => {
      cacheSet(key, v)
      return v
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

/**
 * Warms the cache ahead of a navigation; errors are ignored (the real load will report them).
 *
 * @param key - Cache key.
 * @param fn - Starts the request.
 */
export function prefetch<T>(key: string, fn: (signal: AbortSignal) => Promise<T>): void {
  if (!isFresh(key)) dedupe(key, fn).catch(() => {})
}

/**
 * Runs a request for a component: instant render from the cache when possible (stale-while-revalidate), aborts on
 * unmount, and exposes reload() and setData() for optimistic updates.
 *
 * @param fn - Starts the request; receives an abort signal.
 * @param deps - The request restarts when these change.
 * @param cacheKey - Optional cache key (enables the cache and request sharing).
 * @returns `data`, `error`, `loading`, plus `reload()` and `setData()`.
 */
export function useAsync<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  deps: unknown[],
  cacheKey?: string
): State<T> & { reload: () => void; setData: Dispatch<SetStateAction<T | undefined>> } {
  const [state, setState] = useState<State<T>>(() =>
    cacheKey && cache.has(cacheKey) ? { data: cache.get(cacheKey)!.value as T, loading: false } : { loading: true }
  )
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const cached = cacheKey && cache.has(cacheKey) ? (cache.get(cacheKey)!.value as T) : undefined
    setState(cached !== undefined ? { data: cached, loading: false } : { loading: true })
    if (cached !== undefined && cacheKey && isFresh(cacheKey)) return
    ;(cacheKey ? dedupe(cacheKey, fn) : fn(controller.signal)).then(
      data => {
        if (controller.signal.aborted) return
        setState({ data, loading: false })
      },
      err => {
        if (controller.signal.aborted) return
        // Keep showing stale data if the background refresh fails.
        setState(s => (cached !== undefined ? { data: s.data, loading: false } : { error: toApiError(err), loading: false }))
      }
    )
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])

  // Self-heal: if the load failed, retry as soon as the browser reports the network is back.
  const failed = !!state.error
  useEffect(() => {
    if (!failed) return
    /**
     * Reloads (used when the browser comes back online).
     */
    const retry = () => setNonce(n => n + 1)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [failed])

  /**
   * Runs the request again.
   *
   * @returns Nothing; triggers a new request.
   */
  const reload = useCallback(() => setNonce(n => n + 1), [])
  const setData = useCallback<Dispatch<SetStateAction<T | undefined>>>(
    update =>
      setState(s => {
        const data = typeof update === 'function' ? (update as (p: T | undefined) => T | undefined)(s.data) : update
        if (cacheKey && data !== undefined) cacheSet(cacheKey, data)
        return { ...s, data }
      }),
    [cacheKey]
  )

  return { ...state, reload, setData }
}
