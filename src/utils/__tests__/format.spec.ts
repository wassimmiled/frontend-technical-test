import { formatDayLabel, formatLastMessage, formatListDate, formatTime, isSameDayTs, nowTs } from '../format'

const ts = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)

describe('format', () => {
  const now = new Date('2021-07-07T15:00:00')

  it('shows the time for today and the short date otherwise', () => {
    expect(formatListDate(ts('2021-07-07T09:04:00'), now)).toMatch(/09:04/)
    expect(formatListDate(ts('2021-05-06T09:04:00'), now)).toMatch(/6 mai/)
  })
  it('builds the "last message" label', () => {
    expect(formatLastMessage(ts('2021-07-07T09:04:00'), now)).toMatch(/aujourd’hui à 09:04/)
    expect(formatLastMessage(ts('2021-05-06T09:04:00'), now)).toMatch(/6 mai 2021/)
  })
  it('labels days relatively (today, yesterday), then with the full date', () => {
    expect(formatDayLabel(ts('2021-07-07T01:00:00'), now)).toBe('Aujourd’hui')
    expect(formatDayLabel(ts('2021-07-06T23:00:00'), now)).toBe('Hier')
    expect(formatDayLabel(ts('2021-05-06T09:04:00'), now)).toBe('6 mai 2021')
  })
  it('formats a time, and the current timestamp is in seconds', () => {
    expect(formatTime(ts('2021-07-07T09:04:00'))).toMatch(/09:04/)
    expect(Math.abs(nowTs() - Date.now() / 1000)).toBeLessThan(2)
  })
  it('compares days', () => {
    expect(isSameDayTs(ts('2021-07-07T01:00:00'), ts('2021-07-07T23:00:00'))).toBe(true)
    expect(isSameDayTs(ts('2021-07-07T01:00:00'), ts('2021-07-08T01:00:00'))).toBe(false)
  })
})
