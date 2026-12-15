const path = require('path')
const fs = require('fs')

// Mock API hardening. json-server itself validates nothing, so the rules a real backend must enforce live here:
// strict input validation, authorship checks, idempotent POSTs (clientId), server-side timestamps and names,
// per-IP rate limiting, no PUT/PATCH, and no user tokens in responses.

const MAX_BODY = 1000
const MAX_LINES = 20
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g
const INVISIBLE_CHARS = /[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g
const CLIENT_ID = /^[A-Za-z0-9_-]{8,64}$/

/**
 * Same cleaning as the client (src/utils/messages.ts): the server never trusts what the browser already did.
 *
 * @param text - Raw message text.
 * @returns The cleaned text.
 */
const sanitize = text =>
  text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS, '')
    .replace(INVISIBLE_CHARS, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/**
 * A positive integer id (rejects NaN, 0, negatives, floats and strings).
 *
 * @param n - Any value.
 * @returns True for a positive safe integer.
 */
const isId = n => Number.isSafeInteger(n) && n > 0
/**
 * Is this a plain JSON object?
 *
 * @param v - Any value.
 * @returns True for an object that is not null or an array.
 */
const isPlainObject = v => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The cleaned fields of a new message, or the reason it is refused.
 *
 * @param raw - The request body.
 * @returns `{ text, authorId, clientId }` if valid, otherwise `{ error }`.
 */
function checkMessage(raw) {
  if (!isPlainObject(raw)) return { error: 'Invalid body' }
  const { body, authorId, clientId } = raw
  if (typeof body !== 'string') return { error: 'body must be a string' }
  const text = sanitize(body)
  if (!text) return { error: 'body must not be empty' }
  if (text.length > MAX_BODY) return { error: 'body too long' }
  if (text.split('\n').length > MAX_LINES) return { error: 'too many lines' }
  if (!isId(authorId)) return { error: 'Invalid authorId' }
  if (clientId !== undefined && !(typeof clientId === 'string' && CLIENT_ID.test(clientId))) return { error: 'Invalid clientId' }
  return { text, authorId, clientId }
}

/**
 * Builds the middleware. Every dependency (db file, clock, rate limits, failure rate) is injectable so the unit
 * tests can drive it without a server.
 *
 * @param options.dbPath - Path of the database file.
 * @param options.now - Clock in milliseconds (injectable for tests).
 * @param options.flakyRate - Share of requests (0 to 1) answered with a 503, to simulate outages.
 * @param options.rateLimit - `{ windowMs, writeMax, readMax }` per IP.
 * @returns An Express middleware for json-server.
 */
function createMiddleware({
  dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'db.json'),
  now = Date.now,
  flakyRate = Number(process.env.FLAKY_RATE) || 0,
  rateLimit = {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 10000,
    writeMax: Number(process.env.RATE_LIMIT_WRITES) || 30,
    readMax: Number(process.env.RATE_LIMIT_READS) || 300,
  },
} = {}) {
  /**
   * Reads the database file on every request: a static require() would hide data created after startup.
   *
   * @returns The parsed database file (read again on every call).
   */
  const readDb = () => JSON.parse(fs.readFileSync(dbPath, 'utf8'))
  const inFlight = new Set() // (conversation, clientId) pairs being stored right now
  const hits = new Map() // rate limit counters per IP and kind

  /**
   * Fixed-window limiter per IP and kind (read/write); bounded so it can't be used to exhaust memory.
   *
   * @param req - The request.
   * @param res - The response (receives the 429 when the budget is spent).
   * @returns True if the request was refused.
   */
  function limited(req, res) {
    const write = req.method !== 'GET' && req.method !== 'HEAD'
    const max = write ? rateLimit.writeMax : rateLimit.readMax
    const key = (req.ip || 'unknown') + (write ? ':w' : ':r')
    const t = now()
    let entry = hits.get(key)
    if (!entry || t - entry.start >= rateLimit.windowMs) {
      entry = { start: t, count: 0 }
      if (hits.size > 10000) hits.delete(hits.keys().next().value)
      hits.set(key, entry)
    }
    entry.count += 1
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.start + rateLimit.windowMs - t) / 1000))))
      res.status(429).json({ error: 'Too many requests' })
      return true
    }
    return false
  }

  /**
   * JSON error answer.
   *
   * @param res - The response.
   * @param status - HTTP status.
   * @param error - Message returned in the JSON body.
   */
  const bad = (res, status, error) => res.status(status).json({ error })

  /**
   * POST /messages/:id. Validates, checks the author belongs to the conversation, de-duplicates by clientId, then
   * passes a whitelisted body (with a server timestamp) on to json-server, which stores it.
   *
   * @param req - POST /messages/:id request.
   * @param res - The response.
   * @param next - Hands the cleaned request to json-server.
   */
  function postMessage(req, res, next) {
    const conversationId = Number(req.query.conversationId)
    if (!isId(conversationId)) return bad(res, 400, 'Invalid conversation id')
    const { error, text, authorId, clientId } = checkMessage(req.body)
    if (error) return bad(res, 400, error)

    const db = readDb()
    const conversation = (db.conversations || []).find(c => c.id === conversationId)
    if (!conversation) return bad(res, 404, 'Conversation not found')
    if (authorId !== conversation.senderId && authorId !== conversation.recipientId) return bad(res, 403, 'Not a participant')

    if (clientId) {
      // Idempotency: the same (conversation, clientId) never creates a second message.
      const existing = (db.messages || []).find(m => m.conversationId === conversationId && m.clientId === clientId)
      if (existing) return res.status(200).json(existing)
      const key = conversationId + ':' + clientId
      if (inFlight.has(key)) return bad(res, 409, 'Duplicate request in flight')
      inFlight.add(key)
      res.on('finish', () => inFlight.delete(key))
      res.on('close', () => inFlight.delete(key))
    }

    // Whitelist + server-authoritative timestamp: clients can't set ids, timestamps or extra fields.
    req.body = { conversationId, authorId, body: text, timestamp: Math.floor(now() / 1000), ...(clientId ? { clientId } : {}) }
    next()
  }

  /**
   * POST /conversations/:id. Reuses an existing conversation between the two users, else creates one with
   * nicknames taken from the users table.
   *
   * @param req - POST /conversations/:id request.
   * @param res - The response.
   * @param next - Hands the cleaned request to json-server.
   */
  function postConversation(req, res, next) {
    const senderId = Number(req.query.senderId)
    if (!isId(senderId)) return bad(res, 400, 'Invalid sender id')
    if (!isPlainObject(req.body)) return bad(res, 400, 'Invalid body')
    const { recipientId } = req.body
    if (!isId(recipientId)) return bad(res, 400, 'Invalid recipientId')
    if (recipientId === senderId) return bad(res, 400, 'Cannot talk to yourself')

    const db = readDb()
    const sender = (db.users || []).find(u => u.id === senderId)
    const recipient = (db.users || []).find(u => u.id === recipientId)
    if (!sender || !recipient) return bad(res, 404, 'Unknown user')

    const existing = (db.conversations || []).find(
      c => (c.senderId === senderId && c.recipientId === recipientId) || (c.senderId === recipientId && c.recipientId === senderId)
    )
    if (existing) return res.status(200).json(existing)

    // Names come from the users table, not from the client (no spoofing).
    req.body = {
      senderId,
      senderNickname: sender.nickname,
      recipientId,
      recipientNickname: recipient.nickname,
      lastMessageTimestamp: Math.floor(now() / 1000),
    }
    next()
  }

  /**
   * Removes the `token` field from any user object in a response, however deeply nested in arrays.
   *
   * @param data - A response body.
   * @returns The same data without any `token` field.
   */
  const stripTokens = data =>
    Array.isArray(data) ? data.map(stripTokens) : isPlainObject(data) ? Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'token')) : data

  /**
   * GET /users: same answer without tokens.
   *
   * @param req - GET /users request.
   * @param res - The response (its JSON is wrapped to remove tokens).
   * @param next - Continues to json-server.
   */
  function publicUsers(req, res, next) {
    const original = res.jsonp.bind(res)
    res.jsonp = data => original(stripTokens(data))
    next()
  }

  // "METHOD /path" -> handler.
  const routes = { 'POST /messages': postMessage, 'POST /conversations': postConversation, 'GET /users': publicUsers, 'GET /user': publicUsers }

  /**
   * Order: security header, simulated failures, rate limit, blocked methods, route handlers, own conversations query.
   *
   * @param req - The request.
   * @param res - The response.
   * @param next - Continues to the next handler.
   */
  return function middleware(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.method === 'OPTIONS') return next()

    if (flakyRate > 0 && Math.random() < flakyRate) return bad(res, 503, 'Unavailable')
    if (limited(req, res)) return

    if (req.method === 'PUT' || req.method === 'PATCH') return bad(res, 405, 'Method not allowed')

    const route = routes[`${req.method} ${req.path}`]
    if (route) return route(req, res, next)

    // Both conversations where the user is sender or recipient
    if (req.method === 'GET' && /conversations/.test(req.url)) {
      const userId = req.query && req.query.senderId
      const result = (readDb().conversations || []).filter(c => c.senderId == userId || c.recipientId == userId)
      return res.status(200).json(result)
    }

    next()
  }
}

// The default instance json-server loads; createMiddleware stays reachable for tests.
const middleware = createMiddleware()
middleware.createMiddleware = createMiddleware
module.exports = middleware
