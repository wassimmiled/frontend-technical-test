import Link from 'next/link'
import type { ReactNode, Ref } from 'react'
import styles from '../styles/Conversation.module.css'

/**
 * Header shared by the conversation and "new conversation" screens: back link (mobile) + the page's h1.
 * Pass titleRef to make the title the focus target when the screen opens.
 *
 * @param props.title - Page title (rendered as the h1).
 * @param props.titleRef - Optional ref; when given the title receives the focus.
 * @param props.leading - Optional decorative element shown before the title (e.g. an avatar).
 * @param props.children - Extra content on the right.
 */
export function PaneHeader({ title, titleRef, leading, children }: { title: string; titleRef?: Ref<HTMLHeadingElement>; leading?: ReactNode; children?: ReactNode }) {
  return (
    <header className={styles.header}>
      <div className={styles.headerMain}>
        <Link href="/" className={styles.back} aria-label="Retour aux conversations">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </Link>
        {leading}
        <h1 className={styles.who} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h1>
      </div>
      {children}
    </header>
  )
}
