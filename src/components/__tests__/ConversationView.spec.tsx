import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { conversation, message, mockApi, mockFetch, posts, res } from '../../../jest/testApi'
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

describe('thread', () => {
  it('renders messages as plain text and caps the thread at 100 with a "show earlier" button', async () => {
    const many = Array.from({ length: 250 }, (_, i) => message({ id: i + 1, timestamp: 1625637849 + i * 600, body: i === 249 ? 'last <b>one</b>' : `msg ${i + 1}` }))
    mockApi({ messages: many })
    setup()
    expect(await screen.findByText('last <b>one</b>')).toBeInTheDocument()
    expect(screen.queryByText('msg 150')).not.toBeInTheDocument()
    expect(screen.getByText('msg 151')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /100 messages précédents/ }))
    expect(screen.getByText('msg 51')).toBeInTheDocument()
  })
})

describe('sending', () => {
  it('shows the message at once and sends a clean payload with an idempotency key', async () => {
    mockApi({ messages: [message()] })
    setup()
    await screen.findByText('Bonjour')
    type('  coucou  ')
    await waitFor(() => expect(screen.getByText('coucou')).toBeInTheDocument())
    await waitFor(() => expect(screen.queryByText('Envoi…')).not.toBeInTheDocument())
    expect(posts()[0]).toMatchObject({ body: 'coucou', conversationId: 1, authorId: 1, clientId: expect.any(String) })
  })

  it('refuses the 6th message of a burst, keeps the text, and clears the warning when the user edits', async () => {
    mockApi()
    setup()
    await screen.findByText(/Aucun message/)
    for (let i = 1; i <= 6; i++) type(`msg ${i}`)
    expect(await screen.findByRole('alert')).toHaveTextContent(/trop vite/)
    expect(box().value).toBe('msg 6')
    await waitFor(() => expect(posts()).toHaveLength(5))
    fireEvent.change(box(), { target: { value: 'msg 6 edited' } })
    expect(screen.queryByText(/trop vite/)).not.toBeInTheDocument()
  })

  it('sends one message at a time, in order', async () => {
    const release: Array<() => void> = []
    mockFetch((url, init) => (init?.method === 'POST' ? new Promise<Response>(r => release.push(() => r(res(200, { id: 100 + release.length })))) : res(200, url.includes('/messages/') ? [] : [conversation])))
    setup()
    await screen.findByText(/Aucun message/)
    type('premier')
    type('second')
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(posts()[0].body).toBe('premier')
    release[0]()
    await waitFor(() => expect(posts()).toHaveLength(2))
    expect(posts()[1].body).toBe('second')
    release[1]()
  })

  it('explains a failure, and retries with the SAME idempotency key so a retry cannot duplicate', async () => {
    let attempt = 0
    mockApi({ post: () => (++attempt === 1 ? res(503, {}) : res(200, { id: 55 })) })
    setup()
    await screen.findByText(/Aucun message/)
    type('important')
    expect(await screen.findByRole('alert')).toHaveTextContent('Échec de l’envoi : nos serveurs rencontrent un problème.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(posts()).toHaveLength(2))
    expect(posts()[0].clientId).toBeTruthy()
    expect(posts()[1].clientId).toBe(posts()[0].clientId)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument())
  })
})
