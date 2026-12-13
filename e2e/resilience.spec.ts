import { expect, test } from '@playwright/test'
import { API, messagesOf, send, uniqueText } from './helpers'

// Bonus 2: the servers are "a bit shaky". Every failure below is simulated at the network level in a real browser.
test.describe('failure handling', () => {
  test('API completely down: friendly error, then recovers on retry without reloading the page', async ({ page }) => {
    await page.route(`${API}/**`, r => r.abort('connectionrefused'))
    await page.goto('/')
    await expect(page.getByRole('alert').filter({ hasText: 'Connexion impossible' })).toBeVisible({ timeout: 20_000 })
    await page.unroute(`${API}/**`)
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByRole('list', { name: 'Conversations' })).toBeVisible()
  })

  test('recovers by itself when the browser comes back online', async ({ page }) => {
    await page.route(`${API}/**`, r => r.abort('internetdisconnected'))
    await page.goto('/')
    await expect(page.getByText('Connexion impossible')).toBeVisible({ timeout: 20_000 })
    await page.unroute(`${API}/**`)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.getByRole('list', { name: 'Conversations' })).toBeVisible()
  })

  test('server error (503) on the messages: clear message, retry works', async ({ page }) => {
    let broken = true
    await page.route(`${API}/messages/1`, r => (r.request().method() === 'GET' && broken ? r.fulfill({ status: 503, json: {} }) : r.continue()))
    await page.goto('/conversations/1')
    await expect(page.getByRole('alert').filter({ hasText: 'Un petit souci de notre côté' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Ce n’est pas vous, c’est nous')).toBeVisible()
    broken = false
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByRole('log')).toContainText('premier message')
  })

  test('circuit breaker: after repeated failures the client stops calling and shows a countdown', async ({ page }) => {
    let calls = 0
    await page.route(`${API}/**`, r => { calls++; return r.fulfill({ status: 503, json: {} }) })
    await page.goto('/')
    await expect(page.getByRole('button', { name: /Réessayer/ })).toBeVisible({ timeout: 20_000 })
    for (let i = 0; i < 4 && !(await page.getByText(/Réessayer dans \d+ s/).count()); i++) {
      await page.getByRole('button', { name: 'Réessayer' }).click({ timeout: 3000 }).catch(() => {})
      await page.waitForTimeout(1200)
    }
    await expect(page.getByRole('button', { name: /Réessayer dans \d+ s/ })).toHaveAttribute('aria-disabled', 'true')
    await page.waitForTimeout(2000) // let any retry that was already in flight settle
    const frozen = calls
    await page.getByRole('button', { name: /Réessayer dans/ }).click({ force: true }) // aria-disabled: a user can still press it
    await page.waitForTimeout(500)
    expect(calls, 'no request is sent while the breaker is open').toBe(frozen)
  })

  test('server rate limit (429): explained, with a countdown before retry', async ({ page }) => {
    let limited = true
    await page.route(`${API}/conversations/1`, r => (limited ? r.fulfill({ status: 429, headers: { 'Retry-After': '2' }, json: {} }) : r.continue()))
    await page.goto('/')
    await expect(page.getByText('Doucement !')).toBeVisible({ timeout: 30_000 })
    limited = false
    await expect(page.getByRole('button', { name: 'Réessayer', exact: true })).toBeVisible({ timeout: 8000 })
    await page.getByRole('button', { name: 'Réessayer', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Conversations' })).toBeVisible()
  })

  test('garbage from the server never crashes the app', async ({ page }) => {
    await page.route(`${API}/conversations/1`, r => r.fulfill({ status: 200, contentType: 'application/json', body: 'definitely not json' }))
    await page.goto('/')
    await expect(page.getByRole('alert').filter({ hasText: 'Un petit souci' })).toBeVisible({ timeout: 20_000 })
    await page.unroute(`${API}/conversations/1`)
    await page.route(`${API}/conversations/1`, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'x' }, null, 7, { id: 1 }]) }))
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByText('Aucune conversation pour le moment.')).toBeVisible()
  })

  test('unknown conversation: explained, with a way back', async ({ page }) => {
    await page.goto('/conversations/999')
    await expect(page.getByRole('heading', { name: 'Conversation introuvable' })).toBeVisible()
    await page.getByRole('link', { name: 'Retour aux conversations' }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/conversations/abc')
    await expect(page.getByRole('heading', { name: 'Conversation introuvable' })).toBeVisible()
  })

  test('offline: banner, failed send explains why, then retry succeeds once back online', async ({ page, context, request }) => {
    const text = uniqueText('offline')
    await page.goto('/conversations/1')
    await context.setOffline(true)
    await expect(page.getByText('Vous êtes hors ligne')).toBeVisible()
    await send(page, text)
    await expect(page.getByText('Échec de l’envoi : pas de connexion.')).toBeVisible()
    await expect(page.getByLabel('Votre message')).toHaveValue('') // the draft moved into the failed message, nothing is lost
    await context.setOffline(false)
    await expect(page.getByText('Vous êtes hors ligne')).toBeHidden()
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByText('Échec de l’envoi')).toBeHidden()
    await expect.poll(async () => (await messagesOf(request, 1)).filter(m => m.body === text).length).toBe(1)
  })

  test('a reply lost AFTER the server stored the message does not create a duplicate on retry (idempotency)', async ({ page, request }) => {
    const text = uniqueText('idempotent')
    let first = true
    await page.route(`${API}/messages/1`, async route => {
      if (route.request().method() === 'POST' && first) {
        first = false
        await route.fetch() // the server really stores the message...
        await route.abort('connectionreset') // ...but the browser never sees the answer
        return
      }
      await route.continue()
    })
    await page.goto('/conversations/1')
    await send(page, text)
    await expect(page.getByText('Échec de l’envoi')).toBeVisible()
    expect((await messagesOf(request, 1)).filter(m => m.body === text)).toHaveLength(1) // already stored
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByText('Échec de l’envoi')).toBeHidden()
    expect((await messagesOf(request, 1)).filter(m => m.body === text), 'the retry reused the idempotency key').toHaveLength(1)
    await page.reload()
    await expect(page.getByRole('log').getByText(text)).toHaveCount(1)
  })

  test('a failed send keeps the message with retry / delete, and deleting it never contacts the server', async ({ page, request }) => {
    const text = uniqueText('discard')
    await page.route(`${API}/messages/1`, r => (r.request().method() === 'POST' ? r.fulfill({ status: 503, json: {} }) : r.continue()))
    await page.goto('/conversations/1')
    await send(page, text)
    await expect(page.getByText('Échec de l’envoi : nos serveurs rencontrent un problème.')).toBeVisible()
    await page.getByRole('button', { name: 'Supprimer' }).click()
    await expect(page.getByRole('log').getByText(text)).toHaveCount(0)
    expect((await messagesOf(request, 1)).filter(m => m.body === text)).toHaveLength(0)
  })

  test('slow server: a skeleton holds the layout (no jump) until the data arrives', async ({ page }) => {
    await page.route(`${API}/**`, async r => { await new Promise(res => setTimeout(res, 1200)); await r.continue() })
    await page.goto('/conversations/1')
    await expect(page.getByText('Chargement des messages…')).toBeAttached()
    const composerBefore = await page.getByLabel('Votre message').boundingBox().catch(() => null)
    await expect(page.getByRole('log')).toContainText('premier message', { timeout: 15_000 })
    const composerAfter = await page.getByLabel('Votre message').boundingBox()
    if (composerBefore) expect(Math.abs(composerBefore.y - composerAfter!.y)).toBeLessThan(2)
  })
})
