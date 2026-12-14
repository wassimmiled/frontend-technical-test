import type { AppProps, NextWebVitalsMetric } from 'next/app'
import Head from 'next/head'
import { useEffect } from 'react'
import { ConversationsProvider } from '../context/ConversationsContext'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { OfflineBanner } from '../components/OfflineBanner'
import { API_URL } from '../lib/http'
import { installErrorReporting, report } from '../lib/telemetry'
import '../styles/globals.css'

export const reportWebVitals = ({ name, value }: NextWebVitalsMetric) => report('vital', { name, value: Math.round(value) })

export default function App({ Component, pageProps }: AppProps) {
  useEffect(installErrorReporting, [])
  return (
    <ErrorBoundary>
      <Head>
        <title key="title">Messages - leboncoin</title>
        <link rel="preconnect" href={API_URL} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <OfflineBanner />
      <ConversationsProvider>
        <Component {...pageProps} />
      </ConversationsProvider>
    </ErrorBoundary>
  )
}
