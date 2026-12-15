import styles from '../styles/Conversation.module.css'

/**
 * Same geometry as the real header / thread / composer, so the page doesn't jump (CLS) when the data arrives.
 */
export function ConversationSkeleton() {
  return (
    <>
      <h1 className="sr-only">Conversation</h1>
      <div className={styles.header} aria-hidden="true">
        <span className={`shimmer ${styles.skeletonBar}`} style={{ width: '40%' }} />
        <span className={`shimmer ${styles.skeletonBar}`} style={{ width: '25%' }} />
      </div>
      <div className={styles.messages} aria-busy="true">
        <p className="sr-only" role="status">Chargement des messages…</p>
      </div>
      <div className={styles.form} aria-hidden="true">
        <div className={styles.composer}><span className="shimmer" style={{ flex: 1, height: 44, borderRadius: 22 }} /></div>
        <p className={styles.hint} style={{ visibility: 'hidden' }}>Entrée pour envoyer, Maj+Entrée pour passer à la ligne.</p>
      </div>
    </>
  )
}
