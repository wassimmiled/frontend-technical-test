import { MAX_MESSAGE_LENGTH, parseId, validateMessage } from '../messages'

describe('validateMessage', () => {
  it('rejects empty and whitespace-only messages', () => {
    expect(validateMessage('')).toEqual({ ok: false, reason: 'empty' })
    expect(validateMessage('  \n ')).toEqual({ ok: false, reason: 'empty' })
  })
  it('trims valid messages', () => {
    expect(validateMessage('  salut ')).toEqual({ ok: true, body: 'salut' })
  })
  it('rejects messages that are too long', () => {
    expect(validateMessage('a'.repeat(MAX_MESSAGE_LENGTH + 1))).toEqual({ ok: false, reason: 'too-long' })
  })
})

describe('parseId', () => {
  it('only accepts plain positive integers', () => {
    expect(parseId('12')).toBe(12)
    expect(parseId('1; DROP')).toBeNull()
    expect(parseId('-1')).toBeNull()
    expect(parseId(undefined)).toBeNull()
    expect(parseId(['1'])).toBeNull()
  })
})
