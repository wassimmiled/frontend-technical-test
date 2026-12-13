import { expect, test, type Page } from '@playwright/test'
import { API, expectNoAxeViolations, send, uniqueText } from './helpers'

// The production CSP forbids injected scripts (that is its job), so these tests bypass it to load axe;
// the CSP itself is checked, unbypassed, in security.spec.ts.
test.use({ bypassCSP: true })

const ready = (page: Page) => page.waitForLoadState('networkidle')
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test.describe('axe (WCAG 2.0-2.2 A/AA + best practices) in every UI state', () => {
  test('list (cards, table, empty search) and new conversation', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('list', { name: 'Conversations' })).toBeVisible()
    await expectNoAxeViolations(page, 'list / cards')
    await page.getByRole('button', { name: 'Tableau' }).click()
    await expectNoAxeViolations(page, 'list / table')
    await page.getByLabel('Rechercher une conversation').fill('zzzz')
    await expect(page.getByText(/Aucune conversation ne correspond/)).toBeVisible()
    await expectNoAxeViolations(page, 'list / table, no result')
    await page.getByRole('button', { name: 'Cartes' }).click()
    await page.goto('/new')
    await expect(page.getByRole('button', { name: /Jeremie/ })).toBeVisible()
    await expectNoAxeViolations(page, '/new')
  })

  test('conversation, emoji picker (browse + search) and composer notice', async ({ page }) => {
    await page.goto('/conversations/1')
    await expect(page.getByRole('log')).toContainText('premier message')
    await expectNoAxeViolations(page, 'conversation')
    await page.getByRole('button', { name: 'Choisir un émoji' }).click()
    await expectNoAxeViolations(page, 'emoji picker')
    await page.getByLabel('Rechercher un émoji').fill('zzzz')
    await expectNoAxeViolations(page, 'emoji picker, no result')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Envoyer' }).click({ force: true }) // aria-disabled: a user can still press it
    await expect(page.getByRole('alert').filter({ hasText: 'Écrivez un message' })).toBeVisible()
    await expectNoAxeViolations(page, 'composer with notice')
  })

  test('loading, API down, 503, rate limit, unknown conversation, failed message + offline banner', async ({ page, context }) => {
    await page.route(`${API}/**`, async r => { await new Promise(res => setTimeout(res, 2000)); await r.continue().catch(() => {}) })
    await page.goto('/conversations/1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Chargement des messages…')).toBeAttached()
    await expectNoAxeViolations(page, 'loading skeleton')
    await page.unroute(`${API}/**`)

    await page.route(`${API}/conversations/1`, r => r.abort('connectionrefused'))
    await page.goto('/')
    await expect(page.getByText('Connexion impossible')).toBeVisible({ timeout: 20_000 })
    await expectNoAxeViolations(page, 'API down')
    await page.unroute(`${API}/conversations/1`)

    await page.route(`${API}/conversations/1`, r => r.fulfill({ status: 429, headers: { 'Retry-After': '4' }, json: {} }))
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByText('Doucement !')).toBeVisible({ timeout: 20_000 })
    await expectNoAxeViolations(page, 'rate limited (countdown)')
    await page.unroute(`${API}/conversations/1`)

    await page.route(`${API}/messages/1`, r => (r.request().method() === 'GET' ? r.fulfill({ status: 503, json: {} }) : r.continue()))
    await page.goto('/conversations/1')
    await expect(page.getByText('Un petit souci de notre côté')).toBeVisible({ timeout: 20_000 })
    await expectNoAxeViolations(page, 'server error')
    await page.unroute(`${API}/messages/1`)

    await page.goto('/conversations/999')
    await expect(page.getByRole('heading', { name: 'Conversation introuvable' })).toBeVisible()
    await expectNoAxeViolations(page, 'conversation not found')

    await page.goto('/conversations/1')
    await ready(page)
    await context.setOffline(true)
    await expect(page.getByText('Vous êtes hors ligne')).toBeVisible()
    await send(page, uniqueText('a11y offline'))
    await expect(page.getByText(/Échec de l’envoi/)).toBeVisible()
    await expectNoAxeViolations(page, 'failed message + offline banner')
    await context.setOffline(false)
    await page.getByRole('button', { name: 'Supprimer' }).click()
  })

  test('every route at every viewport, no horizontal scroll, reflow at 400% zoom', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the viewport matrix runs once')
    test.setTimeout(180_000)
    const routes = ['/', '/conversations/1', '/conversations/2', '/new', '/conversations/999', '/conversations/abc']
    for (const [width, height] of [[1280, 800], [768, 1024], [375, 812], [320, 568], [320, 256]] as const) {
      await page.setViewportSize({ width, height })
      for (const route of routes) {
        await page.goto(route)
        await ready(page)
        await expectNoAxeViolations(page, `${route} @${width}x${height}`)
        expect(await noHorizontalScroll(page), `${route} @${width}x${height} scrolls horizontally`).toBe(true)
      }
    }
    await page.goto('/conversations/1')
    const box = await page.getByLabel('Votre message').boundingBox()
    expect(box!.y + box!.height, 'the composer stays reachable at 400% zoom').toBeLessThanOrEqual(256)
  })
})

