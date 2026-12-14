import { prefetch } from '../hooks/useAsync'
import { getMessages } from './api'

// Cache key of a conversation's messages, shared by the page, the prefetch and the view.
export const messagesCacheKey = (conversationId: number) => `messages:${conversationId}`

// Starts loading a conversation's messages into the cache (no-op if already fresh or in flight).
export const prefetchMessages = (conversationId: number) =>
  prefetch(messagesCacheKey(conversationId), signal => getMessages(conversationId, signal))

// Link props: warm the thread's messages as soon as a conversation is hovered, focused or touched.
export const prefetchOnIntent = (conversationId: number) => {
  const warm = () => prefetchMessages(conversationId)
  return { onPointerEnter: warm, onFocus: warm, onTouchStart: warm }
}
