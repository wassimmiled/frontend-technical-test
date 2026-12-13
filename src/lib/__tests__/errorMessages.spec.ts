import { ApiError } from '../http'
import { describeSendError } from '../errorMessages'

it('gives a distinct, plain-language cause for each failure', () => {
  const kinds = ['network', 'timeout', 'rate-limited', 'unavailable', 'server', 'client', 'invalid-response'] as const
  const texts = kinds.map(k => describeSendError(new ApiError(k)))
  expect(new Set(texts).size).toBe(kinds.length)
  expect(describeSendError(new ApiError('client', 403))).toMatch(/ne pouvez pas écrire/)
  expect(describeSendError(new ApiError('client', 400))).toMatch(/refusé/)
})
