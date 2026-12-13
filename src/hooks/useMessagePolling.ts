import { useEffect, useRef } from 'react'
import { getMessages } from '../lib/api'
import type { Message } from '../types/message'

const POLL_MS = 15_000

// Gentle polling for new messages: jittered, paused while the tab is hidden or offline, exponential backoff on
// errors (the API client's circuit breaker protects the backend too). Costs nothing when nobody is looking.
export function useMessagePolling(conversationId: number, onFresh: (messages: Message[]) => void) {
  const handler = useRef(onFresh)
  handler.current = onFresh

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let controller: AbortController | undefined
    let failures = 0
    let stopped = false
    const delay = () => Math.min(60_000, POLL_MS * 2 ** failures) * (0.8 + Math.random() * 0.4)
    const schedule = (ms: number) => (timer = setTimeout(tick, ms))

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
