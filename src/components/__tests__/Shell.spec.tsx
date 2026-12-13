import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { axe } from 'jest-axe'
import { mockFetch, res } from '../../../jest/testApi'
import { ConversationsProvider } from '../../context/ConversationsContext'
import { clearAsyncCache, useAsync } from '../../hooks/useAsync'
import { ApiError } from '../../lib/http'
import { ErrorBoundary } from '../ErrorBoundary'
import { Layout } from '../Layout'
import { OfflineBanner } from '../OfflineBanner'
import { ErrorState } from '../StateMessage'

const Boom = ({ crash }: { crash: boolean }) => {
  if (crash) throw new Error('boom')
  return <p>contenu sain</p>
}

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}))

describe('error boundaries', () => {
  it('the global one shows a recovery screen instead of a blank page', () => {
    render(<ErrorBoundary><Boom crash /></ErrorBoundary>)
    expect(screen.getByText('Une erreur est survenue')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeInTheDocument()
  })

  it('an inline one contains a crash to its pane and tries again when its resetKey changes (navigation)', () => {
    const { rerender } = render(<div><ErrorBoundary inline resetKey="a"><Boom crash /></ErrorBoundary><p>autre zone</p></div>)
    expect(screen.getByRole('alert')).toHaveTextContent('Cette partie de la page a rencontré un problème')
    expect(screen.getByText('autre zone')).toBeInTheDocument()
    rerender(<div><ErrorBoundary inline resetKey="b"><Boom crash={false} /></ErrorBoundary><p>autre zone</p></div>)
    expect(screen.getByText('contenu sain')).toBeInTheDocument()
  })
})

it('the offline banner appears when the browser goes offline and disappears when back online', () => {
  render(<OfflineBanner />)
  const go = (online: boolean) => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
    act(() => { window.dispatchEvent(new Event(online ? 'online' : 'offline')) })
  }
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  go(false)
  expect(screen.getByRole('alert')).toHaveTextContent(/hors ligne/)
  go(true)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

describe('Layout: exactly one <main> and one <h1> in the visible pane, in both modes', () => {
  beforeEach(() => {
    clearAsyncCache()
    mockFetch(() => res(200, []))
  })

  it('list screen: the list is <main> with the h1; the placeholder is a labelled aside; no axe violations', async () => {
    const { container } = render(<ConversationsProvider><Layout hasContent={false} /></ConversationsProvider>)
    expect(screen.getByRole('main', { name: 'Conversations' })).toHaveAttribute('id', 'main')
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Aperçu' })).toBeInTheDocument()
    await screen.findByText(/Aucune conversation/)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('conversation screen: the list becomes <nav>; the content is <main> and owns the single h1', async () => {
    render(<ConversationsProvider><Layout hasContent activeId={1}><h1>Jeremie - Vous</h1></Layout></ConversationsProvider>)
    expect(screen.getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    await screen.findByText(/Aucune conversation/)
  })
})

describe('failure UI', () => {
  it('ErrorState counts down while the circuit breaker is open, and only retries when it ends', () => {
    jest.useFakeTimers()
    const onRetry = jest.fn()
    render(<ErrorState error={new ApiError('unavailable', 503)} onRetry={onRetry} retryInMs={3000} />)
    const button = screen.getByRole('button', { name: 'Réessayer dans 3 s' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    act(() => button.click())
    expect(onRetry).not.toHaveBeenCalled()
    for (let i = 0; i < 3; i++) act(() => { jest.advanceTimersByTime(1000) })
    act(() => screen.getByRole('button', { name: 'Réessayer' }).click())
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('status').some(s => s.textContent === 'Vous pouvez réessayer.')).toBe(true)
    jest.useRealTimers()
  })

  it('an offline error promises an automatic reload, and useAsync really retries when the browser is back online', async () => {
    render(<ErrorState error={new ApiError('network')} onRetry={jest.fn()} />)
    expect(screen.getByText(/se rechargera d’elle-même/)).toBeInTheDocument()

    const fn = jest.fn().mockRejectedValueOnce(new ApiError('network')).mockResolvedValueOnce('recovered')
    const { result } = renderHook(() => useAsync(fn, []))
    await waitFor(() => expect(result.current.error?.kind).toBe('network'))
    act(() => { window.dispatchEvent(new Event('online')) })
    await waitFor(() => expect(result.current.data).toBe('recovered'))
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
