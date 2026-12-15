import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * One polite live region for the whole screen. The text is cleared first so that repeating a sentence
 * ("Message envoyé") is announced again.
 *
 * @returns `[text, announce]`: the text to render in the live region, and the function that announces a message.
 */
export function useAnnouncer() {
  const [text, setText] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  /**
   * Announces a message (cleared first so a repeated sentence is read again).
   *
   * @param message - The sentence to say.
   */
  const announce = useCallback((message: string) => {
    clearTimeout(timer.current)
    setText('')
    timer.current = setTimeout(() => setText(message), 100)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  return [text, announce] as const
}
