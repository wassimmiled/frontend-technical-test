import { useEffect, useMemo, useRef, useState } from 'react'
import { CATEGORIES, EMOJIS, searchEmojis, type EmojiOption } from '../utils/emojis'
import { getRecentEmojis } from '../utils/recentEmojis'
import styles from '../styles/EmojiPicker.module.css'

// Accessible emoji popover: search, category tabs (plus "Récents"), arrow-key grid, Escape and outside click close it.
interface Props {
  id: string
  onPick: (emoji: string) => void
  onClose: () => void
  anchor: React.RefObject<HTMLElement | null>
}

const RECENT_ID = 'recent'

/**
 * Accessible emoji popover: search, category tabs (plus "Récents"), arrow-key grid.
 *
 * @param props.id - DOM id (referenced by the button that opens it).
 * @param props.onPick - Called with the chosen emoji.
 * @param props.onClose - Called on Escape or a click outside.
 * @param props.anchor - The button that opens it (clicks on it do not close it).
 */
export function EmojiPicker({ id, onPick, onClose, anchor }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const [recent] = useState(getRecentEmojis)
  const [category, setCategory] = useState(recent.length ? RECENT_ID : CATEGORIES[0].id)
  const [query, setQuery] = useState('')

  // "Récents" tab only when there are recent emojis.
  const tabs = useMemo(
    () => [...(recent.length ? [{ id: RECENT_ID, label: 'Récents', icon: '🕒' }] : []), ...CATEGORIES],
    [recent]
  )

  const searching = query.trim().length > 0
  // What the grid shows: search results, else the recent emojis, else the chosen category.
  const visible: EmojiOption[] = useMemo(() => {
    if (searching) return searchEmojis(query)
    if (category === RECENT_ID) return recent.map(r => EMOJIS.find(o => o.emoji === r)).filter((o): o is EmojiOption => !!o)
    return CATEGORIES.find(c => c.id === category)?.emojis ?? []
  }, [searching, query, category, recent])
  const heading = searching ? `Résultats pour « ${query.trim()} »` : tabs.find(t => t.id === category)?.label

  // On open: focus the first emoji. While open: Escape and a click outside (not on the toggle button) close it.
  useEffect(() => {
    gridRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    /**
     * Escape closes the picker (and is not passed on).
     *
     * @param e - Keyboard event on the document.
     */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    /**
     * A press outside the picker and its button closes it.
     *
     * @param e - Pointer event on the document.
     */
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!ref.current?.contains(target) && !anchor.current?.contains(target)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [onClose, anchor])

  /**
   * Arrow keys move through the grid; Tab still leaves it normally.
   *
   * @param e - Keyboard event on the grid.
   */
  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const buttons = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    const cols = Math.max(1, Math.round(gridRef.current!.clientWidth / buttons[0].offsetWidth))
    const move: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }
    if (e.key in move) {
      e.preventDefault()
      buttons[Math.min(buttons.length - 1, Math.max(0, i + move[e.key]))].focus()
    }
  }

  return (
    <div id={id} ref={ref} className={styles.picker} role="group" aria-label="Choisir un émoji">
      <input
        type="search"
        className="field"
        aria-label="Rechercher un émoji"
        placeholder="Rechercher"
        value={query}
        maxLength={30}
        onChange={e => setQuery(e.target.value)}
        autoComplete="off"
      />
      <div className={styles.tabs}>
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            className={styles.tab}
            aria-label={t.label}
            aria-pressed={!searching && category === t.id}
            onClick={() => {
              setQuery('')
              setCategory(t.id)
            }}
          >
            <span aria-hidden="true">{t.icon}</span>
          </button>
        ))}
      </div>
      <p className={styles.heading} aria-live="polite">
        {heading}
        {searching && <span className="sr-only">{`, ${visible.length} résultat${visible.length > 1 ? 's' : ''}`}</span>}
      </p>
      {visible.length === 0 ? (
        <p className={styles.empty}>Aucun émoji trouvé.</p>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow-key navigation delegated for the real <button> children
        <div ref={gridRef} className={styles.grid} onKeyDown={onGridKeyDown}>
          {visible.map(({ emoji, label }) => (
            <button key={emoji} type="button" className={styles.emoji} aria-label={label} onClick={() => onPick(emoji)}>
              <span aria-hidden="true">{emoji}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
