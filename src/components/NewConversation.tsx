import Head from 'next/head'
import { useRouter } from 'next/router'
import { useMemo, useRef, useState } from 'react'
import { useConversations } from '../context/ConversationsContext'
import { useAsync } from '../hooks/useAsync'
import { createConversation, getUsers } from '../lib/api'
import { getInterlocutor } from '../utils/conversation'
import { nowTs } from '../utils/format'
import { normalizeText } from '../utils/text'
import styles from '../styles/Conversation.module.css'
import listStyles from '../styles/ConversationList.module.css'
import { Avatar } from './Avatar'
import { PaneHeader } from './PaneHeader'
import { ErrorState } from './StateMessage'

/**
 * "/new": search a user and open a conversation with them (an existing one is reused, never duplicated).
 */
export function NewConversation() {
  const router = useRouter()
  const { userId, conversations, addConversation } = useConversations()
  const { data: users, loading, error, reload } = useAsync(signal => getUsers(signal), [], 'users')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [failed, setFailed] = useState(false)
  const lock = useRef(false) // blocks a double click from creating two conversations

  // Everyone except the logged user, filtered by the search text.
  const me = users?.find(u => u.id === userId)
  const candidates = useMemo(
    () => (users ?? []).filter(u => u.id !== userId && normalizeText(u.nickname).includes(normalizeText(query))),
    [users, userId, query]
  )

  /**
   * Opens the existing conversation with this person, or creates one and opens it.
   *
   * @param recipient - The person to talk to.
   */
  const start = async (recipient: { id: number; nickname: string }) => {
    if (lock.current) return
    lock.current = true
    setCreating(true)
    setFailed(false)
    try {
      const existing = conversations.find(c => getInterlocutor(c, userId).id === recipient.id)
      if (existing) return void (await router.push(`/conversations/${existing.id}`))
      if (!me) throw new Error('unknown logged user')
      const conv = await createConversation({
        senderId: userId,
        senderNickname: me.nickname,
        recipientId: recipient.id,
        recipientNickname: recipient.nickname,
        lastMessageTimestamp: nowTs(),
      })
      addConversation(conv)
      await router.push(`/conversations/${conv.id}`)
    } catch {
      setFailed(true)
    } finally {
      lock.current = false
      setCreating(false)
    }
  }

  return (
    <>
      <Head><title key="title">Nouvelle conversation - Messages - leboncoin</title></Head>
      <PaneHeader title="Nouvelle conversation" />
      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <div className={listStyles.panel}>
          <label htmlFor="user-search" className="sr-only">Rechercher un utilisateur</label>
          <input id="user-search" className="field" type="search" placeholder="Rechercher un utilisateur" value={query} maxLength={50} onChange={e => setQuery(e.target.value)} />
          {failed && <p role="alert" className={styles.notice}>La conversation n’a pas pu être créée. Réessayez.</p>}
          {loading ? (
            <p role="status">Chargement…</p>
          ) : candidates.length === 0 ? (
            <p className={listStyles.empty}>Aucun utilisateur trouvé.</p>
          ) : (
            <ul className={listStyles.list}>
              {candidates.map(u => (
                <li key={u.id}>
                  <button className={listStyles.item} disabled={creating} onClick={() => void start(u)}>
                    <Avatar id={u.id} name={u.nickname} />
                    <span className={listStyles.name}>{u.nickname}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
