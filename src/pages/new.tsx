import type { ReactElement } from 'react'
import { Layout } from '../components/Layout'
import { NewConversation } from '../components/NewConversation'

/**
 * "/new": start a conversation (Bonus 1).
 *
 * @returns The page.
 */
export default function New(): ReactElement {
  return (
    <Layout hasContent>
      <NewConversation />
    </Layout>
  )
}
