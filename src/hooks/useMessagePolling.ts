import { useEffect, useRef } from 'react'
import { getMessages } from '../lib/api'
import type { Message } from '../types/message'

// Base delay between two polls; doubled (up to 3 times) after errors.
const POLL_MS = 15_000

/**
 * Gentle polling for new messages: jittered, paused while the tab is hidden or offline, exponential backoff on
 * errors (the API client's circuit breaker protects the backend too). Costs nothing when nobody is looking.
 *
 * @param conversationId - The conversation to watch.
 * @param onFresh - Called with the full list of messages after each successful poll.
 */
export function useMessagePolling(conversationId: number, onFresh: (messages: Message[]) => void) {
  const handler = useRef(onFresh)
  handler.current = onFresh

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let controller: AbortController | undefined
    let failures = 0
    let stopped = false
    /**
     * Time to wait before the next poll.
     *
     * @returns Milliseconds until the next poll (longer after errors, with jitter).
     */
    const delay = () => Math.min(60_000, POLL_MS * 2 ** failures) * (0.8 + Math.random() * 0.4)
    /**
     * Plans the next poll.
     *
     * @param ms - Delay before the next `tick`.
     */
    const schedule = (ms: number) => (timer = setTimeout(tick, ms))

    /**
     * One poll: skipped while hidden or offline, otherwise fetches and hands the messages to the caller.
     */
    async function tick() {
      if (stopped) return
      if (document.visibilityState !== 'visible' || !navigator.onLine) return schedule(delay())
      controller = new AbortController()
      try {
        handler.current(await getMessages(conversationId, controller.signal))
        failures = 0
      } catch {
        if (!controller.signal.aborted) failures = Math.min(failures + 1, 3)
      }
      if (!stopped) schedule(delay())
    }
    /**
     * Back on the tab: poll soon (with a little jitter) instead of waiting for the next slot.
     */
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      clearTimeout(timer)
      schedule(Math.random() * 1000)
    }

    document.addEventListener('visibilitychange', onVisible)
    schedule(delay())
    return () => {
      stopped = true
      clearTimeout(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [conversationId])
}
