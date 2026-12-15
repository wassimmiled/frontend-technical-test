// Rows per page offered in the table view.
export const PAGE_SIZES = [5, 10, 20] as const

export interface Page<T> {
  items: T[]
  page: number
  totalPages: number
  total: number
  from: number
  to: number
}

/**
 * Always returns a valid page: out-of-range / NaN pages are clamped, so shrinking data can never show an empty page.
 *
 * @param all - Every item.
 * @param page - The requested page (1-based); invalid values are clamped.
 * @param pageSize - Items per page.
 * @returns The slice for that page and the range and totals to display.
 */
export function paginate<T>(all: T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, Math.floor(pageSize) || 1)
  const totalPages = Math.max(1, Math.ceil(all.length / size))
  const current = Math.min(totalPages, Math.max(1, Math.floor(page) || 1))
  const start = (current - 1) * size
  const items = all.slice(start, start + size)
  return { items, page: current, totalPages, total: all.length, from: all.length ? start + 1 : 0, to: start + items.length }
}
