import { prefetch } from '../hooks/useAsync'
import { getMessages } from './api'

/**
 * Cache key of a conversation's messages, shared by the page, the prefetch and the view.
 *
 * @param conversationId - The conversation.
 * @returns The cache key.
 */
export const messagesCacheKey = (conversationId: number) => `messages:${conversationId}`

/**
 * Starts loading a conversation's messages into the cache (no-op if already fresh or in flight).
 *
 * @param conversationId - The conversation.
 */
export const prefetchMessages = (conversationId: number) =>
  prefetch(messagesCacheKey(conversationId), signal => getMessages(conversationId, signal))

/**
 * Link props: warm the thread's messages as soon as a conversation is hovered, focused or touched.
 *
 * @param conversationId - The conversation.
 * @returns Event handlers to spread on a link.
 */
export const prefetchOnIntent = (conversationId: number) => {
  /**
   * Starts loading the messages.
   */
  const warm = () => prefetchMessages(conversationId)
  return { onPointerEnter: warm, onFocus: warm, onTouchStart: warm }
}
