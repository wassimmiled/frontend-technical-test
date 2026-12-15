import Link from 'next/link'
import { useMemo, useState } from 'react'
import { prefetchOnIntent } from '../lib/prefetch'
import type { Conversation } from '../types/conversation'
import { getInterlocutor } from '../utils/conversation'
import { formatListDate } from '../utils/format'
import { PAGE_SIZES, paginate } from '../utils/pagination'
import { normalizeText } from '../utils/text'
import styles from '../styles/ConversationTable.module.css'
import { Avatar } from './Avatar'

// Table view of the list: search, sortable columns and pagination, all client-side.
type SortKey = 'name' | 'date'
type Dir = 'asc' | 'desc'

interface Props {
  conversations: Conversation[]
  userId: number
  activeId?: number | null
}

/**
 * Table view of the list: search, sortable columns and pagination, all client-side.
 *
 * @param props.conversations - Every conversation.
 * @param props.userId - The logged user.
 * @param props.activeId - The open conversation, if any.
 */
export function ConversationTable({ conversations, userId, activeId }: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: 'date', dir: 'desc' })
  const [pageSize, setPageSize] = useState<number>(10)
  const [page, setPage] = useState(1)

  // Pair each conversation with the other person once.
  const rows = useMemo(() => conversations.map(conv => ({ conv, other: getInterlocutor(conv, userId) })), [conversations, userId])

  // Search, then sort (ties broken by id so the order is stable).
  const filtered = useMemo(() => {
    const q = normalizeText(query)
    const list = q ? rows.filter(r => normalizeText(r.other.nickname).includes(q)) : rows.slice()
    const sign = sort.dir === 'asc' ? 1 : -1
    return list.sort((a, b) => {
      const diff =
        sort.key === 'name'
          ? a.other.nickname.localeCompare(b.other.nickname, 'fr', { sensitivity: 'base', numeric: true })
          : a.conv.lastMessageTimestamp - b.conv.lastMessageTimestamp
      return sign * diff || a.conv.id - b.conv.id
    })
  }, [rows, query, sort])

  const view = paginate(filtered, page, pageSize)

  /**
   * Same column again flips the direction; a new column starts ascending for names, descending for dates.
   *
   * @param key - The column clicked.
   */
  const toggleSort = (key: SortKey) => {
    setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))
    setPage(1)
  }
  /**
   * Sort state of a column for assistive technology.
   *
   * @param key - A column.
   * @returns The `aria-sort` value for it.
   */
  const ariaSort = (key: SortKey) => (sort.key !== key ? 'none' : sort.dir === 'asc' ? 'ascending' : 'descending')
  /**
   * Visual sort indicator.
   *
   * @param key - A column.
   * @returns The arrow shown in its header.
   */
  const arrow = (key: SortKey) => (sort.key !== key ? '↕' : sort.dir === 'asc' ? '↑' : '↓')

  /**
   * Goes to a page.
   *
   * @param target - Page number; ignored if out of range.
   */
  const go = (target: number) => {
    if (target >= 1 && target <= view.totalPages) setPage(target)
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.controls}>
        <label htmlFor="conv-search" className="sr-only">Rechercher une conversation</label>
        <input
          id="conv-search"
          type="search"
          className="field"
          placeholder="Rechercher un interlocuteur"
          value={query}
          maxLength={50}
          autoComplete="off"
          onChange={e => {
            setQuery(e.target.value)
            setPage(1)
          }}
        />
      </div>

      <p className={styles.status} role="status" aria-live="polite">
        {view.total === 0
          ? query.trim() ? 'Aucune conversation ne correspond à votre recherche.' : 'Aucune conversation.'
          : `${view.from}-${view.to} sur ${view.total} conversation${view.total > 1 ? 's' : ''}`}
      </p>

      {view.total > 0 && (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <caption className="sr-only">Conversations, triées par {sort.key === 'name' ? 'interlocuteur' : 'date du dernier message'}</caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSort('name')}>
                  <button type="button" className={styles.sortBtn} onClick={() => toggleSort('name')}>
                    Interlocuteur <span aria-hidden="true">{arrow('name')}</span>
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('date')} className={styles.dateCol}>
                  <button type="button" className={styles.sortBtn} onClick={() => toggleSort('date')}>
                    Dernier message <span aria-hidden="true">{arrow('date')}</span>
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {view.items.map(({ conv, other }) => {
                const active = conv.id === activeId
                return (
                  <tr key={conv.id} className={active ? styles.activeRow : undefined}>
                    <td>
                      <Link
                        href={`/conversations/${conv.id}`}
                        className={styles.rowLink}
                        aria-current={active ? 'page' : undefined}
                        {...prefetchOnIntent(conv.id)}
                      >
                        <Avatar id={other.id} name={other.nickname} size={32} />
                        <span className={styles.name}>{other.nickname}</span>
                      </Link>
                    </td>
                    <td className={styles.dateCol}>
                      <time dateTime={new Date(conv.lastMessageTimestamp * 1000).toISOString()}>{formatListDate(conv.lastMessageTimestamp)}</time>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className={styles.footer}>
        <div className={styles.pageSize}>
          <label htmlFor="conv-page-size">Lignes par page</label>
          <select
            id="conv-page-size"
            value={pageSize}
            onChange={e => {
              setPageSize(Number(e.target.value))
              setPage(1)
            }}
          >
            {PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <nav className={styles.pager} aria-label="Pagination des conversations">
          <button type="button" aria-label="Page précédente" aria-disabled={view.page <= 1} onClick={() => go(view.page - 1)}>‹</button>
          <span>Page {view.page} sur {view.totalPages}</span>
          <button type="button" aria-label="Page suivante" aria-disabled={view.page >= view.totalPages} onClick={() => go(view.page + 1)}>›</button>
        </nav>
      </div>
    </div>
  )
}
