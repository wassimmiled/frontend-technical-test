import { useCallback, useEffect, useRef, useState } from 'react'

// One polite live region for the whole screen. The text is cleared first so that repeating a sentence
// ("Message envoyé") is announced again.
export function useAnnouncer() {
  const [text, setText] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const announce = useCallback((message: string) => {
    clearTimeout(timer.current)
    setText('')
    timer.current = setTimeout(() => setText(message), 100)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  return [text, announce] as const
}
