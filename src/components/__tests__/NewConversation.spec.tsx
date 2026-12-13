import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { mockFetch, posts, res } from '../../../jest/testApi'
import { ConversationsProvider } from '../../context/ConversationsContext'
import { clearAsyncCache } from '../../hooks/useAsync'
import { NewConversation } from '../NewConversation'

const push = jest.fn()
jest.mock('next/router', () => ({ useRouter: () => ({ push }) }))

const users = [{ id: 1, nickname: 'Thibaut', token: 'secret' }, { id: 2, nickname: 'Jérémie' }, { id: 5, nickname: 'Nadia' }]
const existing = [{ id: 1, senderId: 1, senderNickname: 'Thibaut', recipientId: 2, recipientNickname: 'Jérémie', lastMessageTimestamp: 1 }]

const setup = (post: () => Response = () => res(200, { id: 7 })) => {
  mockFetch((url, init) => (init?.method === 'POST' ? post() : res(200, url.includes('/users') ? users : existing)))
  render(<ConversationsProvider><NewConversation /></ConversationsProvider>)
}
const user = (name: RegExp) => screen.findByRole('button', { name })

beforeEach(() => {
  clearAsyncCache()
  push.mockReset()
})

it('opens the existing conversation instead of duplicating it', async () => {
  setup()
  fireEvent.click(await user(/Jérémie/))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/conversations/1'))
  expect(posts()).toHaveLength(0)
})

it('hides the current user, filters ignoring accents, and creates with a complete payload', async () => {
  setup()
  await user(/Nadia/)
  expect(screen.queryByRole('button', { name: /Thibaut/ })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Rechercher un utilisateur'), { target: { value: 'jere' } })
  expect(screen.queryByRole('button', { name: /Nadia/ })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Rechercher un utilisateur'), { target: { value: 'nad' } })
  fireEvent.click(await user(/Nadia/))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/conversations/7'))
  expect(posts()[0]).toMatchObject({ senderId: 1, senderNickname: 'Thibaut', recipientId: 5, recipientNickname: 'Nadia' })
})

it('shows an error when creation fails', async () => {
  setup(() => res(503, {}))
  fireEvent.click(await user(/Nadia/))
  expect(await screen.findByRole('alert')).toHaveTextContent(/n’a pas pu être créée/)
  expect(push).not.toHaveBeenCalled()
})
