// Lighthouse with budgets (performance, accessibility, best practices), mobile + desktop, against a running app.
// Run it on a PRODUCTION build:  npm run test:e2e:lighthouse  (builds, serves and audits a hermetic stack)
// or:  BASE_URL=https://your-deployment node scripts/lighthouse-audit.mjs
// Uses `npx` so Lighthouse is not a project dependency. RUNS=n controls how many runs are medianed (default 3).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findChrome } from './chrome.mjs'

const BASE = process.env.BASE_URL ?? 'http://localhost:3101'
const OUT = process.env.LIGHTHOUSE_OUT ?? join(tmpdir(), 'lighthouse-audit')
const RUNS = Number(process.env.RUNS ?? 3)
mkdirSync(OUT, { recursive: true })

const pages = ['/', '/conversations/1', '/new']
// Mobile throttles the CPU 4x, so a shared CI runner (2 vCPUs, Chrome and two servers on them) inflates the score and
// the blocking time several-fold: the same build measures TBT 17-35 ms locally and ~250 ms there. CI therefore gets
// looser CPU-bound budgets; layout shift, accessibility and best practices stay as strict.
const CI = !!process.env.CI
const budgets = {
  mobile: { performance: CI ? 88 : 95, accessibility: 100, 'best-practices': 95, lcp: CI ? 3000 : 2500, fcp: 1800, tbt: CI ? 400 : 200, cls: 0.05 },
  desktop: { performance: 98, accessibility: 100, 'best-practices': 95, lcp: 1200, fcp: 900, tbt: 100, cls: 0.05 },
}
const presets = { mobile: [], desktop: ['--preset=desktop'] }
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

let failures = 0
for (const mode of Object.keys(presets)) {
  for (const path of pages) {
    const runs = []
    let lost = []
    for (let i = 0; i < RUNS; i++) {
      const file = join(OUT, `${mode}-${path.replace(/\W+/g, '_')}-${i}.json`)
      const args = ['--yes', 'lighthouse@12', BASE + path, '--output=json', `--output-path=${file}`, `--chrome-path=${findChrome()}`, '--chrome-flags=--headless=new --no-sandbox', '--quiet', ...presets[mode]]
      // Chrome occasionally fails to start under load: a measurement is worth a few attempts, not a red pipeline.
      for (let attempt = 1; ; attempt++) {
        try {
          execFileSync('npx', args, { stdio: ['ignore', 'ignore', 'inherit'] })
          break
        } catch (err) {
          if (attempt === 3) throw err
        }
      }
      const l = JSON.parse(readFileSync(file, 'utf8'))
      const a = l.audits
      // Which best-practices audits lost points (so a drop is diagnosable from the CI log alone).
      lost = l.categories['best-practices'].auditRefs.filter(r => a[r.id].score !== null && a[r.id].score < 1 && r.weight > 0).map(r => a[r.id].title)
      runs.push({
        performance: Math.round(l.categories.performance.score * 100),
        accessibility: Math.round(l.categories.accessibility.score * 100),
        'best-practices': Math.round(l.categories['best-practices'].score * 100),
        lcp: a['largest-contentful-paint'].numericValue,
        fcp: a['first-contentful-paint'].numericValue,
        tbt: a['total-blocking-time'].numericValue,
        cls: a['cumulative-layout-shift'].numericValue,
      })
    }
    const m = Object.fromEntries(Object.keys(runs[0]).map(k => [k, k === 'accessibility' ? Math.min(...runs.map(r => r[k])) : median(runs.map(r => r[k]))]))
    const b = budgets[mode]
    const problems = []
    for (const k of ['performance', 'accessibility', 'best-practices']) if (m[k] < b[k]) problems.push(`${k} ${m[k]} < ${b[k]}`)
    for (const k of ['lcp', 'fcp', 'tbt']) if (m[k] > b[k]) problems.push(`${k} ${Math.round(m[k])}ms > ${b[k]}ms`)
    if (m.cls > b.cls) problems.push(`cls ${m.cls.toFixed(3)} > ${b.cls}`)
    if (problems.length) failures++
    if (m['best-practices'] < 100 && lost.length) console.log(`     best-practices lost points on: ${lost.join('; ')}`)
    console.log(
      `${problems.length ? 'FAIL' : 'ok  '} ${mode.padEnd(7)} ${path.padEnd(17)} perf ${m.performance} a11y ${m.accessibility} bp ${m['best-practices']} | ` +
        `LCP ${Math.round(m.lcp)}ms FCP ${Math.round(m.fcp)}ms TBT ${Math.round(m.tbt)}ms CLS ${m.cls.toFixed(3)}${problems.length ? '  -> ' + problems.join('; ') : ''}`
    )
  }
}
console.log(failures ? `\n${failures} budget violation(s)` : '\nAll Lighthouse budgets met')
process.exit(failures ? 1 : 0)
