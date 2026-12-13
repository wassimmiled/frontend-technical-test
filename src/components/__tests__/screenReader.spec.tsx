import { render, screen } from '@testing-library/react'
import { virtual } from '@guidepup/virtual-screen-reader'
import { conversation, message, mockApi } from '../../../jest/testApi'
import { ConversationsProvider } from '../../context/ConversationsContext'
import { clearAsyncCache } from '../../hooks/useAsync'
import { ConversationView } from '../ConversationView'
import { Layout } from '../Layout'

// A virtual screen reader walks the accessibility tree like a real one and records what would be spoken.
async function readAll(container: HTMLElement) {
  await virtual.start({ container })
  const spoken: string[] = []
  for (let i = 0; i < 80; i++) {
    const phrase = await virtual.lastSpokenPhrase()
    if (phrase) spoken.push(phrase)
    await virtual.next()
    if (i > 3 && (await virtual.lastSpokenPhrase()) === phrase) break
  }
  await virtual.stop()
  return spoken.join(' | ')
}

beforeEach(() => {
  clearAsyncCache()
  mockApi({ messages: [message({ authorId: 1, body: 'Bonjour, le vélo est-il toujours disponible ?' }), message({ id: 2, body: 'Oui, il est toujours là.' })] })
})
afterEach(() => virtual.stop())

it('reads the conversation in a sensible order and tells who wrote each message', async () => {
  const { container } = render(
    <ConversationsProvider>
      <Layout hasContent activeId={1}><ConversationView conversation={conversation} /></Layout>
    </ConversationsProvider>
  )
  await screen.findByText('Oui, il est toujours là.')
  const spoken = await readAll(container)

  let from = 0
  for (const expected of [
    'Aller au contenu', 'navigation, Conversations', 'main', 'heading, Jeremie - Vous, level 1', 'log, Messages avec Jeremie',
    'Vous', 'Bonjour, le vélo est-il toujours disponible ?', 'Jeremie', 'Oui, il est toujours là.',
    'Choisir un émoji', 'textbox, Votre message', 'button, Envoyer',
  ]) {
    const at = spoken.indexOf(expected, from)
    if (at < from) throw new Error(`"${expected}" should be spoken after the previous item.\n\nSpoken: ${spoken}`)
    from = at
  }
})

it('gives every control an accessible name and the composer its keyboard hint', async () => {
  const { container } = render(<ConversationsProvider><ConversationView conversation={conversation} /></ConversationsProvider>)
  await screen.findByText('Oui, il est toujours là.')
  const unnamed = Array.from(container.querySelectorAll('button, a[href], input, textarea, select')).filter(el => {
    const labelled = el.id && container.querySelector(`label[for="${el.id}"]`)?.textContent
    return !(el.getAttribute('aria-label') || labelled || el.textContent?.trim())
  })
  expect(unnamed.map(e => e.outerHTML.slice(0, 80))).toEqual([])
  expect(screen.getByLabelText('Votre message')).toHaveAccessibleDescription(/Entrée pour envoyer/)
})
