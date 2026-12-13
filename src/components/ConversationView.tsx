import Head from 'next/head'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useConversations } from '../context/ConversationsContext'
import { useSendQueue } from '../hooks/useSendQueue'
import { updateAsyncCache, useAsync } from '../hooks/useAsync'
import { getMessages } from '../lib/api'
import { messagesCacheKey } from '../lib/prefetch'
import styles from '../styles/Conversation.module.css'
import type { Conversation } from '../types/conversation'
import type { Message } from '../types/message'
import { getInterlocutor } from '../utils/conversation'
import { formatLastMessage } from '../utils/format'
import { MessageForm } from './MessageForm'
import { MessageThread, PAGE_SIZE, type ThreadItem } from './MessageThread'
import { PaneHeader } from './PaneHeader'
import { ErrorState } from './StateMessage'

// Appends only the messages we don't already have.
const merge = (prev: Message[] = [], added: Message[]) => {
  const ids = new Set(prev.map(m => m.id))
  const fresh = added.filter(m => !ids.has(m.id))
  return fresh.length ? [...prev, ...fresh] : prev
}

export function ConversationView({ conversation }: { conversation: Conversation }) {
  const { userId, touchConversation } = useConversations()
  const other = getInterlocutor(conversation, userId)
  const cacheKey = messagesCacheKey(conversation.id)
  const { data, loading, error, reload, setData } = useAsync(signal => getMessages(conversation.id, signal), [conversation.id], cacheKey)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const listRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Move focus to the conversation when it opens so keyboard / screen-reader users land in it.
  useEffect(() => titleRef.current?.focus(), [])

  const store = useCallback(
    (added: Message[]) => {
      // The cache is updated directly too: a send may finish after the user left this screen.
      updateAsyncCache<Message[]>(cacheKey, prev => merge(prev, added))
      setData(prev => merge(prev, added))
      touchConversation(conversation.id, Math.max(...added.map(m => m.timestamp)))
    },
    [cacheKey, setData, touchConversation, conversation.id]
  )

  const queue = useSendQueue({ conversationId: conversation.id, userId, onSent: message => store([message]) })

  const messages = useMemo(() => [...(data ?? [])].sort((a, b) => a.timestamp - b.timestamp || a.id - b.id), [data])
  const count = messages.length + queue.pending.length

  // Layout effect: the thread is scrolled to the latest message before the first paint, so it never visibly jumps.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count, loading])

  const hiddenCount = Math.max(0, messages.length - visible)
  const items: ThreadItem[] = [
    ...messages.slice(hiddenCount),
    ...queue.pending.map(p => ({ id: p.tempId, conversationId: conversation.id, authorId: userId, timestamp: p.timestamp, body: p.body, pending: p })),
  ]
  const last = messages.length ? messages[messages.length - 1].timestamp : conversation.lastMessageTimestamp

  return (
    <>
      <Head><title key="title">{`${other.nickname} - Messages - leboncoin`}</title></Head>
      <a href="#message-input" className="skip-link">Aller à la saisie du message</a>
      <PaneHeader title={`${other.nickname} - Vous`} titleRef={titleRef}>
        <span className={styles.last}>{formatLastMessage(last)}</span>
      </PaneHeader>

      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard-focusable (WCAG 2.1.1)
        <div ref={listRef} className={styles.messages} role="log" aria-busy={loading} tabIndex={0} aria-label={`Messages avec ${other.nickname}`}>
          {loading ? (
            <p className="sr-only" role="status">Chargement des messages…</p>
          ) : (
            <MessageThread
              items={items}
              userId={userId}
              otherName={other.nickname}
              hiddenCount={hiddenCount}
              onShowEarlier={() => setVisible(v => v + PAGE_SIZE)}
              onRetry={queue.retry}
              onDiscard={queue.discard}
            />
          )}
        </div>
      )}

      <MessageForm onSend={queue.submit} />
    </>
  )
}
