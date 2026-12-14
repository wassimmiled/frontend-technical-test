// API timestamps are in seconds.
const toDate = (ts: number) => new Date(ts * 1000)
const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const longDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

// List row: the time if today, otherwise a short date ("3 juil.").
export function formatListDate(ts: number, now = new Date()): string {
  const d = toDate(ts)
  return isSameDay(d, now) ? time.format(d) : shortDate.format(d)
}

// Header line: "Dernier message aujourd’hui à 14:05" or with the full date.
export function formatLastMessage(ts: number, now = new Date()): string {
  const d = toDate(ts)
  if (isSameDay(d, now)) return `Dernier message aujourd’hui à ${time.format(d)}`
  return `Dernier message le ${longDate.format(d)} à ${time.format(d)}`
}

// Time of day of a message ("14:05").
export const formatTime = (ts: number): string => time.format(toDate(ts))
// Day separator in a thread: Aujourd’hui, Hier, or the full date.
export function formatDayLabel(ts: number, now = new Date()): string {
  const d = toDate(ts)
  if (isSameDay(d, now)) return 'Aujourd’hui'
  return isSameDay(d, new Date(now.getTime() - 86_400_000)) ? 'Hier' : longDate.format(d)
}
export const isSameDayTs = (a: number, b: number): boolean => isSameDay(toDate(a), toDate(b))
// Current time in seconds, the unit the API uses.
export const nowTs = (): number => Math.floor(Date.now() / 1000)
