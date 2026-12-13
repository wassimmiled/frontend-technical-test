import '@testing-library/jest-dom'
import { toHaveNoViolations } from 'jest-axe'
import { resetCircuitBreaker } from '../src/lib/http'

expect.extend(toHaveNoViolations)
beforeEach(() => resetCircuitBreaker())

// next/link needs the Next router; tests only need a real <a> that keeps its props (aria-label, aria-current...).
jest.mock('next/link', () => {
  const React = require('react')
  return { __esModule: true, default: ({ children, href, ...props }) => React.createElement('a', { href, ...props }, children) }
})
