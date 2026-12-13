import { expect, test } from '@playwright/test'
import { API, messagesOf, send, uniqueText } from './helpers'

test.describe('conversations and messages (real API)', () => {
  test('lists the conversations, most recent first', async ({ page }) => {
    await page.goto('/')
    const links = page.getByRole('list', { name: 'Conversations' }).getByRole('link')
    await expect(links.first()).toBeVisible()
    const names = (await links.allTextContents()).join(' | ')
    for (const n of ['Elodie', 'Jeremie', 'Patrick']) expect(names).toContain(n)
    expect(names.indexOf('Elodie')).toBeLessThan(names.indexOf('Jeremie'))
    expect(names.indexOf('Jeremie')).toBeLessThan(names.indexOf('Patrick'))
  })

  test('opens a conversation: heading, title, messages', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: /Jeremie/ }).click()
    await expect(page).toHaveURL(/\/conversations\/1$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Jeremie - Vous' })).toBeFocused()
    await expect(page).toHaveTitle(/Jeremie - Messages/)
    const log = page.getByRole('log', { name: 'Messages avec Jeremie' })
    await expect(log).toContainText('premier message de la première conversation')
    await expect(log).toContainText('troisième message')
  })

  test('sends a message: shown at once, announced, and stored by the server', async ({ page, request }) => {
    const text = uniqueText('e2e message')
    await page.goto('/conversations/1')
    await send(page, text)
    await expect(page.getByRole('log').getByText(text)).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Message envoyé' })).toBeAttached()
    await expect.poll(async () => (await messagesOf(request, 1)).filter(m => m.body === text).length).toBe(1)
    const stored = (await messagesOf(request, 1)).find(m => m.body === text)!
    expect(stored.authorId).toBe(1)
    expect(stored.timestamp).toBeGreaterThan(1_700_000_000)
    await page.reload()
    await expect(page.getByRole('log').getByText(text)).toBeVisible()
  })

  test('sends an emoji chosen in the picker', async ({ page }) => {
    await page.goto('/conversations/1')
    await page.getByRole('button', { name: 'Choisir un émoji' }).click()
    await page.getByLabel('Rechercher un émoji').fill('coeur')
    await page.getByRole('button', { name: 'Cœur', exact: true }).click()
    await expect(page.getByLabel('Votre message')).toHaveValue('❤️')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('log').getByText('❤️').last()).toBeVisible()
  })

  test('table view: search narrows the list and the choice is remembered', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Tableau' }).click()
    await expect(page.getByRole('table')).toBeVisible()
    await page.getByLabel('Rechercher une conversation').fill('jer')
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(2) // header + 1
    await expect(page.getByRole('status').first()).toContainText('1-1 sur 1 conversation')
    await page.reload()
    await expect(page.getByRole('table')).toBeVisible()
    await page.getByRole('button', { name: 'Cartes' }).click()
    await expect(page.getByRole('list', { name: 'Conversations' })).toBeVisible()
  })

  test('creates a new conversation (bonus 1), persists it, and never duplicates it', async ({ page, request }) => {
    await page.goto('/new')
    await page.getByRole('button', { name: /Camille/ }).click()
    await expect(page).toHaveURL(/\/conversations\/\d+$/)
    const url = page.url()
    await expect(page.getByRole('heading', { level: 1, name: 'Camille - Vous' })).toBeVisible()

    const convs = (await (await request.get(`${API}/conversations/1`)).json()) as Array<{ id: number; recipientNickname: string; senderNickname: string }>
    expect(convs.filter(c => c.recipientNickname === 'Camille' || c.senderNickname === 'Camille')).toHaveLength(1)

    await page.goto('/')
    await expect(page.getByRole('list', { name: 'Conversations' }).getByRole('link').first()).toContainText('Camille')

    await page.goto('/new')
    await page.getByRole('button', { name: /Camille/ }).click()
    await expect(page).toHaveURL(url)
    const after = (await (await request.get(`${API}/conversations/1`)).json()) as Array<{ recipientNickname: string; senderNickname: string }>
    expect(after.filter(c => c.recipientNickname === 'Camille' || c.senderNickname === 'Camille')).toHaveLength(1)
  })

  test('messages are plain text: HTML and scripts are not executed', async ({ page }) => {
    let dialog = false
    page.on('dialog', d => { dialog = true; void d.dismiss() })
    const payload = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script> ${Date.now()}`
    await page.goto('/conversations/1')
    await send(page, payload)
    await expect(page.getByRole('log').getByText(payload, { exact: false }).first()).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
    expect(await page.locator('[role=log] img, [role=log] script').count()).toBe(0)
    expect(dialog).toBe(false)
  })

  test('the 6th message in a burst is refused with an explanation and the text is kept', async ({ page, request }) => {
    const tag = uniqueText('burst')
    await page.goto('/conversations/2')
    for (let i = 1; i <= 5; i++) await send(page, `${tag} #${i}`)
    await send(page, `${tag} #6`)
    await expect(page.getByRole('alert').filter({ hasText: 'trop vite' })).toBeVisible()
    await expect(page.getByLabel('Votre message')).toHaveValue(`${tag} #6`)
    await expect.poll(async () => (await messagesOf(request, 2)).filter(m => m.body.startsWith(tag)).length).toBe(5)
  })
})
