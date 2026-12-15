import { useCallback, useRef, useState } from 'react'
import { createMessage } from '../lib/api'
import { toApiError } from '../lib/http'
import { describeSendError } from '../lib/errorMessages'
import type { Message } from '../types/message'
import { nowTs } from '../utils/format'
import { createRateLimiter } from '../utils/rateLimiter'

// A message the user wrote that the server has not confirmed yet (shown in the thread right away).
export interface Pending {
  tempId: number
  clientId: string // idempotency key, stable across retries
  body: string
  timestamp: number
  failed: boolean
  reason?: string
}

const MAX_PENDING = 10
let tempCounter = 0

/**
 * Idempotency key for a message; randomUUID when available, a random string otherwise.
 *
 * @returns A new random key.
 */
const newClientId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`

/**
 * Optimistic sending: messages show up at once, are sent one at a time in order, are rate limited (burst of 5, then
 * one every 2 s) and stay visible with a reason if they fail.
 *
 * @param options.conversationId - The conversation messages are sent to.
 * @param options.userId - The author.
 * @param options.onSent - Called with the stored message once the server confirmed it.
 * @returns `pending` messages, `submit(body)`, `retry(item)` and `discard(tempId)`.
 */
export function useSendQueue({ conversationId, userId, onSent }: { conversationId: number; userId: number; onSent: (message: Message) => void }) {
  const [pending, setPending] = useState<Pending[]>([])
  const limiter = useRef<ReturnType<typeof createRateLimiter>>(undefined)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const sent = useRef(onSent)
  sent.current = onSent

  /**
   * Updates one pending message in place.
   *
   * @param id - The pending message (`tempId`).
   * @param change - Fields to update.
   */
  const patch = (id: number, change: Partial<Pending>) => setPending(p => p.map(x => (x.tempId === id ? { ...x, ...change } : x)))

  /**
   * Sends one message. On success it leaves the pending list and is handed to onSent; on failure it stays with a reason.
   *
   * @param item - The pending message to send.
   */
  const send = useCallback(
    async (item: Pending) => {
      patch(item.tempId, { failed: false })
      try {
        const created = await createMessage({ conversationId, authorId: userId, body: item.body, timestamp: item.timestamp, clientId: item.clientId })
        setPending(p => p.filter(x => x.tempId !== item.tempId))
        sent.current(created)
      } catch (err) {
        patch(item.tempId, { failed: true, reason: describeSendError(toApiError(err)) })
      }
    },
    [conversationId, userId]
  )

  /**
   * Messages are sent one after the other, in the order written.
   *
   * @param item - The pending message to send after the ones already queued.
   */
  const enqueue = useCallback(
    (item: Pending) => {
      queue.current = queue.current.then(() => send(item))
    },
    [send]
  )

  /**
   * Returns a reason when the message is refused, so the form keeps the user's text.
   *
   * @param body - The validated message text.
   * @returns A French reason if the message is refused, otherwise nothing.
   */
  const submit = (body: string): string | void => {
    if (pending.length >= MAX_PENDING) return 'Trop de messages en attente d’envoi. Patientez ou supprimez ceux en échec.'
    limiter.current ??= createRateLimiter({ capacity: 5, refillPerSecond: 0.5 })
    const verdict = limiter.current.tryTake()
    if (!verdict.ok) return `Vous envoyez des messages trop vite. Réessayez dans ${Math.ceil(verdict.retryAfterMs / 1000)} s.`
    const item: Pending = { tempId: --tempCounter, clientId: newClientId(), body, timestamp: nowTs(), failed: false }
    setPending(p => [...p, item])
    enqueue(item)
  }

  // retry re-sends with the same clientId, so a message the server already stored is not duplicated.
  return { pending, submit, retry: enqueue, discard: (id: number) => setPending(p => p.filter(x => x.tempId !== id)) }
}
