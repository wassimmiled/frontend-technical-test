// Post-deployment smoke test: is the deployed app up, correctly configured and talking to a healthy API?
//   node scripts/smoke.mjs https://app.example.com [https://api.example.com]
// Fast (a few requests), read-only, safe to run against production.
const base = (process.argv[2] ?? process.env.BASE_URL ?? '').replace(/\/$/, '')
const api = (process.argv[3] ?? process.env.API_URL ?? '').replace(/\/$/, '')
if (!base) {
  console.error('usage: node scripts/smoke.mjs <app url> [api url]')
  process.exit(2)
}

let failures = 0
const check = (cond, label, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}${!cond && detail ? ` - ${detail}` : ''}`)
  if (!cond) failures++
}
const get = async (url, init) => {
  const started = Date.now()
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), ...init })
  return { res, ms: Date.now() - started }
}

for (const path of ['/', '/conversations/1', '/new']) {
  try {
    const { res, ms } = await get(base + path)
    const html = await res.text()
    check(res.status === 200, `GET ${path} -> 200`, `got ${res.status}`)
    check(/<html[^>]*lang="fr"/.test(html), `${path} declares lang="fr"`)
    check(ms < 3000, `${path} answers in under 3 s (${ms} ms)`)
  } catch (err) {
    check(false, `GET ${path}`, String(err))
  }
}

try {
  const { res } = await get(base + '/')
  const h = res.headers
  check(/default-src 'self'/.test(h.get('content-security-policy') ?? ''), 'Content-Security-Policy is set')
  check(h.get('x-frame-options') === 'DENY', 'X-Frame-Options: DENY')
  check(h.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff')
  check(!h.get('x-powered-by'), 'no X-Powered-By header')
  if (base.startsWith('https')) check(/max-age=/.test(h.get('strict-transport-security') ?? ''), 'HSTS is set')

  const html = await (await get(base + '/')).res.text()
  const asset = html.match(/\/_next\/static\/[^"']+\.js/)?.[0]
  check(!!asset, 'page references its JavaScript assets')
  if (asset) {
    const a = await get(base + asset)
    check(a.res.status === 200, `static asset ${asset.slice(0, 50)}... -> 200`)
    check(/immutable/.test(a.res.headers.get('cache-control') ?? ''), 'static assets are cached immutably')
  }
  const early = await get(base + '/early-fetch.js')
  check(early.res.status === 200, 'early-fetch.js is served')
} catch (err) {
  check(false, 'headers / assets', String(err))
}

if (api) {
  try {
    const { res, ms } = await get(`${api}/conversations/1`)
    const body = await res.json()
    check(res.status === 200 && Array.isArray(body), 'API: GET /conversations/1 returns a list', `status ${res.status}`)
    check(ms < 2000, `API answers in under 2 s (${ms} ms)`)
    const users = await (await get(`${api}/users`)).res.text()
    check(!/"token"/.test(users), 'API never exposes user tokens')
  } catch (err) {
    check(false, 'API reachable', String(err))
  }
}

console.log(failures ? `\n${failures} smoke check(s) failed` : '\nSmoke test passed')
process.exit(failures ? 1 : 0)
