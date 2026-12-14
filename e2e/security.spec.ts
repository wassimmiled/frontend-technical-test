import { expect, test } from '@playwright/test'
import { API } from './helpers'

test.describe('browser hardening', () => {
  test('security headers are present and the app runs under the CSP', async ({ page }) => {
    const violations: string[] = []
    page.on('console', m => { if (/content security policy/i.test(m.text())) violations.push(m.text()) })
    const res = await page.goto('/')
    const h = res!.headers()
    expect(h['content-security-policy']).toContain("default-src 'self'")
    expect(h['content-security-policy']).toContain("script-src 'self'")
    expect(h['content-security-policy']).not.toContain("'unsafe-inline'; style") // scripts are never inline
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'")
    expect(h['content-security-policy']).toContain("object-src 'none'")
    expect(h['x-frame-options']).toBe('DENY')
    expect(h['x-content-type-options']).toBe('nosniff')
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(h['strict-transport-security']).toContain('max-age=')
    expect(h['x-powered-by']).toBeUndefined()
    await page.getByRole('link', { name: /Jeremie/ }).click()
    await expect(page.getByRole('log')).toContainText('premier message')
    expect(violations).toEqual([])
  })

  test('unfingerprinted public files are cached', async ({ request }) => {
    for (const file of ['/favicon.svg', '/early-fetch.js']) {
      expect((await request.get(file)).headers()['cache-control']).toContain('max-age=86400')
    }
  })

  test('the app cannot be embedded in another site', async ({ page, baseURL }) => {
    await page.goto('about:blank')
    await page.setContent(`<iframe id="f" src="${baseURL}/" width="400" height="300"></iframe>`)
    await page.waitForTimeout(1500)
    const frame = page.frames().find(f => f.url().startsWith(baseURL!))
    const text = frame ? await frame.evaluate(() => document.body?.innerText ?? '').catch(() => '') : ''
    expect(text).not.toContain('Messages')
  })
})

// The rules themselves are unit-tested in src/server/__tests__; here, a few of them over real HTTP.
test('the API enforces its rules over HTTP: validation, authorship, server-authoritative data, idempotency, no tokens', async ({ request }) => {
  const post = (path: string, data: unknown) => request.post(`${API}${path}`, { data })
  expect((await post('/messages/1', { body: '   ', authorId: 1 })).status()).toBe(400)
  expect((await post('/messages/1', { body: 'x'.repeat(1001), authorId: 1 })).status()).toBe(400)
  expect((await post('/messages/1', { body: 'hi', authorId: 3 })).status(), 'author is not a participant').toBe(403)
  expect((await request.put(`${API}/messages?id=1`, { data: { body: 'hacked' } })).status()).toBe(405)
  expect((await post('/conversations/1', { recipientId: 1 })).status(), 'self conversation').toBe(400)

  const clientId = `e2e-${Date.now()}`
  const first = await (await post('/messages/1', { body: 'once', authorId: 1, id: 99999, timestamp: 5, isAdmin: true, clientId })).json()
  expect(first.id).not.toBe(99999)
  expect(first.timestamp).toBeGreaterThan(1_700_000_000)
  expect(first.isAdmin).toBeUndefined()
  expect((await (await post('/messages/1', { body: 'once', authorId: 1, clientId })).json()).id).toBe(first.id)

  expect(JSON.stringify(await (await request.get(`${API}/users`)).json())).not.toContain('token')
})
