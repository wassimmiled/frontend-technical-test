/** @jest-environment node */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { createMiddleware } = require('../middleware/conversations')

const DB = {
  conversations: [{ id: 1, senderId: 1, senderNickname: 'Thibaut', recipientId: 2, recipientNickname: 'Jeremie', lastMessageTimestamp: 1 }],
  messages: [{ id: 1, conversationId: 1, authorId: 1, timestamp: 1, body: 'hello', clientId: 'existing-client-id' }],
  users: [
    { id: 1, nickname: 'Thibaut', token: 'secret1' },
    { id: 2, nickname: 'Jeremie', token: 'secret2' },
    { id: 3, nickname: 'Patrick', token: 'secret3' },
  ],
}

let dbPath
beforeEach(() => {
  dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mw-')), 'db.json')
  fs.writeFileSync(dbPath, JSON.stringify(DB))
})

const mockRes = () => {
  const res = { headers: {}, statusCode: 200, body: undefined, handlers: {} }
  res.setHeader = (k, v) => { res.headers[k] = v }
  res.status = c => { res.statusCode = c; return res }
  res.json = b => { res.body = b; res.sent = true; return res }
  res.jsonp = b => { res.body = b; res.sent = true; return res }
  res.on = (e, fn) => { res.handlers[e] = fn }
  return res
}

const run = (mw, { method = 'GET', path: p = '/', query = {}, body, ip = '1.1.1.1', url } = {}) => {
  const req = { method, path: p, query, body, ip, url: url || p + '?x' }
  const res = mockRes()
  const next = jest.fn()
  mw(req, res, next)
  return { req, res, next }
}

const make = (opts = {}) => createMiddleware({ dbPath, now: () => 1_700_000_000_000, flakyRate: 0, ...opts })

describe('POST /messages', () => {
  const post = (mw, body, query = { conversationId: '1' }) => run(mw, { method: 'POST', path: '/messages', query, body })

  it('accepts a valid message and rewrites the body (whitelist + server timestamp)', () => {
    const { req, next, res } = post(make(), { body: '  salut  ', authorId: 1, id: 999, timestamp: 5, isAdmin: true, clientId: 'abcdefgh-1234' })
    expect(next).toHaveBeenCalled()
    expect(res.sent).toBeUndefined()
    expect(req.body).toEqual({ conversationId: 1, authorId: 1, body: 'salut', timestamp: 1_700_000_000, clientId: 'abcdefgh-1234' })
  })

  it.each([
    ['non-object body', 'nope', 400],
    ['array body', [], 400],
    ['missing body text', { authorId: 1 }, 400],
    ['non-string text', { body: { $ne: 1 }, authorId: 1 }, 400],
    ['blank text', { body: '   ', authorId: 1 }, 400],
    ['text of only invisible chars', { body: '​‮', authorId: 1 }, 400],
    ['too long', { body: 'a'.repeat(1001), authorId: 1 }, 400],
    ['too many lines', { body: Array(25).fill('x').join('\n'), authorId: 1 }, 400],
    ['non-integer author', { body: 'hi', authorId: '1' }, 400],
    ['negative author', { body: 'hi', authorId: -1 }, 400],
    ['bad clientId', { body: 'hi', authorId: 1, clientId: '../../etc' }, 400],
    ['author not in the conversation', { body: 'hi', authorId: 3 }, 403],
  ])('rejects: %s', (_name, body, status) => {
    const { res, next } = post(make(), body)
    expect(res.statusCode).toBe(status)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects unknown conversations and invalid ids', () => {
    expect(post(make(), { body: 'hi', authorId: 1 }, { conversationId: '42' }).res.statusCode).toBe(404)
    expect(post(make(), { body: 'hi', authorId: 1 }, { conversationId: 'abc' }).res.statusCode).toBe(400)
    expect(post(make(), { body: 'hi', authorId: 1 }, { conversationId: '1 OR 1=1' }).res.statusCode).toBe(400)
  })

  it('is idempotent: replaying a clientId returns the stored message without a new write', () => {
    const { res, next } = post(make(), { body: 'hello', authorId: 1, clientId: 'existing-client-id' })
    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ id: 1, body: 'hello' })
  })

  it('rejects a concurrent duplicate while the first request is still in flight', () => {
    const mw = make()
    const first = post(mw, { body: 'x', authorId: 1, clientId: 'concurrent-id-1' })
    expect(first.next).toHaveBeenCalled()
    expect(post(mw, { body: 'x', authorId: 1, clientId: 'concurrent-id-1' }).res.statusCode).toBe(409)
    first.res.handlers.finish()
    expect(post(mw, { body: 'x', authorId: 1, clientId: 'concurrent-id-1' }).next).toHaveBeenCalled()
  })
})

