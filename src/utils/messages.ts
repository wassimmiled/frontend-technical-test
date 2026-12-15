// Limits shared with the API middleware (src/server/middleware/conversations.js): keep both in sync.
export const MAX_MESSAGE_LENGTH = 1000
export const MAX_MESSAGE_LINES = 20

export type MessageValidation =
  | { ok: true; body: string }
  | { ok: false; reason: 'empty' | 'too-long' | 'too-many-lines' }

// Control characters (except tab and newline) and invisible / bidirectional-override characters (used for spoofing
// and "Trojan source"-style tricks). ZWJ/ZWNJ (U+200D/U+200C) are kept: emoji sequences and some scripts need them.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g
const INVISIBLE_CHARS = /[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g

/**
 * Cleans user text before it is sent or rendered: normalised, no control or invisible characters, tidy newlines.
 *
 * @param raw - Text typed by the user (or received).
 * @returns The cleaned text.
 */
export function sanitizeMessage(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS, '')
    .replace(INVISIBLE_CHARS, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Sanitises, then checks the limits. Returns the clean body or the reason it is refused.
 *
 * @param raw - Text typed by the user.
 * @returns `{ ok: true, body }` with the clean text, or `{ ok: false, reason }`.
 */
export function validateMessage(raw: string): MessageValidation {
  const body = sanitizeMessage(raw)
  if (!body) return { ok: false, reason: 'empty' }
  if (body.length > MAX_MESSAGE_LENGTH) return { ok: false, reason: 'too-long' }
  if (body.split('\n').length > MAX_MESSAGE_LINES) return { ok: false, reason: 'too-many-lines' }
  return { ok: true, body }
}

/**
 * Reads a route id: digits only (max 9), else null. Stops "1abc", "-1" or huge numbers reaching the API.
 *
 * @param raw - A route parameter.
 * @returns The id as a number, or null if it is not a plain positive integer.
 */
export const parseId = (raw: string | string[] | undefined): number | null =>
  typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? Number(raw) : null
