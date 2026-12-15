import type { ReactNode } from 'react'
import styles from '../styles/Layout.module.css'
import { ConversationList } from './ConversationList'
import { ErrorBoundary } from './ErrorBoundary'

/**
 * Page shell. Desktop: list + content side by side. Mobile: one pane at a time.
 * The visible pane always carries the <main> landmark (and the h1): when no conversation is open the
 * list is the main content, otherwise the list is a <nav> and the conversation is <main>.
 *
 * @param props.activeId - The open conversation, if any.
 * @param props.hasContent - True when a pane other than the list is shown.
 * @param props.children - The content pane.
 */
export function Layout({ activeId, hasContent, children }: { activeId?: number | null; hasContent: boolean; children?: ReactNode }) {
  const Sidebar = hasContent ? 'nav' : 'main'
  const Content = hasContent ? 'main' : 'aside'
  return (
    <div className={styles.shell}>
      <a href="#main" className="skip-link">Aller au contenu</a>
      <Sidebar
        id={hasContent ? undefined : 'main'}
        aria-label="Conversations"
        className={`${styles.sidebar} ${hasContent ? styles.hideOnMobile : ''}`}
      >
        <ErrorBoundary inline resetKey={`list-${activeId ?? ''}`}>
          <ConversationList activeId={activeId} asH1={!hasContent} />
        </ErrorBoundary>
      </Sidebar>
      <Content id={hasContent ? 'main' : undefined} aria-label={hasContent ? undefined : 'Aperçu'} className={`${styles.main} ${hasContent ? '' : styles.hideOnMobile}`}>
        <ErrorBoundary inline resetKey={`content-${activeId ?? ''}-${hasContent}`}>
          {children ?? <div className={styles.placeholder}><span aria-hidden="true">💬</span><p>Sélectionnez une conversation pour afficher vos messages.</p></div>}
        </ErrorBoundary>
      </Content>
    </div>
  )
}
