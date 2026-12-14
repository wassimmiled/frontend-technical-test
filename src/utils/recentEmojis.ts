import { isKnownEmoji } from './emojis'

const KEY = 'recent-emojis'
const MAX_RECENT = 16

// localStorage can be unavailable (private mode, quota, SSR) or contain anything: never trust it.
export function getRecentEmojis(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isKnownEmoji).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

// Puts an emoji first in the recent list (no duplicates, capped).
export function addRecentEmoji(emoji: string): void {
  if (!isKnownEmoji(emoji)) return
  try {
    const next = [emoji, ...getRecentEmojis().filter(x => x !== emoji)].slice(0, MAX_RECENT)
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // best effort only
  }
}
