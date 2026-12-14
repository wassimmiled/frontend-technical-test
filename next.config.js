const isProd = process.env.NODE_ENV === 'production'
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3005'
// ALLOW_HTTP=1: serving plain HTTP on a local network (docker compose); browsers would otherwise upgrade API calls to https.
const allowHttp = process.env.ALLOW_HTTP === '1'
const telemetryUrl = process.env.NEXT_PUBLIC_TELEMETRY_URL ? ` ${new URL(process.env.NEXT_PUBLIC_TELEMETRY_URL).origin}` : ''

// Content-Security-Policy: only our own scripts/styles, API calls only to our API, no plugins, no framing.
// Dev mode needs eval + websocket for hot reload; production does not.
const csp = [
  "default-src 'self'",
  `script-src 'self'${isProd ? '' : " 'unsafe-eval' 'unsafe-inline'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${apiUrl}${telemetryUrl}${isProd ? '' : ' ws://localhost:* ws://127.0.0.1:*'}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd && !allowHttp ? ['upgrade-insecure-requests'] : []),
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  ...(isProd && !allowHttp ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }] : []),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Lets a production build run next to a running dev server (NEXT_DIST_DIR=.next-prod).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  async headers() {
    // Unfingerprinted files in public/: cached for a while, refreshed in the background (/_next/static is already immutable).
    const cache = { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/favicon.svg', headers: [cache] },
      { source: '/early-fetch.js', headers: [cache] },
    ]
  },
}

module.exports = nextConfig
