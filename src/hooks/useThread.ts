import { useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react'

const NEAR_BOTTOM_PX = 80

// Keeps the thread pinned to the latest message unless the user is reading history; counts what they missed.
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
    onScroll: (e: UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget
      nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
      if (nearBottom.current) setUnread(0)
    },
    stickToBottom: () => {
      nearBottom.current = true
    },
    noteUnread: (n: number) => {
      if (!nearBottom.current) setUnread(u => u + n)
    },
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

// Unread count while the tab is in the background (shown in the tab title: a visual notification, no sound).
export function useTabUnread() {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const reset = () => document.visibilityState === 'visible' && setCount(0)
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [])
  return [count, (n: number) => document.visibilityState === 'hidden' && setCount(c => c + n)] as const
}