test.describe('screen readers', () => {
  test('the accessibility tree exposes landmarks, one h1, the log, the composer; language and media', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the list is a hidden nav on small screens')
    await page.goto('/conversations/1')
    await ready(page)
    await expect(page.locator('body')).toMatchAriaSnapshot(`
      - link "Aller au contenu"
      - navigation "Conversations"
      - main:
        - link "Aller à la saisie du message"
        - heading "Jeremie - Vous" [level=1]
        - log "Messages avec Jeremie"
        - textbox "Votre message"
        - button "Envoyer"
    `)
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr')
    expect(await page.locator('audio, video, img:not([alt])').count()).toBe(0)
  })

  test('new messages are announced politely, a reader of history is not scrolled, hidden tabs make no requests', async ({ page }) => {
    const thread = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, conversationId: 1, authorId: i % 2 ? 2 : 1, timestamp: 1_625_637_849 + i * 600, body: `Message numéro ${i + 1}` }))
    const incoming = { id: 500, conversationId: 1, authorId: 2, timestamp: 1_625_700_000, body: 'Tu es toujours là ?' }
    let reads = 0
    let arrived = false
    await page.route(`${API}/messages/1`, r => {
      if (r.request().method() !== 'GET') return r.fulfill({ json: { id: 99999 } })
      reads++
      return r.fulfill({ json: arrived ? [...thread, incoming] : thread })
    })
    await page.clock.install()
    await page.goto('/conversations/1', { waitUntil: 'domcontentloaded' })
    await page.getByRole('log').waitFor()
    await page.clock.runFor(100)
    await page.getByRole('log').evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')) })

    await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }))
    arrived = true
    const before = reads
    await page.clock.runFor(70_000)
    expect(reads, 'a hidden tab makes no requests').toBe(before)

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.clock.runFor(3000)
    await expect(page.getByRole('status').filter({ hasText: 'Nouveau message de Jeremie : Tu es toujours là ?' })).toBeAttached()
    await expect(page.getByRole('button', { name: /1 nouveau message/ })).toBeVisible()
    expect(await page.getByRole('log').evaluate(el => el.scrollTop), 'scroll position is preserved').toBeLessThan(5)
    await page.getByRole('button', { name: /nouveau message/ }).click()
    await expect(page.getByRole('log')).toBeFocused()
    await expect(page.getByRole('button', { name: /nouveau message/ })).toHaveCount(0)
  })
})

test.describe('keyboard', () => {
  test('Tab reaches every control; each focus is visible and never covered; the picker is not a trap; Escape closes it', async ({ page }) => {
    await page.goto('/conversations/1')
    await ready(page)
    await page.getByRole('button', { name: 'Choisir un émoji' }).focus()
    await page.keyboard.press('Enter')
    const inPicker = () => page.evaluate(() => !!document.activeElement?.closest('#emoji-picker'))
    expect(await inPicker(), 'opening the picker moves focus into it').toBe(true)
    let left = false
    for (let i = 0; i < 80 && !left; i++) { await page.keyboard.press('Tab'); left = !(await inPicker()) }
    expect(left, 'Tab leaves the picker').toBe(true)

    await page.getByRole('button', { name: 'Choisir un émoji' }).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(page.locator('#emoji-picker')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Choisir un émoji' })).toBeFocused()

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    const problems: string[] = []
    const seen = new Set<string>()
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab')
      const f = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        if (!el || el === document.body) return null
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1))
        const hasRing = (n: Element | null) => !!n && getComputedStyle(n).outlineStyle !== 'none' && parseFloat(getComputedStyle(n).outlineWidth) > 0
        return {
          id: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 25) || el.id || el.tagName,
          visible: r.bottom > 0 && r.top < innerHeight,
          covered: !!top && top !== el && !el.contains(top) && !top.contains(el),
          ring: hasRing(el) || hasRing(el.parentElement),
        }
      })
      if (!f) { if (seen.size > 3) break; continue }
      seen.add(f.id)
      if (!f.visible || f.covered || !f.ring) problems.push(`${f.id}: visible=${f.visible} covered=${f.covered} ring=${f.ring}`)
    }
    expect(problems).toEqual([])
    expect(seen.size, 'the main controls are all in the tab order').toBeGreaterThanOrEqual(6)
  })

  test('arrow keys move through the emoji grid', async ({ page }) => {
    await page.goto('/conversations/1')
    await page.getByRole('button', { name: 'Choisir un émoji' }).click()
    const label = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
    const first = await label()
    await page.keyboard.press('ArrowRight')
    expect(await label()).not.toBe(first)
  })
})

