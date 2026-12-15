// Round initial on a colour picked from the user id (the same person always gets the same colour).
// Decorative: the name is always written next to it, so it is hidden from screen readers.
const COLORS = ['#c0392b', '#1e6fb8', '#0b7a66', '#7d3c98', '#b45309', '#c2185b', '#2c3e50']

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
