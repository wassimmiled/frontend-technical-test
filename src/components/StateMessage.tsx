import type { ReactNode } from 'react'
import type { ApiError } from '../lib/http'
import styles from '../styles/State.module.css'

export function StateMessage({ icon, title, children, actions, role = 'status' }: { icon: string; title: string; children?: ReactNode; actions?: ReactNode; role?: 'status' | 'alert' }) {
  return (
    <div className={styles.box} role={role}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const offline = error.kind === 'network' || error.kind === 'timeout'
  return (
    <StateMessage
      role="alert"
      icon={offline ? '📡' : '🛠️'}
      title={offline ? 'Connexion impossible' : 'Un petit souci de notre côté'}
      actions={<button type="button" className="btn" onClick={onRetry}>Réessayer</button>}
    >
      {offline
        ? 'Nous n’arrivons pas à joindre le serveur. Vérifiez votre connexion puis réessayez.'
        : 'Ce n’est pas vous, c’est nous. Nos serveurs sont momentanément indisponibles, réessayez dans un instant.'}
    </StateMessage>
  )
}
