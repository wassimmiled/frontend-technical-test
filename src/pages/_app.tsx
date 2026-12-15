import type { AppProps, NextWebVitalsMetric } from 'next/app'
import Head from 'next/head'
import { useEffect } from 'react'
import { ConversationsProvider } from '../context/ConversationsContext'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { OfflineBanner } from '../components/OfflineBanner'
import { API_URL } from '../lib/http'
import { installErrorReporting, report } from '../lib/telemetry'
import '../styles/globals.css'

/**
 * Next.js calls this with each Web Vital (LCP, CLS...); sent only if telemetry is configured.
 *
 * @param metric - The Web Vital (name and value).
 */
export const reportWebVitals = ({ name, value }: NextWebVitalsMetric) => report('vital', { name, value: Math.round(value) })

/**
 * Wraps every page: crash protection, offline banner and the shared conversation list.
 *
 * @param props.Component - The page to render.
 * @param props.pageProps - Props of that page.
 */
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
