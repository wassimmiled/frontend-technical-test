import { conversation as conv, mockFetch, res } from '../../../jest/testApi'
import { createConversation, createMessage, getConversations, getMessages, getUsers } from '../api'
import { request } from '../http'

describe('reads', () => {
  it('retries a GET on 503 then succeeds; gives up after 3 attempts', async () => {
    const fn = mockFetch(() => res(503, {}))
    await expect(getConversations(1)).rejects.toMatchObject({ kind: 'server' })
    expect(fn).toHaveBeenCalledTimes(3)
    fn.mockReset().mockResolvedValueOnce(res(503, {})).mockResolvedValueOnce(res(200, [conv]))
    await expect(getConversations(1)).resolves.toEqual([conv])
  })

  it('treats 404 as an empty list, drops malformed items, and rejects a non-array', async () => {
    mockFetch(() => res(404, {}))
    await expect(getConversations(1)).resolves.toEqual([])
    mockFetch(() => res(200, [conv, { id: 'x' }, null]))
    await expect(getConversations(1)).resolves.toEqual([conv])
    mockFetch(() => res(200, { oops: true }))
    await expect(getConversations(1)).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('honours Retry-After on 429 (then succeeds)', async () => {
    mockFetch(jest.fn().mockResolvedValueOnce(res(429, {}, { 'Retry-After': '0.01' })).mockResolvedValueOnce(res(200, [conv])))
    await expect(getConversations(1)).resolves.toEqual([conv])
  })

  it('rejects oversized responses, caps lists at 5000 items and message bodies at 5000 characters', async () => {
    mockFetch(() => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => '[' + '"x",'.repeat(600_000) + '"x"]' }) as unknown as Response)
    await expect(getConversations(1)).rejects.toMatchObject({ kind: 'invalid-response' })
    mockFetch(() => res(200, Array.from({ length: 6000 }, (_, i) => ({ ...conv, id: i + 1 }))))
    expect(await getConversations(1)).toHaveLength(5000)
    mockFetch(() => res(200, [{ id: 1, conversationId: 1, authorId: 1, timestamp: 1, body: 'a'.repeat(9000) }]))
    expect((await getMessages(1))[0].body).toHaveLength(5000)
  })
})

describe('writes', () => {
  it('never retries a POST, and reports a rate limit with its delay', async () => {
    const fn = mockFetch(() => res(429, {}, { 'Retry-After': '2' }))
    await expect(request('/x', { method: 'POST', body: {} })).rejects.toMatchObject({ kind: 'rate-limited', retryAfterMs: 2000 })
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('sends the idempotency key and prefers the entity stored by the server', async () => {
    const fn = mockFetch(() => res(201, { id: 42, conversationId: 1, authorId: 1, timestamp: 1_700_000_000, body: 'x', clientId: 'c1' }))
    const input = { conversationId: 1, authorId: 1, body: 'x', timestamp: 5, clientId: 'c1' }
    expect(await createMessage(input)).toMatchObject({ id: 42, timestamp: 1_700_000_000 })
    expect(JSON.parse(String(fn.mock.calls[0][1]?.body))).toMatchObject({ clientId: 'c1' })
    mockFetch(() => res(201, { id: 9, conversationId: 999, authorId: 1, timestamp: 1, body: 'x' })) // another conversation: ignored
    expect(await createMessage(input)).toMatchObject({ id: 9, conversationId: 1, timestamp: 5 })
  })

  it('creates a conversation: the stored entity wins, with a fallback built from the input and the new id', async () => {
    const input = { senderId: 1, senderNickname: 'Thibaut', recipientId: 2, recipientNickname: 'Jeremie', lastMessageTimestamp: 5 }
    mockFetch(() => res(200, { ...input, id: 8, lastMessageTimestamp: 99 }))
    expect(await createConversation(input)).toMatchObject({ id: 8, lastMessageTimestamp: 99 })
    mockFetch(() => res(200, { id: 9 }))
    expect(await createConversation(input)).toEqual({ ...input, id: 9 })
  })
})

describe('users and cancellation', () => {
  it('keeps only the public fields of a user (the token is never exposed to the UI)', async () => {
    mockFetch(() => res(200, [{ id: 1, nickname: 'Thibaut', token: 'secret' }, { id: 'bad' }]))
    expect(await getUsers()).toEqual([{ id: 1, nickname: 'Thibaut' }])
  })

  it('stops waiting between retries when the caller aborts (e.g. the user left the screen)', async () => {
    mockFetch(() => res(503, {}))
    const controller = new AbortController()
    const pending = request('/x', { signal: controller.signal })
    setTimeout(() => controller.abort(), 20)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('circuit breaker', () => {
  afterEach(() => jest.restoreAllMocks())
  const post = () => request('/x', { method: 'POST', body: {} })

  it('opens after 5 consecutive failures, fails fast, then lets a trial through after the cooldown', async () => {
    const fn = mockFetch(() => res(503, {}))
    for (let i = 0; i < 5; i++) await expect(post()).rejects.toMatchObject({ kind: 'server' })
    await expect(getConversations(1)).rejects.toMatchObject({ kind: 'unavailable' })
    expect(fn).toHaveBeenCalledTimes(5) // nothing was sent while open
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 11_000)
    fn.mockResolvedValue(res(200, [conv]))
    await expect(getConversations(1)).resolves.toEqual([conv])
  })

  it('is not tripped by client errors', async () => {
    mockFetch(() => res(400, {}))
    for (let i = 0; i < 8; i++) await expect(post()).rejects.toMatchObject({ kind: 'client' })
    mockFetch(() => res(200, [conv]))
    await expect(getConversations(1)).resolves.toEqual([conv])
  })
})
