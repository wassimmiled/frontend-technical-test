import { expect, type Page, type APIRequestContext } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const API = process.env.API_URL ?? 'http://localhost:3105'

const axeSource = readFileSync(join(process.cwd(), 'node_modules/axe-core/axe.min.js'), 'utf8')
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

// Runs axe on the current page state and fails with a readable list of violations.
export async function expectNoAxeViolations(page: Page, state: string) {
  await page.addScriptTag({ content: axeSource })
  const violations = await page.evaluate(async rules => {
    const result = await (window as any).axe.run(document, { runOnly: rules, exclude: [['nextjs-portal']] })
    return result.violations.map((v: any) => `${v.id} [${v.impact}]: ${v.nodes.map((n: any) => n.target.join(' ')).join(' | ')}`)
  }, RULES)
  expect(violations, `accessibility violations in state "${state}"`).toEqual([])
}

export const uniqueText = (prefix: string) => `${prefix} ${Date.now()}-${Math.floor(Math.random() * 1e6)}`

export async function messagesOf(request: APIRequestContext, conversationId: number) {
  const res = await request.get(`${API}/messages/${conversationId}`)
  expect(res.ok()).toBeTruthy()
  return (await res.json()) as Array<{ id: number; body: string; authorId: number; timestamp: number; clientId?: string }>
}

export async function send(page: Page, text: string) {
  await page.getByLabel('Votre message').fill(text)
  await page.keyboard.press('Enter')
}
