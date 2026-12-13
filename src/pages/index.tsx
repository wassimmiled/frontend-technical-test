import type { ReactElement } from 'react'
import { Layout } from '../components/Layout'

export default function Home(): ReactElement {
  return <Layout hasContent={false} />
}
