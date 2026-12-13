import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
const hasStatus = (text: string) => screen.getAllByRole('status').some(s => s.textContent?.includes(text))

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
  it('shows the message at once, announces success through the live region (not the log) and sends a clean payload', async () => {
    mockApi({ messages: [message()] })
    setup()
    await screen.findByText('Bonjour')
    expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'off')
    type('  coucou  ')
    await waitFor(() => expect(screen.getByText('coucou')).toBeInTheDocument())
    await waitFor(() => expect(hasStatus('Message envoyé')).toBe(true))
    expect(posts()[0]).toMatchObject({ body: 'coucou', conversationId: 1, authorId: 1 })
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

  it('hides the optimistic copy once a poll already returned the stored message', async () => {
    jest.useFakeTimers()
    let clientId: unknown
    mockFetch((url, init) => {
      if (init?.method === 'POST') {
        clientId = JSON.parse(String(init.body)).clientId
        return new Promise<Response>(() => {}) // never answers: only the poll can reveal the message
      }
      if (url.includes('/messages/')) return res(200, clientId ? [message(), message({ id: 90, authorId: 1, body: 'hello', clientId: String(clientId) })] : [message()])
      return res(200, [conversation])
    })
    setup()
    await act(async () => { await jest.advanceTimersByTimeAsync(0) })
    type('hello')
    await act(async () => { await jest.advanceTimersByTimeAsync(20_000) })
    expect(screen.getAllByText('hello')).toHaveLength(1)
    jest.useRealTimers()
  })
})

describe('live updates', () => {
  const hide = (hidden: boolean) => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms) })
  const reads = () => (global.fetch as jest.Mock).mock.calls.filter(c => String(c[0]).includes('/messages/') && c[1]?.method !== 'POST').length

  beforeEach(() => {
    jest.useFakeTimers()
    mockApi({ messages: read => (read === 0 ? [message()] : [message(), message({ id: 2, timestamp: 1625637900, body: 'Tu es là ?' })]) })
    setup()
  })
  afterEach(() => { jest.useRealTimers(); hide(false) })

  it('announces a new message politely, with its author', async () => {
    await advance(0)
    expect(screen.queryByText('Tu es là ?')).not.toBeInTheDocument()
    await advance(20_000)
    expect(screen.getByText('Tu es là ?')).toBeInTheDocument()
    await advance(200)
    expect(hasStatus('Nouveau message de Jeremie : Tu es là ?')).toBe(true)
  })

  it('makes no request while the tab is hidden', async () => {
    await advance(0)
    hide(true)
    const before = reads()
    await advance(60_000)
    expect(reads()).toBe(before)
  })

  it('shows a "new messages" button to a reader of history instead of scrolling them, and focuses the log on click', async () => {
    await advance(0)
    const log = screen.getByRole('log')
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(log, 'clientHeight', { configurable: true, value: 400 })
    Object.defineProperty(log, 'scrollTop', { configurable: true, writable: true, value: 0 })
    fireEvent.scroll(log)
    await advance(20_000)
    fireEvent.click(screen.getByRole('button', { name: /1 nouveau message/ }))
    expect(screen.queryByRole('button', { name: /nouveau message/ })).not.toBeInTheDocument()
    expect(log).toHaveFocus()
  })
})
