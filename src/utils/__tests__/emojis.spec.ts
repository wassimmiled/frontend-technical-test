import { EMOJIS, insertAt, searchEmojis } from '../emojis'
import { addRecentEmoji, getRecentEmojis } from '../recentEmojis'

beforeEach(() => localStorage.clear())

it('insertAt inserts at the caret, replaces a selection and refuses to exceed the limit', () => {
  expect(insertAt('abcd', '👍', 2, 2, 100)).toEqual({ value: 'ab👍cd', caret: 4 })
  expect(insertAt('abcd', '👍', 1, 3, 100)).toEqual({ value: 'a👍d', caret: 3 })
  expect(insertAt('abc', '👍', 3, 3, 4)).toBeNull()
})

it('searchEmojis ignores case, accents and the œ ligature', () => {
  expect(searchEmojis('COEUR').map(o => o.emoji)).toContain('❤️')
  expect(searchEmojis('etincelles').map(o => o.emoji)).toEqual(['✨'])
  expect(searchEmojis('   ')).toEqual([])
  expect(searchEmojis('zzzz')).toEqual([])
})

it('has no duplicate emoji', () => {
  expect(new Set(EMOJIS.map(o => o.emoji)).size).toBe(EMOJIS.length)
})

it('recents: most recent first, deduplicated, and robust to corrupt storage', () => {
  addRecentEmoji('👍')
  addRecentEmoji('🔥')
  addRecentEmoji('👍')
  addRecentEmoji('<script>')
  expect(getRecentEmojis()).toEqual(['👍', '🔥'])
  localStorage.setItem('recent-emojis', '{not json')
  expect(getRecentEmojis()).toEqual([])
  localStorage.setItem('recent-emojis', JSON.stringify(['👍', 'evil', 42, { a: 1 }]))
  expect(getRecentEmojis()).toEqual(['👍'])
})
