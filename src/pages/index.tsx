import type { ReactElement } from 'react'
import { Layout } from '../components/Layout'

// "/": the conversation list, with a placeholder on desktop.
export default function Home(): ReactElement {
  return <Layout hasContent={false} />
}
