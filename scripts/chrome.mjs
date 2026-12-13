import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

// Finds a Chrome/Chromium binary: CHROME_PATH, then macOS, then common Linux names (GitHub runners ship google-chrome).
export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)
  for (const c of candidates) if (existsSync(c)) return c
  for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      return execFileSync('which', [name], { encoding: 'utf8' }).trim()
    } catch {
      // keep looking
    }
  }
  throw new Error('Chrome not found. Install Google Chrome or set CHROME_PATH.')
}
