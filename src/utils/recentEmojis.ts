import { isKnownEmoji } from './emojis'

const KEY = 'recent-emojis'
const MAX_RECENT = 16

/**
 * localStorage can be unavailable (private mode, quota, SSR) or contain anything: never trust it.
 *
 * @returns The recent emojis, most recent first (empty if storage is unavailable or corrupt).
 */
export function getRecentEmojis(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isKnownEmoji).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

/**
 * Puts an emoji first in the recent list (no duplicates, capped).
 *
 * @param emoji - The emoji just used; ignored if it is not in the picker.
 */
export function addRecentEmoji(emoji: string): void {
  if (!isKnownEmoji(emoji)) return
  try {
    const next = [emoji, ...getRecentEmojis().filter(x => x !== emoji)].slice(0, MAX_RECENT)
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // best effort only
  }
}
