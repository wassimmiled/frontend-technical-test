// Round initial on a colour picked from the user id (the same person always gets the same colour).
// Decorative: the name is always written next to it, so it is hidden from screen readers.
const COLORS = ['#b4531a', '#0f766e', '#6d28d9', '#be185d', '#1d4ed8', '#4d7c0f', '#475569']

/**
 * Round initial on a colour picked from the user id. Decorative: hidden from screen readers.
 *
 * @param props.id - User id (picks the colour).
 * @param props.name - Nickname (its first letter is shown).
 * @param props.size - Diameter in pixels.
 */
export function Avatar({ id, name, size = 44 }: { id: number; name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: `0 0 ${size}px`,
        borderRadius: '50%',
        display: 'grid',
        placeItems: 'center',
        background: COLORS[id % COLORS.length],
        color: '#fff',
        fontWeight: 600,
        fontSize: size * 0.45,
      }}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
