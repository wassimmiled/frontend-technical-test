import type { AppProps } from 'next/app'
import Head from 'next/head'
import { ConversationsProvider } from '../context/ConversationsContext'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { OfflineBanner } from '../components/OfflineBanner'
import '../styles/globals.css'

export default function App({ Component, pageProps }: AppProps) {
  return (
    <ErrorBoundary>
      <Head>
        <title key="title">Messages - leboncoin</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <OfflineBanner />
      <ConversationsProvider>
        <Component {...pageProps} />
      </ConversationsProvider>
    </ErrorBoundary>
  )
}
