import { conversation as conv, mockFetch, res } from '../../../jest/testApi'
import { createMessage, getConversations, getMessages } from '../api'
import { ApiError, request } from '../http'

const post = (path = '/x') => request(path, { method: 'POST', body: {} })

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
    await expect(getConversations(1)).rejects.toBeInstanceOf(ApiError)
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
    await expect(post()).rejects.toMatchObject({ kind: 'rate-limited', retryAfterMs: 2000 })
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
})

describe('circuit breaker', () => {
  afterEach(() => jest.restoreAllMocks())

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

describe('early fetch (responses prefetched while the JS loads)', () => {
  type Stash = Record<string, { at: number; promise: Promise<Response> }>
  const setStash = (s?: Stash) => { (window as unknown as { __earlyFetch?: Stash }).__earlyFetch = s }
  const entry = (promise: Promise<Response>, age = 0) => ({ '/conversations/1': { at: Date.now() - age, promise } })
  afterEach(() => setStash())

  it('is used once instead of a new request, then consumed', async () => {
    const fn = mockFetch(() => res(200, [conv]))
    setStash(entry(Promise.resolve(res(200, [{ ...conv, id: 7 }]))))
    await expect(getConversations(1)).resolves.toEqual([{ ...conv, id: 7 }])
    expect(fn).not.toHaveBeenCalled()
    await getConversations(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['is stale', () => entry(Promise.resolve(res(200, [{ ...conv, id: 7 }])), 60_000)],
    ['failed', () => entry(Promise.reject(new TypeError('network')))],
    ['answered 503', () => entry(Promise.resolve(res(503, {})))],
  ])('falls back to a normal request when the prefetch %s', async (_name, makeStash) => {
    const fn = mockFetch(() => res(200, [conv]))
    setStash(makeStash())
    await expect(getConversations(1)).resolves.toEqual([conv])
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('never serves POSTs', async () => {
    const fn = mockFetch(() => res(200, { id: 5 }))
    setStash({ '/x': { at: Date.now(), promise: Promise.resolve(res(200, { id: 1 })) } })
    await post()
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
