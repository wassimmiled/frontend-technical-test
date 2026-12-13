import { prefetch } from '../hooks/useAsync'
import { getMessages } from './api'

export const messagesCacheKey = (conversationId: number) => `messages:${conversationId}`

export const prefetchMessages = (conversationId: number) =>
  prefetch(messagesCacheKey(conversationId), signal => getMessages(conversationId, signal))
