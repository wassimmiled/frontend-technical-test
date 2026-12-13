import { useEffect, useState, type ReactNode } from 'react'
import { getBreakerRemainingMs, type ApiError } from '../lib/http'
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

// Seconds left before a retry is worthwhile (circuit breaker cooldown, server Retry-After).
function useCountdown(initialMs: number): number {
  const [seconds, setSeconds] = useState(() => Math.ceil(initialMs / 1000))
  useEffect(() => {
    if (seconds <= 0) return
    const id = setTimeout(() => setSeconds(s => s - 1), 1000)
    return () => clearTimeout(id)
  }, [seconds])
  return seconds
}

export function ErrorState({ error, onRetry, retryInMs }: { error: ApiError; onRetry: () => void; retryInMs?: number }) {
  const offline = error.kind === 'network' || error.kind === 'timeout'
  const waitMs = retryInMs ?? (error.kind === 'unavailable' ? getBreakerRemainingMs() : error.kind === 'rate-limited' ? error.retryAfterMs ?? 0 : 0)
  const wait = useCountdown(waitMs)
  return (
    <StateMessage
      role="alert"
      icon={offline ? '📡' : '🛠️'}
      title={offline ? 'Connexion impossible' : error.kind === 'rate-limited' ? 'Doucement !' : 'Un petit souci de notre côté'}
      actions={
        <>
          <button
            type="button"
            className="btn"
            aria-disabled={wait > 0}
            onClick={() => {
              if (wait <= 0) onRetry()
            }}
          >
            {wait > 0 ? `Réessayer dans ${wait} s` : 'Réessayer'}
          </button>
          {waitMs > 0 && <span className="sr-only" role="status">{wait > 0 ? '' : 'Vous pouvez réessayer.'}</span>}
        </>
      }
    >
      {offline
        ? 'Nous n’arrivons pas à joindre le serveur. Vérifiez votre connexion : la page se rechargera d’elle-même dès son retour.'
        : error.kind === 'rate-limited'
          ? 'Vous faites trop de requêtes en peu de temps. Patientez quelques secondes puis réessayez.'
          : error.kind === 'unavailable'
            ? 'Nos serveurs récupèrent après plusieurs erreurs. Le bouton se réactive dans un instant.'
            : 'Ce n’est pas vous, c’est nous. Nos serveurs sont momentanément indisponibles, réessayez dans un instant.'}
    </StateMessage>
  )
}