describe('POST /conversations', () => {
  const post = (mw, body, query = { senderId: '1' }) => run(mw, { method: 'POST', path: '/conversations', query, body })

  it('takes nicknames from the users table, not from the client', () => {
    const { req, next } = post(make(), { recipientId: 3, recipientNickname: 'EVIL', senderNickname: 'EVIL', id: 50 })
    expect(next).toHaveBeenCalled()
    expect(req.body).toEqual({ senderId: 1, senderNickname: 'Thibaut', recipientId: 3, recipientNickname: 'Patrick', lastMessageTimestamp: 1_700_000_000 })
  })

  it('returns the existing conversation instead of duplicating it (either direction)', () => {
    const { res, next } = post(make(), { recipientId: 1 }, { senderId: '2' })
    expect(next).not.toHaveBeenCalled()
    expect(res.body.id).toBe(1)
  })

  it.each([
    ['self conversation', { recipientId: 1 }, { senderId: '1' }, 400],
    ['invalid recipient', { recipientId: 'x' }, { senderId: '1' }, 400],
    ['unknown user', { recipientId: 99 }, { senderId: '1' }, 404],
    ['invalid sender', { recipientId: 2 }, { senderId: 'abc' }, 400],
    ['bad body', null, { senderId: '1' }, 400],
  ])('rejects: %s', (_n, body, query, status) => {
    const { res, next } = post(make(), body, query)
    expect(res.statusCode).toBe(status)
    expect(next).not.toHaveBeenCalled()
  })
})

describe('rate limiting, methods and data exposure', () => {
  it('returns 429 with Retry-After once the per-IP write budget is exhausted, per IP and window', () => {
    let t = 0
    const mw = make({ now: () => t, rateLimit: { windowMs: 10000, writeMax: 3, readMax: 100 } })
    const send = ip => run(mw, { method: 'POST', path: '/messages', query: { conversationId: '1' }, body: { body: 'a', authorId: 1 }, ip })
    expect([1, 2, 3].map(() => send('9.9.9.9').res.statusCode)).toEqual([200, 200, 200])
    const blocked = send('9.9.9.9').res
    expect(blocked.statusCode).toBe(429)
    expect(Number(blocked.headers['Retry-After'])).toBeGreaterThan(0)
    expect(send('8.8.8.8').res.statusCode).toBe(200)
    t = 10001
    expect(send('9.9.9.9').res.statusCode).toBe(200)
  })

  it('reads have their own, larger budget', () => {
    const mw = make({ rateLimit: { windowMs: 10000, writeMax: 1, readMax: 3 } })
    const get = () => run(mw, { method: 'GET', path: '/messages', query: { conversationId: '1' } }).res.statusCode
    expect([get(), get(), get(), get()]).toEqual([200, 200, 200, 429])
  })

  it('blocks PUT and PATCH', () => {
    expect(run(make(), { method: 'PUT', path: '/messages' }).res.statusCode).toBe(405)
    expect(run(make(), { method: 'PATCH', path: '/conversations' }).res.statusCode).toBe(405)
  })

  it('strips tokens from user responses', () => {
    const { res, next } = run(make(), { method: 'GET', path: '/users' })
    expect(next).toHaveBeenCalled()
    res.jsonp(DB.users)
    expect(res.body).toEqual([{ id: 1, nickname: 'Thibaut' }, { id: 2, nickname: 'Jeremie' }, { id: 3, nickname: 'Patrick' }])
  })

  it('lists conversations where the user is sender or recipient, reading the db fresh', () => {
    const mw = make()
    expect(run(mw, { path: '/conversations', query: { senderId: '2' }, url: '/conversations?senderId=2' }).res.body).toHaveLength(1)
    fs.writeFileSync(dbPath, JSON.stringify({ ...DB, conversations: [] }))
    expect(run(mw, { path: '/conversations', query: { senderId: '2' }, url: '/conversations?senderId=2' }).res.body).toEqual([])
  })

  it('sets nosniff and simulates outages with FLAKY_RATE', () => {
    expect(run(make(), {}).res.headers['X-Content-Type-Options']).toBe('nosniff')
    expect(run(make({ flakyRate: 1 }), {}).res.statusCode).toBe(503)
  })
})
