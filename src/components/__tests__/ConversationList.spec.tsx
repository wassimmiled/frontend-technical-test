import { fireEvent, render, screen } from '@testing-library/react'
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

beforeEach(clearAsyncCache)

it('lists conversations most recent first, naming the other participant, with no axe violations', async () => {
  mockFetch(() => res(200, convs))
  const { container } = setup()
  const links = await screen.findAllByRole('link', { name: /Elodie|Jeremie/ })
  expect(links.map(l => l.textContent)).toEqual([expect.stringContaining('Elodie'), expect.stringContaining('Jeremie')])
  expect(links[0]).toHaveAttribute('href', '/conversations/3')
  expect(links[1]).toHaveAttribute('aria-current', 'page')
  expect(await axe(container)).toHaveNoViolations()
})

it('prefetches a conversation\'s messages as soon as the user points at it', async () => {
  const fetchMock = mockFetch((url) => res(200, url.includes('/messages/') ? [] : convs))
  setup()
  fireEvent.pointerEnter(await screen.findByRole('link', { name: /Elodie/ }))
  await screen.findByRole('list', { name: 'Conversations' })
  expect(fetchMock.mock.calls.map(c => String(c[0])).filter(u => u.includes('/messages/3'))).toHaveLength(1)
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
