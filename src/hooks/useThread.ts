import { useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react'

// Closer than this to the bottom counts as "following the conversation".
const NEAR_BOTTOM_PX = 80

/**
 * Keeps the thread pinned to the latest message unless the user is reading history; counts what they missed.
 *
 * @param itemCount - Number of items shown (the thread scrolls when it changes).
 * @param loading - True while the messages load.
 * @returns `ref` for the scroll container, `unread`, and the helpers `onScroll`, `stickToBottom`, `noteUnread`, `jumpToLatest`.
 */
export function useThreadScroll(itemCount: number, loading: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const [unread, setUnread] = useState(0)

  // Layout effect: scroll happens before the first paint, so the thread never visibly jumps (CLS).
  useLayoutEffect(() => {
    const el = ref.current
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight
  }, [itemCount, loading])

  return {
    ref,
    unread,
    // Tracks whether the user is at the bottom; reaching it clears the unread counter.
    onScroll: (e: UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget
      nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
      if (nearBottom.current) setUnread(0)
    },
    // Called when the user sends: their own message must be followed.
    stickToBottom: () => {
      nearBottom.current = true
    },
    // New messages from the other person count as unread only if the user is not at the bottom.
    noteUnread: (n: number) => {
      if (!nearBottom.current) setUnread(u => u + n)
    },
    // The "nouveaux messages" button: scroll down and keep the focus in the thread.
    jumpToLatest: () => {
      const el = ref.current
      if (!el) return
      nearBottom.current = true
      el.scrollTop = el.scrollHeight
      setUnread(0)
      el.focus()
    },
  }
}

/**
 * Unread count while the tab is in the background (shown in the tab title: a visual notification, no sound).
 *
 * @returns `[count, add]`: unread messages while the tab is hidden, and the function that adds to it.
 */
export function useTabUnread() {
  const [count, setCount] = useState(0)
  useEffect(() => {
    /**
     * Clears the unread count when the tab becomes visible.
     */
    const reset = () => document.visibilityState === 'visible' && setCount(0)
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [])
  return [count, (n: number) => document.visibilityState === 'hidden' && setCount(c => c + n)] as const
}
