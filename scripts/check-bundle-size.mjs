// Performance budget: gzip size of the JavaScript each page loads (shared chunks + page chunks), read from the
// build output. Fails the build when a page exceeds its budget, so size regressions are caught in CI.
//   npm run build && npm run check:bundle   (NEXT_DIST_DIR is honoured)
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'

const dist = process.env.NEXT_DIST_DIR ?? '.next'
const manifest = JSON.parse(readFileSync(join(dist, 'build-manifest.json'), 'utf8'))
// About 1 KB above what CI measures today (the CI build is ~0.2 KB larger than a local one): tight enough to catch a
// real regression such as React 19.1 (+11 KB), loose enough not to fail on noise.
const budgetsKb = { '/_app': 100, '/': 105, '/conversations/[id]': 113, '/new': 107 }

const gz = file => gzipSync(readFileSync(join(dist, file))).length
const js = files => [...new Set(files.filter(f => f.endsWith('.js')))]

let failures = 0
const shared = js(manifest.pages['/_app'])
for (const [page, budget] of Object.entries(budgetsKb)) {
  const files = page === '/_app' ? shared : js([...shared, ...(manifest.pages[page] ?? [])])
  const kb = files.reduce((sum, f) => sum + gz(f), 0) / 1024
  const ok = kb <= budget
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${page.padEnd(22)} ${kb.toFixed(1)} KB gzip  (budget ${budget} KB)`)
}
process.exit(failures ? 1 : 0)
