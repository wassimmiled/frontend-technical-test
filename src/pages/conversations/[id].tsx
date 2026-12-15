import { useEffect, type ReactElement } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { ConversationSkeleton } from '../../components/ConversationSkeleton'
import { ConversationView } from '../../components/ConversationView'
import { Layout } from '../../components/Layout'
import { ErrorState, StateMessage } from '../../components/StateMessage'
import { useConversations } from '../../context/ConversationsContext'
import { prefetchMessages } from '../../lib/prefetch'
import { parseId } from '../../utils/messages'

/**
 * "/conversations/:id": picks what to show (skeleton, error, not found or the conversation).
 *
 * @returns The page for the conversation in the URL.
 */
export default function ConversationPage(): ReactElement {
  const router = useRouter()
  const { conversations, loading, error, reload } = useConversations()
  const id = parseId(router.query.id)
  // Messages don't depend on the list: start fetching now instead of waiting for it (avoids a waterfall).
  useEffect(() => {
    if (id !== null) prefetchMessages(id)
  }, [id])
  const conversation = id === null ? undefined : conversations.find(c => c.id === id)

  let content: ReactElement
  const h1 = <h1 className="sr-only">Conversation</h1>
  if (!router.isReady || loading) content = <ConversationSkeleton />
  else if (error) content = <>{h1}<ErrorState error={error} onRetry={reload} /></>
  else if (!conversation) {
    content = (
      <>
        {h1}
        <StateMessage icon="🔍" title="Conversation introuvable" actions={<Link className="btn" href="/">Retour aux conversations</Link>}>
        Cette conversation n’existe pas ou n’est pas accessible.
        </StateMessage>
      </>
    )
  } else content = <ConversationView key={conversation.id} conversation={conversation} />

  return <Layout activeId={id} hasContent>{content}</Layout>
}
