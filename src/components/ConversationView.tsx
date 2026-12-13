import Head from 'next/head'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useConversations } from '../context/ConversationsContext'
import { useAsync } from '../hooks/useAsync'
import { createMessage, getMessages } from '../lib/api'
import { messagesCacheKey } from '../lib/prefetch'
import styles from '../styles/Conversation.module.css'
import type { Conversation } from '../types/conversation'
import { getInterlocutor } from '../utils/conversation'
import { formatLastMessage, nowTs } from '../utils/format'
import { MessageForm } from './MessageForm'
import { MessageThread, type Pending, type ThreadItem } from './MessageThread'
import { PaneHeader } from './PaneHeader'
import { ErrorState } from './StateMessage'

let tempCounter = 0

export function ConversationView({ conversation }: { conversation: Conversation }) {
  const { userId, touchConversation } = useConversations()
  const other = getInterlocutor(conversation, userId)
  const { data, loading, error, reload, setData } = useAsync(signal => getMessages(conversation.id, signal), [conversation.id], messagesCacheKey(conversation.id))
  const [pending, setPending] = useState<Pending[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Move focus to the conversation when it opens so keyboard / screen-reader users land in it.
  useEffect(() => titleRef.current?.focus(), [])

  const messages = useMemo(() => [...(data ?? [])].sort((a, b) => a.timestamp - b.timestamp || a.id - b.id), [data])
  const count = messages.length + pending.length

  // Layout effect: the thread is scrolled to the latest message before the first paint, so it never visibly jumps.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count, loading])

  // Optimistic send: the message appears at once; it stays visible, with retry / delete, if the server refuses it.
  const send = useCallback(
    async (item: Pending) => {
      setPending(p => p.map(x => (x.tempId === item.tempId ? { ...x, failed: false } : x)))
      try {
        const created = await createMessage({ conversationId: conversation.id, authorId: userId, body: item.body, timestamp: item.timestamp })
        setData(prev => (prev?.some(m => m.id === created.id) ? prev : [...(prev ?? []), created]))
        setPending(p => p.filter(x => x.tempId !== item.tempId))
        touchConversation(conversation.id, created.timestamp)
      } catch {
        setPending(p => p.map(x => (x.tempId === item.tempId ? { ...x, failed: true } : x)))
      }
    },
    [conversation.id, userId, setData, touchConversation]
  )

  const onSend = (body: string) => {
    const item: Pending = { tempId: --tempCounter, body, timestamp: nowTs(), failed: false }
    setPending(p => [...p, item])
    void send(item)
  }

  const items: ThreadItem[] = [
    ...messages,
    ...pending.map(p => ({ id: p.tempId, conversationId: conversation.id, authorId: userId, timestamp: p.timestamp, body: p.body, pending: p })),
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
            <MessageThread items={items} userId={userId} otherName={other.nickname} onRetry={send} onDiscard={id => setPending(p => p.filter(x => x.tempId !== id))} />
          )}
        </div>
      )}

      <MessageForm onSend={onSend} />
    </>
  )
}
