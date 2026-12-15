/**
 * Opt-in, dependency-free field monitoring: with NEXT_PUBLIC_TELEMETRY_URL unset nothing is sent. Only a metric or an
 * error message and the page path are reported (route ids at most): no message text, no user data.
 *
 * @param type - `vital` for a Web Vital, `error` for an error.
 * @param data - Fields to send with it.
 */
export function report(type: 'vital' | 'error', data: Record<string, string | number>) {
  const endpoint = process.env.NEXT_PUBLIC_TELEMETRY_URL
  if (!endpoint || typeof navigator === 'undefined' || !navigator.sendBeacon) return
  navigator.sendBeacon(endpoint, JSON.stringify({ type, page: location.pathname, ...data }))
}

/**
 * Sends an error's message only (cut to 200 characters), never its stack or data.
 *
 * @param error - Anything that was thrown or rejected.
 */
export const reportError = (error: unknown) => report('error', { message: String(error instanceof Error ? error.message : error).slice(0, 200) })

/**
 * Reports uncaught errors and rejected promises. Returns the function that removes the listeners.
 *
 * @returns A function that removes the listeners (usable as a React effect cleanup).
 */
export function installErrorReporting() {
  /**
   * Reports an uncaught error.
   *
   * @param e - The uncaught error event.
   */
  const onError = (e: ErrorEvent) => reportError(e.error ?? e.message)
  /**
   * Reports a rejected promise nobody handled.
   *
   * @param e - The unhandled rejection event.
   */
  const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
