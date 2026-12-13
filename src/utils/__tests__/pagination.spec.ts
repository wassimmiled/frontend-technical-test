import { paginate } from '../pagination'
import { normalizeText } from '../text'

const items = Array.from({ length: 23 }, (_, i) => i + 1)

describe('paginate', () => {
  it('slices pages and reports the visible range', () => {
    expect(paginate(items, 1, 10)).toMatchObject({ items: items.slice(0, 10), page: 1, totalPages: 3, total: 23, from: 1, to: 10 })
    expect(paginate(items, 3, 10)).toMatchObject({ items: [21, 22, 23], page: 3, from: 21, to: 23 })
  })
  it('clamps out-of-range and invalid pages', () => {
    expect(paginate(items, 99, 10).page).toBe(3)
    expect(paginate(items, 0, 10).page).toBe(1)
    expect(paginate(items, -4, 10).page).toBe(1)
    expect(paginate(items, NaN, 10).page).toBe(1)
  })
  it('handles empty data and invalid page sizes', () => {
    expect(paginate([], 1, 10)).toMatchObject({ items: [], page: 1, totalPages: 1, total: 0, from: 0, to: 0 })
    expect(paginate(items, 1, 0).items).toHaveLength(1)
  })
})

describe('normalizeText', () => {
  it('ignores case, accents and ligatures', () => {
    expect(normalizeText('  Élodie ')).toBe('elodie')
    expect(normalizeText('CŒUR')).toBe('coeur')
  })
})
