import { act, renderHook, waitFor } from '@testing-library/react'
import { ApiError } from '../../lib/http'
import { clearAsyncCache, prefetch, useAsync } from '../useAsync'

beforeEach(clearAsyncCache)

describe('useAsync', () => {
  it('loads data', async () => {
    const { result } = renderHook(() => useAsync(async () => 'ok', []))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.data).toBe('ok'))
  })

  it('exposes errors and can reload', async () => {
    const fn = jest.fn().mockRejectedValueOnce(new ApiError('server', 503)).mockResolvedValueOnce('back')
    const { result } = renderHook(() => useAsync(fn, []))
    await waitFor(() => expect(result.current.error?.kind).toBe('server'))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.data).toBe('back'))
  })

  it('serves cached data instantly, then revalidates', async () => {
    const first = renderHook(() => useAsync(async () => 'v1', [], 'k'))
    await waitFor(() => expect(first.result.current.data).toBe('v1'))
    first.unmount()

    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    const second = renderHook(() => useAsync(async () => 'v2', [], 'k'))
    expect(second.result.current).toMatchObject({ data: 'v1', loading: false })
    await waitFor(() => expect(second.result.current.data).toBe('v2'))
    jest.restoreAllMocks()
  })

  it('skips the network when the cached entry is fresh', async () => {
    const fn = jest.fn().mockResolvedValue('v1')
    const first = renderHook(() => useAsync(fn, [], 'fresh'))
    await waitFor(() => expect(first.result.current.data).toBe('v1'))
    first.unmount()
    renderHook(() => useAsync(fn, [], 'fresh'))
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('shares one request between prefetch and the component', async () => {
    const fn = jest.fn().mockResolvedValue('p')
    prefetch('pf', fn)
    prefetch('pf', fn)
    const { result } = renderHook(() => useAsync(fn, [], 'pf'))
    await waitFor(() => expect(result.current.data).toBe('p'))
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('keeps stale data when the background refresh fails', async () => {
    const first = renderHook(() => useAsync(async () => 'v1', [], 'k2'))
    await waitFor(() => expect(first.result.current.data).toBe('v1'))
    first.unmount()
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    const second = renderHook(() => useAsync(() => Promise.reject(new ApiError('network')), [], 'k2'))
    await new Promise(r => setTimeout(r, 20))
    expect(second.result.current.data).toBe('v1')
    expect(second.result.current.error).toBeUndefined()
    jest.restoreAllMocks()
  })

  it('ignores responses that arrive after unmount', async () => {
    let resolve!: (v: string) => void
    const { result, unmount } = renderHook(() => useAsync(() => new Promise<string>(r => (resolve = r)), []))
    unmount()
    resolve('late')
    expect(result.current.data).toBeUndefined()
  })
})
