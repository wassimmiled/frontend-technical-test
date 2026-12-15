import { Html, Head, Main, NextScript } from 'next/document'
import { API_URL } from '../lib/http'
import { getLoggedUserId } from '../utils/getLoggedUserId'

/**
 * Explicit document: sets the page language (replaces the heavier Next i18n routing config) and starts the
 * API calls early (see public/early-fetch.js).
 *
 * @returns The HTML document.
 */
export default function Document() {
  return (
    <Html lang="fr">
      <Head>
        <meta name="theme-color" content="#ffffff" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <script src="/early-fetch.js" async data-api={API_URL} data-user={String(getLoggedUserId())} />
      </Head>
      <body>
        <noscript>Cette application nécessite JavaScript.</noscript>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
