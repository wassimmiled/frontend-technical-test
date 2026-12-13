import Link from 'next/link'
import { memo } from 'react'
import type { Conversation } from '../types/conversation'
import { useConversations } from '../context/ConversationsContext'
import { prefetchMessages } from '../lib/prefetch'
import { getInterlocutor } from '../utils/conversation'
import { formatListDate } from '../utils/format'
import styles from '../styles/ConversationList.module.css'
import { Avatar } from './Avatar'
import { ErrorState } from './StateMessage'

const Item = memo(function Item({ conv, userId, active }: { conv: Conversation; userId: number; active: boolean }) {
  const other = getInterlocutor(conv, userId)
  return (
    <li>
      <Link
        href={`/conversations/${conv.id}`}
        className={`${styles.item} ${active ? styles.active : ''}`}
        aria-current={active ? 'page' : undefined}
        onPointerEnter={() => prefetchMessages(conv.id)}
        onFocus={() => prefetchMessages(conv.id)}
        onTouchStart={() => prefetchMessages(conv.id)}
      >
        <Avatar id={other.id} name={other.nickname} />
        <span className={styles.text}>
          <span className={styles.name}>{other.nickname}</span>
          <span className={styles.date}>{formatListDate(conv.lastMessageTimestamp)}</span>
        </span>
      </Link>
    </li>
  )
})

export function ConversationList({ activeId, asH1 = true }: { activeId?: number | null; asH1?: boolean }) {
  const Title = asH1 ? 'h1' : 'p'
  const { conversations, loading, error, reload, userId } = useConversations()

  return (
    <>
      <div className={styles.header}>
        <Title className={styles.title}>Messages</Title>
        <Link href="/new" className={`btn ${styles.newLink}`}>Nouveau</Link>
      </div>
      {loading ? (
        <ul className={styles.list} aria-busy="true" aria-label="Chargement des conversations">
          {[0, 1, 2, 3].map(i => <li key={i} className={`shimmer ${styles.skeleton}`} />)}
        </ul>
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : conversations.length === 0 ? (
        <p className={styles.empty}>Aucune conversation pour le moment.</p>
      ) : (
        <ul className={styles.list} aria-label="Conversations">
          {conversations.map(conv => (
            <Item key={conv.id} conv={conv} userId={userId} active={conv.id === activeId} />
          ))}
        </ul>
      )}
    </>
  )
}
