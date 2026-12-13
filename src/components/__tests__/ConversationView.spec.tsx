import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { conversation, message, mockApi, posts, res } from '../../../jest/testApi'
import { ConversationsProvider } from '../../context/ConversationsContext'
import { clearAsyncCache } from '../../hooks/useAsync'
import { ConversationView } from '../ConversationView'

const setup = () => render(<ConversationsProvider><ConversationView conversation={conversation} /></ConversationsProvider>)
const box = () => screen.getByLabelText('Votre message') as HTMLTextAreaElement
const type = (text: string) => {
  fireEvent.change(box(), { target: { value: text } })
  fireEvent.keyDown(box(), { key: 'Enter' })
}

beforeEach(clearAsyncCache)

it('renders messages as plain text (no HTML injection), with who wrote each one and day separators', async () => {
  mockApi({ messages: [message({ authorId: 1, body: 'Salut <b>toi</b>' }), message({ id: 2, body: 'Bonjour' })] })
  setup()
  expect(await screen.findByText('Salut <b>toi</b>')).toBeInTheDocument()
  expect(screen.getByRole('log', { name: 'Messages avec Jeremie' })).toHaveTextContent(/Vous.*Salut.*Jeremie.*Bonjour/)
  expect(screen.getByText('7 juillet 2021')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Jeremie - Vous' })).toHaveFocus()
})

it('shows an empty conversation and a friendly error when the messages cannot be loaded', async () => {
  mockApi()
  const { unmount } = setup()
  expect(await screen.findByText(/Aucun message/)).toBeInTheDocument()
  unmount()
  clearAsyncCache()
  jest.useFakeTimers({ advanceTimers: true })
  global.fetch = jest.fn(async (url: unknown) => (String(url).includes('/messages/') ? res(503, {}) : res(200, [conversation]))) as unknown as typeof fetch
  setup()
  expect(await screen.findByText(/Ce n’est pas vous, c’est nous/, undefined, { timeout: 5000 })).toBeInTheDocument()
  jest.useRealTimers()
})

it('shows a sent message at once, with a clean payload, and keeps it once the server confirms', async () => {
  mockApi({ messages: [message()] })
  setup()
  await screen.findByText('Bonjour')
  type('  coucou  ')
  await waitFor(() => expect(screen.getByText('coucou')).toBeInTheDocument())
  await waitFor(() => expect(screen.queryByText('Envoi…')).not.toBeInTheDocument())
  expect(posts()[0]).toMatchObject({ body: 'coucou', conversationId: 1, authorId: 1 })
  expect(box().value).toBe('')
})

it('keeps a message the server refused, with retry and delete', async () => {
  let attempt = 0
  mockApi({ post: () => (++attempt === 1 ? res(503, {}) : res(200, { id: 55 })) })
  setup()
  await screen.findByText(/Aucun message/)
  type('important')
  expect(await screen.findByRole('alert')).toHaveTextContent('Échec de l’envoi')
  expect(screen.getByText('important')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument())
  expect(posts()).toHaveLength(2)

  mockApi({ post: () => res(503, {}) })
  type('à supprimer')
  fireEvent.click(await screen.findByRole('button', { name: 'Supprimer' }))
  expect(screen.queryByText('à supprimer')).not.toBeInTheDocument()
})
