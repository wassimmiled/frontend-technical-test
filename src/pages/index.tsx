import type { ReactElement } from 'react'
import { Layout } from '../components/Layout'

/**
 * "/": the conversation list, with a placeholder on desktop.
 *
 * @returns The page.
 */
export default function Home(): ReactElement {
  return <Layout hasContent={false} />
}
