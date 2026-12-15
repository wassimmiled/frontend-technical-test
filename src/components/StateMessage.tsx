import { useEffect, useState, type ReactNode } from 'react'
import { getBreakerRemainingMs, type ApiError } from '../lib/http'
import styles from '../styles/State.module.css'

/**
 * Centered message with an icon, a title and optional actions (empty, error and not-found screens).
 *
 * @param props.icon - Decorative emoji.
 * @param props.title - Heading.
 * @param props.children - Explanation.
 * @param props.actions - Buttons or links.
 * @param props.role - `status` (default) or `alert`.
 */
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

/**
 * Seconds left before a retry is worthwhile (circuit breaker cooldown, server Retry-After).
 *
 * @param initialMs - Starting delay in milliseconds.
 * @returns The seconds left, updated every second down to 0.
 */
function useCountdown(initialMs: number): number {
  const [seconds, setSeconds] = useState(() => Math.ceil(initialMs / 1000))
  useEffect(() => {
    if (seconds <= 0) return
    const id = setTimeout(() => setSeconds(s => s - 1), 1000)
    return () => clearTimeout(id)
  }, [seconds])
  return seconds
}

// Wording per kind of error. Anything else shows the generic server message.
const COPY = {
  offline: { icon: '📡', title: 'Connexion impossible', text: 'Nous n’arrivons pas à joindre le serveur. Vérifiez votre connexion : la page se rechargera d’elle-même dès son retour.' },
  'rate-limited': { icon: '🛠️', title: 'Doucement !', text: 'Vous faites trop de requêtes en peu de temps. Patientez quelques secondes puis réessayez.' },
  unavailable: { icon: '🛠️', title: 'Un petit souci de notre côté', text: 'Nos serveurs récupèrent après plusieurs erreurs. Le bouton se réactive dans un instant.' },
  server: { icon: '🛠️', title: 'Un petit souci de notre côté', text: 'Ce n’est pas vous, c’est nous. Nos serveurs sont momentanément indisponibles, réessayez dans un instant.' },
}

/**
 * Error screen with a retry button. When a wait is known (breaker open, Retry-After) the button counts down.
 *
 * @param props.error - The failure.
 * @param props.onRetry - Called when the user retries (only once any wait is over).
 * @param props.retryInMs - Wait before a retry is allowed; defaults to the breaker or Retry-After delay.
 */
export function ErrorState({ error, onRetry, retryInMs }: { error: ApiError; onRetry: () => void; retryInMs?: number }) {
  const copy = error.kind === 'network' || error.kind === 'timeout' ? COPY.offline : COPY[error.kind as 'rate-limited' | 'unavailable'] ?? COPY.server
  const waitMs = retryInMs ?? (error.kind === 'unavailable' ? getBreakerRemainingMs() : error.kind === 'rate-limited' ? error.retryAfterMs ?? 0 : 0)
  const wait = useCountdown(waitMs)
  return (
    <StateMessage
      role="alert"
      icon={copy.icon}
      title={copy.title}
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
      {copy.text}
    </StateMessage>
  )
}
