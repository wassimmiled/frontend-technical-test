import { prefetch } from '../hooks/useAsync'
import { getMessages } from './api'

export const messagesCacheKey = (conversationId: number) => `messages:${conversationId}`

export const prefetchMessages = (conversationId: number) =>
  prefetch(messagesCacheKey(conversationId), signal => getMessages(conversationId, signal))

export const prefetchOnIntent = (conversationId: number) => {
  const warm = () => prefetchMessages(conversationId)
  return { onPointerEnter: warm, onFocus: warm, onTouchStart: warm }
}
