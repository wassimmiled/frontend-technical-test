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

it('searches by interlocutor (case and accents ignored), announces the count, and says when nothing matches', async () => {
  mockFetch(() => res(200, convs))
  setup()
  await screen.findByRole('list', { name: 'Conversations' })
  const search = screen.getByLabelText('Rechercher une conversation')
  expect(search).toBeEnabled()
  fireEvent.change(search, { target: { value: 'JÉR' } })
  expect(screen.getAllByRole('link', { name: /Elodie|Jeremie/ })).toHaveLength(1)
  expect(screen.getByRole('link', { name: /Jeremie/ })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('1 conversation')
  fireEvent.change(search, { target: { value: 'zzz' } })
  expect(screen.queryByRole('link', { name: /Elodie|Jeremie/ })).not.toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Aucune conversation ne correspond à votre recherche.')
  fireEvent.change(search, { target: { value: '' } })
  expect(screen.getAllByRole('link', { name: /Elodie|Jeremie/ })).toHaveLength(2)
  await act(async () => {})
})

it('keeps the search field in place but disabled while there is nothing to search', async () => {
  mockFetch(() => res(404, {}))
  setup()
  expect(screen.getByLabelText('Rechercher une conversation')).toBeDisabled()
  await screen.findByText(/Aucune conversation pour le moment/)
  expect(screen.getByLabelText('Rechercher une conversation')).toBeDisabled()
})
