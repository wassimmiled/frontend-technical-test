import Link from 'next/link'
import { memo, useEffect, useState } from 'react'
import type { Conversation } from '../types/conversation'
import { useConversations } from '../context/ConversationsContext'
import { prefetchOnIntent } from '../lib/prefetch'
import { getInterlocutor } from '../utils/conversation'
import { formatListDate } from '../utils/format'
import styles from '../styles/ConversationList.module.css'
import { Avatar } from './Avatar'
import { ConversationTable } from './ConversationTable'
import { ErrorState } from './StateMessage'

// The list can be shown as cards or as a table; the choice is remembered in localStorage.
type ViewMode = 'cards' | 'table'
const VIEW_KEY = 'conversation-view'

/**
 * Read after mount (not in the initial state) so server and client renders match.
 *
 * @returns `[view, setView]`: the chosen view and the function that changes (and saves) it.
 */
function useViewMode(): [ViewMode, (v: ViewMode) => void] {
  const [view, setView] = useState<ViewMode>('cards')
  useEffect(() => {
    try {
      if (window.localStorage.getItem(VIEW_KEY) === 'table') setView('table')
    } catch {
      // storage unavailable: keep the default
    }
  }, [])
  /**
   * Shows the view and remembers it.
   *
   * @param v - The view to show.
   */
  const update = (v: ViewMode) => {
    setView(v)
    try {
      window.localStorage.setItem(VIEW_KEY, v)
    } catch {
      // best effort only
    }
  }
  return [view, update]
}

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
 * The sidebar / home screen: title, "Nouveau" link, view switch, then loading, error, empty, cards or table.
 * asH1 is false when another pane owns the page's h1.
 *
 * @param props.activeId - The open conversation, if any.
 * @param props.asH1 - False when another pane owns the page title.
 */
export function ConversationList({ activeId, asH1 = true }: { activeId?: number | null; asH1?: boolean }) {
  const Title = asH1 ? 'h1' : 'p'
  const [view, setView] = useViewMode()
  const { conversations, loading, error, reload, userId } = useConversations()

  return (
    <>
      <div className={styles.header}>
        <Title className={styles.title}>Messages</Title>
        <Link href="/new" className={`btn ${styles.newLink}`}>Nouveau</Link>
      </div>
      <div className={styles.toolbar} role="group" aria-label="Mode d’affichage">
        <button type="button" className={styles.viewBtn} aria-pressed={view === 'cards'} onClick={() => setView('cards')}>Cartes</button>
        <button type="button" className={styles.viewBtn} aria-pressed={view === 'table'} onClick={() => setView('table')}>Tableau</button>
      </div>
      {loading ? (
        <ul className={styles.list} aria-busy="true" aria-label="Chargement des conversations">
          {[0, 1, 2, 3].map(i => <li key={i} className={`shimmer ${styles.skeleton}`} />)}
        </ul>
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : conversations.length === 0 ? (
        <p className={styles.empty}>Aucune conversation pour le moment.</p>
      ) : view === 'table' ? (
        <ConversationTable conversations={conversations} userId={userId} activeId={activeId} />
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
