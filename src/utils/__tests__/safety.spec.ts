import { sanitizeMessage, validateMessage, MAX_MESSAGE_LINES } from '../messages'
import { createRateLimiter } from '../rateLimiter'

describe('sanitizeMessage', () => {
  it('removes control characters but keeps tabs and newlines', () => {
    expect(sanitizeMessage('a\u0000b\u0007c\u001Bd\u007Fe')).toBe('abcde')
    expect(sanitizeMessage('a\tb\nc')).toBe('a\tb\nc')
  })

  it('removes bidi overrides and zero-width characters (spoofing)', () => {
    expect(sanitizeMessage('pay\u202Egnp.exe\u200B\u2066\uFEFF now')).toBe('paygnp.exe now')
  })

  it('keeps emoji ZWJ sequences intact', () => {
    const family = '\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67'
    expect(sanitizeMessage(family)).toBe(family)
  })

  it('normalises line endings, collapses blank-line floods and trims', () => {
    expect(sanitizeMessage('  a\r\nb\rc\n\n\n\n\nd  ')).toBe('a\nb\nc\n\nd')
  })

  it('applies NFC normalisation', () => {
    expect(sanitizeMessage('e\u0301')).toBe('\u00E9')
  })
})

describe('validateMessage safety rules', () => {
  it('rejects messages made only of invisible characters', () => {
    expect(validateMessage('\u200B\u202E')).toEqual({ ok: false, reason: 'empty' })
  })
  it('rejects too many lines', () => {
    expect(validateMessage(Array(MAX_MESSAGE_LINES + 1).fill('x').join('\n'))).toEqual({ ok: false, reason: 'too-many-lines' })
    expect(validateMessage(Array(MAX_MESSAGE_LINES).fill('x').join('\n')).ok).toBe(true)
  })
  it('measures length after sanitising', () => {
    expect(validateMessage('a'.repeat(1000) + '\u200B')).toMatchObject({ ok: true })
  })
})

describe('createRateLimiter', () => {
  it('allows a burst, then refuses with a retry delay, then refills over time', () => {
    let t = 0
    const rl = createRateLimiter({ capacity: 3, refillPerSecond: 1, now: () => t })
    expect([rl.tryTake().ok, rl.tryTake().ok, rl.tryTake().ok]).toEqual([true, true, true])
    expect(rl.tryTake()).toEqual({ ok: false, retryAfterMs: 1000 })
    t = 500
    expect(rl.tryTake()).toEqual({ ok: false, retryAfterMs: 500 })
    t = 1000
    expect(rl.tryTake().ok).toBe(true)
  })
  it('never accumulates more than its capacity', () => {
    let t = 0
    const rl = createRateLimiter({ capacity: 2, refillPerSecond: 10, now: () => t })
    t = 60_000
    expect([rl.tryTake().ok, rl.tryTake().ok, rl.tryTake().ok]).toEqual([true, true, false])
  })
})
