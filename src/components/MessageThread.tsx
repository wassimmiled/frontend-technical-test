import { Fragment } from 'react'
import type { Pending } from '../hooks/useSendQueue'
import styles from '../styles/Conversation.module.css'
import type { Message } from '../types/message'
import { formatDayLabel, formatTime, isSameDayTs } from '../utils/format'

// Number of messages rendered at first, and added by each "Afficher les messages précédents".
export const PAGE_SIZE = 100
const RECENT_ROWS = 30 // older rows may skip rendering (content-visibility); recent ones never, to avoid layout shifts
const GROUP_WINDOW_S = 300

// A stored message, or one still being sent (then `pending` is set).
export type ThreadItem = Message & { pending?: Pending }

/**
 * Consecutive messages from one person within 5 minutes read as one block: author and time are shown once.
 *
 * @param a - The previous message.
 * @param b - The current message.
 * @returns True if both belong to the same block (same author, within five minutes, same day).
 */
const sameBlock = (a?: Message, b?: Message) =>
  !!a && !!b && a.authorId === b.authorId && b.timestamp - a.timestamp < GROUP_WINDOW_S && isSameDayTs(a.timestamp, b.timestamp)

interface Props {
  items: ThreadItem[]
  userId: number
  otherName: string
  hiddenCount: number
  onShowEarlier: () => void
  onRetry: (item: Pending) => void
  onDiscard: (tempId: number) => void
}

/**
 * The list of messages: day separators, grouping by author, and the failed-send actions. Pure rendering.
 *
 * @param props.items - Messages to show, oldest first, pending ones last.
 * @param props.userId - The logged user (their messages are on the right).
 * @param props.otherName - The other person.
 * @param props.hiddenCount - Older messages not rendered yet.
 * @param props.onShowEarlier - Loads older messages.
 * @param props.onRetry - Re-sends a failed message.
 * @param props.onDiscard - Removes a failed message.
 */
export function MessageThread({ items, userId, otherName, hiddenCount, onShowEarlier, onRetry, onDiscard }: Props) {
  return (
    <ul className={styles.thread}>
      {hiddenCount > 0 && (
        <li className={styles.day}>
          <button className={styles.linkBtn} onClick={onShowEarlier}>Afficher les {Math.min(hiddenCount, PAGE_SIZE)} messages précédents</button>
        </li>
      )}
      {items.length === 0 && <li className={styles.day}>Aucun message. Dites bonjour !</li>}
      {items.map((m, i) => {
        const mine = m.authorId === userId
        const grouped = sameBlock(items[i - 1], m)
        const endsBlock = !sameBlock(m, items[i + 1])
        const classes = [styles.row, mine && styles.mine, grouped && styles.grouped, m.pending?.failed && styles.failed, i < items.length - RECENT_ROWS && styles.deferred]
        return (
          <Fragment key={m.id}>
            {(i === 0 || !isSameDayTs(items[i - 1].timestamp, m.timestamp)) && <li className={styles.day}>{formatDayLabel(m.timestamp)}</li>}
            <li className={classes.filter(Boolean).join(' ')}>
              {/* Always in the accessibility tree; only drawn for the first message of a block from the other person. */}
              <span className={mine || grouped ? 'sr-only' : styles.author}>{mine ? 'Vous' : otherName}</span>
              <p className={styles.bubble}>{m.body}</p>
              {m.pending?.failed ? (
                <span className={styles.failedActions} role="alert">
                  Échec de l’envoi{m.pending.reason ? ` : ${m.pending.reason}` : ''}.
                  <button className={styles.linkBtn} onClick={() => onRetry(m.pending!)}>Réessayer</button>
                  <button className={styles.linkBtn} onClick={() => onDiscard(m.id)}>Supprimer</button>
                </span>
              ) : (
                <span className={endsBlock ? styles.meta : 'sr-only'}>{m.pending ? 'Envoi…' : formatTime(m.timestamp)}</span>
              )}
            </li>
          </Fragment>
        )
      })}
    </ul>
  )
}
