import { act, fireEvent, render, screen } from '@testing-library/react'
import { axe } from 'jest-axe'
import { mockFetch, res } from '../../../jest/testApi'
import { ConversationsProvider } from '../../context/ConversationsContext'
import { clearAsyncCache } from '../../hooks/useAsync'
import { ConversationList } from '../ConversationList'

const convs = [
  { id: 1, senderId: 1, senderNickname: 'Thibaut', recipientId: 2, recipientNickname: 'Jeremie', lastMessageTimestamp: 100 },
  { id: 3, senderId: 4, senderNickname: 'Elodie', recipientId: 1, recipientNickname: 'Thibaut', lastMessageTimestamp: 900 },
]
const setup = () => render(<ConversationsProvider><ConversationList activeId={1} /></ConversationsProvider>)

beforeEach(() => {
  clearAsyncCache()
  localStorage.clear()
})

it('lists conversations most recent first, naming the other participant, with no axe violations', async () => {
  mockFetch(() => res(200, convs))
  const { container } = setup()
  const links = await screen.findAllByRole('link', { name: /Elodie|Jeremie/ })
  expect(links.map(l => l.textContent)).toEqual([expect.stringContaining('Elodie'), expect.stringContaining('Jeremie')])
  expect(links[0]).toHaveAttribute('href', '/conversations/3')
  expect(links[1]).toHaveAttribute('aria-current', 'page')
  expect(await axe(container)).toHaveNoViolations()
})

it('shows an empty state, and a friendly error with a retry button when the server is down', async () => {
  mockFetch(() => res(404, {}))
  const { unmount } = setup()
  expect(await screen.findByText(/Aucune conversation/)).toBeInTheDocument()
  unmount()
  clearAsyncCache()
  jest.useFakeTimers({ advanceTimers: true })
  mockFetch(() => res(503, {}))
  setup()
  expect(await screen.findByText(/Ce n’est pas vous, c’est nous/, undefined, { timeout: 5000 })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  jest.useRealTimers()
})

it('shows cards by default, switches to the table, remembers the choice, and ignores an invalid stored value', async () => {
  mockFetch(() => res(200, convs))
  const { unmount } = setup()
  await screen.findByRole('list', { name: 'Conversations' })
  expect(screen.getByRole('button', { name: 'Cartes' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Tableau' }))
  expect(screen.getByRole('table')).toBeInTheDocument()
  unmount()

  clearAsyncCache()
  const again = setup()
  expect(await screen.findByRole('table')).toBeInTheDocument()
  again.unmount()

  clearAsyncCache()
  localStorage.setItem('conversation-view', '<script>')
  setup()
  expect(await screen.findByRole('list', { name: 'Conversations' })).toBeInTheDocument()
  await act(async () => {})
})
