import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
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
  addConversation: (conv: Conversation) => void
  touchConversation: (id: number, timestamp: number) => void
}

const Ctx = createContext<ConversationsValue | null>(null)

// Loads the conversation list once and shares it (list, thread header and /new all read it).
export function ConversationsProvider({ children }: { children: ReactNode }) {
  const userId = getLoggedUserId()
  const { data, loading, error, reload, setData } = useAsync(signal => getConversations(userId, signal), [userId])

  // A conversation created in /new appears in the list without a refetch.
  const addConversation = useCallback(
    (conv: Conversation) => setData(prev => [...(prev ?? []).filter(c => c.id !== conv.id), conv]),
    [setData]
  )
  // Sending a message moves its conversation to the top of the list (the API has no endpoint for it).
  const touchConversation = useCallback(
    (id: number, timestamp: number) =>
      setData(prev => prev?.map(c => (c.id === id ? { ...c, lastMessageTimestamp: Math.max(c.lastMessageTimestamp, timestamp) } : c))),
    [setData]
  )

  const value = useMemo<ConversationsValue>(
    () => ({
      userId,
      // Most recent first.
      conversations: [...(data ?? [])].sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp),
      loading,
      error,
      reload,
      addConversation,
      touchConversation,
    }),
    [userId, data, loading, error, reload, addConversation, touchConversation]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useConversations(): ConversationsValue {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useConversations must be used within ConversationsProvider')
  return ctx
}
