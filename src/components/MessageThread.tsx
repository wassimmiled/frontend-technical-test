import { Fragment } from 'react'
import styles from '../styles/Conversation.module.css'
import type { Pending } from '../hooks/useSendQueue'
import type { Message } from '../types/message'
import { formatDayLabel, formatTime, isSameDayTs } from '../utils/format'

export const PAGE_SIZE = 100

export type ThreadItem = Message & { pending?: Pending }

interface Props {
  items: ThreadItem[]
  userId: number
  otherName: string
  hiddenCount: number
  onShowEarlier: () => void
  onRetry: (item: Pending) => void
  onDiscard: (tempId: number) => void
}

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
        return (
          <Fragment key={m.id}>
            {(i === 0 || !isSameDayTs(items[i - 1].timestamp, m.timestamp)) && <li className={styles.day}>{formatDayLabel(m.timestamp)}</li>}
            <li className={[styles.row, mine && styles.mine, m.pending?.failed && styles.failed].filter(Boolean).join(' ')}>
              {/* Always in the accessibility tree, so a screen reader hears who wrote each message. */}
              <span className={mine ? 'sr-only' : styles.author}>{mine ? 'Vous' : otherName}</span>
              <p className={styles.bubble}>{m.body}</p>
              {m.pending?.failed ? (
                <span className={styles.failedActions} role="alert">
                  Échec de l’envoi{m.pending.reason ? ` : ${m.pending.reason}` : ''}.
                  <button className={styles.linkBtn} onClick={() => onRetry(m.pending!)}>Réessayer</button>
                  <button className={styles.linkBtn} onClick={() => onDiscard(m.id)}>Supprimer</button>
                </span>
              ) : (
                <span className={styles.meta}>{m.pending ? 'Envoi…' : formatTime(m.timestamp)}</span>
              )}
            </li>
          </Fragment>
        )
      })}
    </ul>
  )
}
