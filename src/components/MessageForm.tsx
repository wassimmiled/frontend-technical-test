import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { MAX_MESSAGE_LENGTH, validateMessage } from '../utils/messages'
import { insertAt } from '../utils/emojis'
import { addRecentEmoji } from '../utils/recentEmojis'
import styles from '../styles/Conversation.module.css'
import { EmojiPicker } from './EmojiPicker'

// Remaining-character counts that a screen reader announces (not every keystroke).
const COUNTER_ANNOUNCE_AT = new Set([100, 50, 20, 10, 5, 0])

// What the user reads when validation refuses their text.
const REFUSAL_TEXT = {
  empty: 'Écrivez un message avant de l’envoyer.',
  'too-long': 'Votre message est trop long.',
  'too-many-lines': 'Votre message contient trop de lignes.',
} as const

/**
 * onSend returns a reason string when the message is refused (rate limit, queue full): the text is then kept.
 *
 * @param props.onSend - Receives the validated text; returns a reason if it refuses it.
 */
export function MessageForm({ onSend }: { onSend: (body: string) => string | void }) {
  const [value, setValue] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const caretRef = useRef<number | null>(null)
  const validation = validateMessage(value)
  const remaining = MAX_MESSAGE_LENGTH - value.length
  const nearLimit = remaining <= 100

  // Restore the caret after React re-renders the controlled textarea.
  useEffect(() => {
    if (caretRef.current !== null && inputRef.current) {
      inputRef.current.setSelectionRange(caretRef.current, caretRef.current)
      caretRef.current = null
    }
  }, [value])

  /**
   * Closes the emoji picker.
   */
  const closePicker = useCallback(() => setPickerOpen(false), [])

  /**
   * Inserts the emoji at the caret (or over the selection) and returns the focus to the text field.
   *
   * @param emoji - The chosen emoji.
   */
  const pickEmoji = (emoji: string) => {
    const input = inputRef.current
    const start = input?.selectionStart ?? value.length
    const end = input?.selectionEnd ?? value.length
    const result = insertAt(value, emoji, start, end, MAX_MESSAGE_LENGTH)
    if (result) {
      addRecentEmoji(emoji)
      caretRef.current = result.caret
      setValue(result.value)
    }
    setPickerOpen(false)
    input?.focus()
  }

  /**
   * Validates, then hands the text to onSend; the field is cleared only if the message was accepted.
   *
   * @param e - The form event, when submitted with the button.
   */
  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (!validation.ok) {
      setNotice(REFUSAL_TEXT[validation.reason])
      inputRef.current?.focus()
      return
    }
    const refusal = onSend(validation.body)
    if (typeof refusal === 'string') {
      setNotice(refusal)
      return
    }
    setNotice(null)
    setValue('')
  }

  /**
   * Enter sends, Shift+Enter adds a line, and Enter while composing (IME) is left alone.
   *
   * @param e - Keyboard event on the text field.
   */
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      {pickerOpen && <EmojiPicker id="emoji-picker" onPick={pickEmoji} onClose={() => { closePicker(); toggleRef.current?.focus() }} anchor={toggleRef} />}
      <div className={styles.composer}>
        <button
          type="button"
          ref={toggleRef}
          className={styles.iconBtn}
          aria-label="Choisir un émoji"
          aria-expanded={pickerOpen}
          aria-controls="emoji-picker"
          aria-haspopup="true"
          onClick={() => setPickerOpen(o => !o)}
        >
          <span aria-hidden="true">🙂</span>
        </button>
        <label htmlFor="message-input" className="sr-only">Votre message</label>
        <textarea
          id="message-input"
          ref={inputRef}
          className={styles.input}
          rows={1}
          value={value}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Envoyer un message"
          onChange={e => {
            setValue(e.target.value)
            if (notice) setNotice(null)
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          aria-describedby={`message-hint${notice ? ' message-notice' : ''}`}
        />
        <button type="submit" className={`${styles.iconBtn} ${styles.send}`} aria-disabled={!validation.ok} aria-label="Envoyer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 21l21-9L2 3v7l15 2-15 2z" /></svg>
        </button>
      </div>
      <p id="message-hint" className={styles.hint}>Entrée pour envoyer, Maj+Entrée pour passer à la ligne.</p>
      {notice && <p id="message-notice" className={styles.notice} role="alert">{notice}</p>}
      {nearLimit && (
        <>
          <span className={`${styles.counter} ${remaining <= 0 ? styles.counterWarn : ''}`} aria-hidden="true">
            {remaining} caractère{Math.abs(remaining) > 1 ? 's' : ''} restant{Math.abs(remaining) > 1 ? 's' : ''}
          </span>
          {/* Announced only at a few thresholds: a live counter would speak on every keystroke. */}
          <span className="sr-only" role="status">
            {COUNTER_ANNOUNCE_AT.has(remaining) ? `${remaining} caractère${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}` : ''}
          </span>
        </>
      )}
    </form>
  )
}
