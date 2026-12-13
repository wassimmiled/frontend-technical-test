import type { ReactElement } from 'react'
import { Layout } from '../components/Layout'
import { NewConversation } from '../components/NewConversation'

export default function New(): ReactElement {
  return (
    <Layout hasContent>
      <NewConversation />
    </Layout>
  )
}
