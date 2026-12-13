// Runs a command against a hermetic stack: a throw-away copy of the seed database served by the mock API, plus a
// production build of the app wired to that API. Own ports, own build directory: it never touches the dev servers,
// the real src/server/db.json or .next.
//
//   node scripts/with-servers.mjs <command> [args...]
//   E2E_SKIP_BUILD=1 reuses the last build in .next-e2e
//
// The command receives BASE_URL, API_URL and E2E_DB_PATH in its environment.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const API_PORT = Number(process.env.E2E_API_PORT ?? 3105)
const APP_PORT = Number(process.env.E2E_APP_PORT ?? 3101)
const API_URL = `http://localhost:${API_PORT}`
const BASE_URL = `http://localhost:${APP_PORT}`
const DIST = '.next-e2e'

const [cmd, ...args] = process.argv.slice(2)
if (!cmd) {
  console.error('usage: node scripts/with-servers.mjs <command> [args...]')
  process.exit(2)
}

const dir = mkdtempSync(join(tmpdir(), 'lbc-e2e-'))
const dbPath = join(dir, 'db.json')
copyFileSync('e2e/fixtures/seed.db.json', dbPath)

const children = []
const stop = () => {
  for (const c of children) if (!c.killed) c.kill('SIGTERM')
  rmSync(dir, { recursive: true, force: true })
}
process.on('SIGINT', () => { stop(); process.exit(130) })
process.on('SIGTERM', () => { stop(); process.exit(143) })

const appEnv = { ...process.env, NEXT_PUBLIC_API_URL: API_URL, NEXT_DIST_DIR: DIST, NODE_ENV: 'production' }

async function waitFor(url, label, ms = 60_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 300))
  }
  throw new Error(`${label} did not become ready at ${url}`)
}

let exitCode = 1
try {
  if (!(process.env.E2E_SKIP_BUILD && existsSync(join(DIST, 'BUILD_ID')))) {
    console.log('> building the app (production)')
    const build = spawnSync('npx', ['next', 'build'], { env: appEnv, stdio: 'inherit' })
    if (build.status !== 0) throw new Error('build failed')
  }

  console.log(`> API on ${API_URL} (temporary database), app on ${BASE_URL}`)
  children.push(
    spawn(
      'npx',
      ['json-server', dbPath, '--routes', 'src/server/routes.json', '--middlewares', 'src/server/middleware/conversations.js', '--port', String(API_PORT)],
      { env: { ...process.env, DB_PATH: dbPath, RATE_LIMIT_WRITES: process.env.RATE_LIMIT_WRITES ?? '1000' }, stdio: 'ignore' }
    ),
    spawn('npx', ['next', 'start', '-p', String(APP_PORT)], { env: appEnv, stdio: 'ignore' })
  )
  await waitFor(`${API_URL}/users`, 'API')
  await waitFor(BASE_URL, 'app')

  const run = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, BASE_URL, API_URL, E2E_DB_PATH: dbPath } })
  exitCode = run.status ?? 1
} catch (err) {
  console.error(String(err))
} finally {
  stop()
}
process.exit(exitCode)
