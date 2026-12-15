import Head from 'next/head'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConversations } from '../context/ConversationsContext'
import { useAnnouncer } from '../hooks/useAnnouncer'
import { useMessagePolling } from '../hooks/useMessagePolling'
import { useSendQueue } from '../hooks/useSendQueue'
import { useTabUnread, useThreadScroll } from '../hooks/useThread'
import { updateAsyncCache, useAsync } from '../hooks/useAsync'
import { getMessages } from '../lib/api'
import { messagesCacheKey } from '../lib/prefetch'
import styles from '../styles/Conversation.module.css'
import type { Conversation } from '../types/conversation'
import type { Message } from '../types/message'
import { getInterlocutor } from '../utils/conversation'
import { formatLastMessage } from '../utils/format'
import { Avatar } from './Avatar'
import { MessageForm } from './MessageForm'
import { MessageThread, PAGE_SIZE, type ThreadItem } from './MessageThread'
import { PaneHeader } from './PaneHeader'
import { ErrorState } from './StateMessage'

/**
 * Appends only the messages we don't already have (the poll and a send can return the same one).
 *
 * @param prev - Messages already known.
 * @param added - Messages just received.
 * @returns A list with the new ones appended (the same list if there is nothing new).
 */
const merge = (prev: Message[] = [], added: Message[]) => {
  const ids = new Set(prev.map(m => m.id))
  const fresh = added.filter(m => !ids.has(m.id))
  return fresh.length ? [...prev, ...fresh] : prev
}

/**
 * Shortens text for an announcement.
 *
 * @param text - Any text.
 * @param max - Longest length kept.
 * @returns The text, cut with an ellipsis if longer than `max`.
 */
const truncate = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

/**
 * One open conversation: header, message thread, composer. It only wires the hooks together:
 * sending (useSendQueue), live updates (useMessagePolling), scrolling and announcements.
 *
 * @param props.conversation - The conversation to show.
 */
export function ConversationView({ conversation }: { conversation: Conversation }) {
  const { userId, touchConversation } = useConversations()
  const other = getInterlocutor(conversation, userId)
  const cacheKey = messagesCacheKey(conversation.id)
  const { data, loading, error, reload, setData } = useAsync(signal => getMessages(conversation.id, signal), [conversation.id], cacheKey)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [announcement, announce] = useAnnouncer()
  const [tabUnread, noteTabUnread] = useTabUnread()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const dataRef = useRef(data)
  dataRef.current = data

  // Move focus to the conversation when it opens so keyboard / screen-reader users land in it.
  useEffect(() => titleRef.current?.focus(), [])

  /**
   * Adds messages to the thread and the cache, and moves the conversation up the list.
   *
   * @param added - Messages to add (known ones are skipped).
   */
  const store = useCallback(
    (added: Message[]) => {
      // The cache is updated directly too: a send may finish after the user left this screen.
      updateAsyncCache<Message[]>(cacheKey, prev => merge(prev, added))
      setData(prev => merge(prev, added))
      touchConversation(conversation.id, Math.max(...added.map(m => m.timestamp)))
    },
    [cacheKey, setData, touchConversation, conversation.id]
  )

  const queue = useSendQueue({
    conversationId: conversation.id,
    userId,
    onSent: message => {
      store([message])
      announce('Message envoyé')
    },
  })

  // Oldest first (ties broken by id).
  const messages = useMemo(() => [...(data ?? [])].sort((a, b) => a.timestamp - b.timestamp || a.id - b.id), [data])
  const thread = useThreadScroll(messages.length + queue.pending.length, loading)

  // Every 15 s: add messages we don't have yet and tell the user about the ones from the other person.
  useMessagePolling(conversation.id, fresh => {
    const known = new Set((dataRef.current ?? []).map(m => m.id))
    const incoming = dataRef.current ? fresh.filter(m => !known.has(m.id)) : [] // not loaded yet: nothing to compare with
    if (!incoming.length) return
    store(incoming)
    const fromOthers = incoming.filter(m => m.authorId !== userId)
    if (!fromOthers.length) return
    announce(fromOthers.length === 1 ? `Nouveau message de ${other.nickname} : ${truncate(fromOthers[0].body, 120)}` : `${fromOthers.length} nouveaux messages de ${other.nickname}`)
    thread.noteUnread(fromOthers.length)
    noteTabUnread(fromOthers.length)
  })

  // Only the latest `visible` messages are rendered; older ones load on request. Pending messages go last.
  const hiddenCount = Math.max(0, messages.length - visible)
  const stored = new Set(messages.map(m => m.clientId).filter(Boolean)) // hide optimistic copies the poll already returned
  const items: ThreadItem[] = [
    ...messages.slice(hiddenCount),
    ...queue.pending
      .filter(p => !stored.has(p.clientId))
      .map(p => ({ id: p.tempId, conversationId: conversation.id, authorId: userId, timestamp: p.timestamp, body: p.body, pending: p })),
  ]
  const last = messages.length ? messages[messages.length - 1].timestamp : conversation.lastMessageTimestamp

  return (
    <>
      <Head><title key="title">{`${tabUnread > 0 ? `(${tabUnread}) ` : ''}${other.nickname} - Messages - leboncoin`}</title></Head>
      <a href="#message-input" className="skip-link">Aller à la saisie du message</a>
      <PaneHeader title={`${other.nickname} - Vous`} titleRef={titleRef} leading={<Avatar id={other.id} name={other.nickname} size={40} />}>
        <span className={styles.last}>{formatLastMessage(last)}</span>
      </PaneHeader>

      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard-focusable (WCAG 2.1.1)
        <div ref={thread.ref} className={styles.messages} role="log" aria-live="off" aria-busy={loading} tabIndex={0} onScroll={thread.onScroll} aria-label={`Messages avec ${other.nickname}`}>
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
          {thread.unread > 0 && (
            <button type="button" className={styles.newMessages} onClick={thread.jumpToLatest}>
              ↓ {thread.unread} nouveau{thread.unread > 1 ? 'x' : ''} message{thread.unread > 1 ? 's' : ''}
            </button>
          )}
        </div>
      )}

      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</div>
      <MessageForm
        onSend={body => {
          thread.stickToBottom() // the user just wrote: follow their message
          return queue.submit(body)
        }}
      />
    </>
  )
}
