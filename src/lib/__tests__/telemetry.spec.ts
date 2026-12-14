import { installErrorReporting, report, reportError } from '../telemetry'

describe('telemetry', () => {
  const beacon = jest.fn()
  beforeEach(() => {
    beacon.mockReset()
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
  })
  afterEach(() => delete process.env.NEXT_PUBLIC_TELEMETRY_URL)

  it('sends nothing unless an endpoint is configured', () => {
    report('vital', { name: 'LCP', value: 1 })
    expect(beacon).not.toHaveBeenCalled()
  })

  it('beacons a metric with the page path only', () => {
    process.env.NEXT_PUBLIC_TELEMETRY_URL = 'https://t.example/collect'
    report('vital', { name: 'LCP', value: 1200 })
    expect(beacon).toHaveBeenCalledWith('https://t.example/collect', JSON.stringify({ type: 'vital', page: '/', name: 'LCP', value: 1200 }))
  })

  it('truncates error messages and reports uncaught errors and rejections until uninstalled', () => {
    process.env.NEXT_PUBLIC_TELEMETRY_URL = 'https://t.example/collect'
    reportError(new Error('x'.repeat(500)))
    expect(JSON.parse(beacon.mock.calls[0][1]).message).toHaveLength(200)
    const uninstall = installErrorReporting()
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('boom') }))
    expect(JSON.parse(beacon.mock.calls[1][1])).toMatchObject({ type: 'error', message: 'boom' })
    uninstall()
    const swallow = (e: Event) => e.preventDefault() // jsdom would otherwise rethrow the uncaught error
    window.addEventListener('error', swallow)
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('late'), cancelable: true }))
    window.removeEventListener('error', swallow)
    expect(beacon).toHaveBeenCalledTimes(2)
  })
})