test.describe('motor and visual', () => {
  test('every control is at least 44x44 px and every field at least 16px (no iOS zoom)', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'measured on the touch viewport')
    const small: string[] = []
    for (const route of ['/', '/conversations/1', '/new']) {
      for (const view of ['cards', 'table']) {
        await page.addInitScript(v => localStorage.setItem('conversation-view', v), view)
        await page.goto(route)
        await ready(page)
        if (route === '/conversations/1') await page.getByRole('button', { name: 'Choisir un émoji' }).click()
        small.push(...(await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('a, button, input, select, textarea'))
            .filter(e => e.getClientRects().length && !e.closest('.sr-only') && !e.classList.contains('skip-link'))
            .map(e => ({ n: e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 20) || e.id, r: e.getBoundingClientRect(), f: parseFloat(getComputedStyle(e).fontSize), field: /INPUT|SELECT|TEXTAREA/.test(e.tagName) }))
            .filter(t => t.r.width < 43.5 || t.r.height < 43.5 || (t.field && t.f < 16))
            .map(t => `${t.n} ${Math.round(t.r.width)}x${Math.round(t.r.height)} font ${t.f}px`)
        )).map(s => `${route}(${view}): ${s}`))
      }
    }
    expect(small).toEqual([])
  })

  test('text spacing (WCAG 1.4.12) clips nothing', async ({ page }) => {
    for (const route of ['/', '/conversations/1', '/new']) {
      await page.goto(route)
      await ready(page)
      await page.addStyleTag({ content: '*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important} p{margin-bottom:2em !important}' })
      const clipped = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(el => {
          const s = getComputedStyle(el)
          if (el.closest('.sr-only') || s.clip !== 'auto' || (el.clientWidth <= 1 && el.clientHeight <= 1) || s.textOverflow === 'ellipsis') return false
          return /hidden|clip/.test(s.overflowX + s.overflowY) && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)
        }).map(el => el.className.toString())
      )
      expect(clipped, `${route} clips text`).toEqual([])
      expect(await noHorizontalScroll(page)).toBe(true)
    }
  })

  test.describe('prefers-contrast: more', () => {
    test.use({ contrast: 'more' })
    test('no violations', async ({ page }) => {
      await page.goto('/conversations/1')
      await expect(page.getByRole('log')).toContainText('premier message')
      await expectNoAxeViolations(page, 'prefers-contrast: more')
    })
  })

  test.describe('forced colors (Windows high contrast)', () => {
    test.use({ forcedColors: 'active' })
    test('states stay distinguishable without colour', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('list', { name: 'Conversations' })).toBeVisible()
      expect(await page.getByRole('button', { name: 'Cartes' }).evaluate(e => parseFloat(getComputedStyle(e).outlineWidth))).toBeGreaterThan(0)
      await page.getByRole('link', { name: /Jeremie/ }).click()
      expect(await page.locator('[class*="mine"] [class*="bubble"]').first().evaluate(e => parseFloat(getComputedStyle(e).borderTopWidth))).toBeGreaterThanOrEqual(2)
    })
  })

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })
    test('no running animations', async ({ page }) => {
      await page.route(`${API}/**`, async r => { await new Promise(res => setTimeout(res, 1500)); await r.continue().catch(() => {}) })
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(400)
      expect(await page.evaluate(() => Array.from(document.querySelectorAll('*')).filter(e => getComputedStyle(e).animationName !== 'none').length)).toBe(0)
    })
  })
})
