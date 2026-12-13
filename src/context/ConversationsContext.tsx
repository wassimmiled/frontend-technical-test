import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useAsync } from '../hooks/useAsync'
import { getConversations } from '../lib/api'
import type { ApiError } from '../lib/http'
import type { Conversation } from '../types/conversation'
import { getLoggedUserId } from '../utils/getLoggedUserId'

interface ConversationsValue {
  userId: number
  conversations: Conversation[]
  loading: boolean
  error?: ApiError
  reload: () => void
}

const Ctx = createContext<ConversationsValue | null>(null)

export function ConversationsProvider({ children }: { children: ReactNode }) {
  const userId = getLoggedUserId()
  const { data, loading, error, reload } = useAsync(signal => getConversations(userId, signal), [userId])

  const value = useMemo<ConversationsValue>(
    () => ({
      userId,
      conversations: [...(data ?? [])].sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp),
      loading,
      error,
      reload,
    }),
    [userId, data, loading, error, reload]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useConversations(): ConversationsValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useConversations must be used within ConversationsProvider')
  return ctx
}
