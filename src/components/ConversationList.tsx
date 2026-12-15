import Link from 'next/link'
import { memo, useMemo, useState } from 'react'
import type { Conversation } from '../types/conversation'
import { useConversations } from '../context/ConversationsContext'
import { prefetchOnIntent } from '../lib/prefetch'
import { getInterlocutor } from '../utils/conversation'
import { formatListDate } from '../utils/format'
import { normalizeText } from '../utils/text'
import styles from '../styles/ConversationList.module.css'
import { Avatar } from './Avatar'
import { ErrorState } from './StateMessage'

/**
 * One conversation card. Memoised so a new message elsewhere does not re-render every card.
 *
 * @param props.conv - The conversation.
 * @param props.userId - The logged user.
 * @param props.active - True for the open conversation.
 */
const Item = memo(function Item({ conv, userId, active }: { conv: Conversation; userId: number; active: boolean }) {
  const other = getInterlocutor(conv, userId)
  return (
    <li>
      <Link
        href={`/conversations/${conv.id}`}
        className={`${styles.item} ${active ? styles.active : ''}`}
        aria-current={active ? 'page' : undefined}
        {...prefetchOnIntent(conv.id)}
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

/**
 * The sidebar / home screen: title, "Nouveau" link, search, then loading, error, empty, no match or the cards.
 * The search field is always rendered (disabled until there is something to search) so the layout never shifts.
 * asH1 is false when another pane owns the page's h1.
 *
 * @param props.activeId - The open conversation, if any.
 * @param props.asH1 - False when another pane owns the page title.
 */
export function ConversationList({ activeId, asH1 = true }: { activeId?: number | null; asH1?: boolean }) {
  const Title = asH1 ? 'h1' : 'p'
  const { conversations, loading, error, reload, userId } = useConversations()
  const [query, setQuery] = useState('')
  const q = normalizeText(query)
  const shown = useMemo(
    () => (q ? conversations.filter(c => normalizeText(getInterlocutor(c, userId).nickname).includes(q)) : conversations),
    [conversations, userId, q]
  )
  const searchable = !loading && !error && conversations.length > 0

  return (
    <>
      <div className={styles.header}>
        <Title className={styles.title}>Messages</Title>
        <Link href="/new" className={`btn ${styles.newLink}`}>Nouveau</Link>
      </div>
      <div className={styles.toolbar}>
        <label htmlFor="conv-search" className="sr-only">Rechercher une conversation</label>
        <input
          id="conv-search"
          type="search"
          className="field"
          placeholder="Rechercher un interlocuteur"
          value={query}
          maxLength={50}
          autoComplete="off"
          disabled={!searchable}
          onChange={e => setQuery(e.target.value)}
        />
      </div>
      {loading ? (
        <ul className={styles.list} aria-busy="true" aria-label="Chargement des conversations">
          {[0, 1, 2, 3].map(i => <li key={i} className={`shimmer ${styles.skeleton}`} />)}
        </ul>
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : conversations.length === 0 ? (
        <p className={styles.empty}>Aucune conversation pour le moment.</p>
      ) : shown.length === 0 ? (
        <p className={styles.empty} role="status">Aucune conversation ne correspond à votre recherche.</p>
      ) : (
        <>
          <ul className={styles.list} aria-label="Conversations">
            {shown.map(conv => (
              <Item key={conv.id} conv={conv} userId={userId} active={conv.id === activeId} />
            ))}
          </ul>
          {q && <p className="sr-only" role="status">{`${shown.length} conversation${shown.length > 1 ? 's' : ''}`}</p>}
        </>
      )}
    </>
  )
}
