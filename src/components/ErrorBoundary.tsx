import { Component, type ReactNode } from 'react'
import { reportError } from '../lib/telemetry'
import { StateMessage } from './StateMessage'

interface Props {
  children: ReactNode
  // Inline boundaries protect one pane of the page: a crash there doesn't blank the rest, and "Réessayer" re-renders it.
  inline?: boolean
  // When this value changes (e.g. the user navigates elsewhere) the boundary tries again.
  resetKey?: string
}

/**
 * Catches a render crash. `inline` confines it to one pane; `resetKey` changing (e.g. navigation) tries again.
 *
 * @param props.children - What to protect.
 * @param props.inline - Confine a crash to one pane.
 * @param props.resetKey - Changing it clears the error.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean; key?: string }> {
  state = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: Props, state: { failed: boolean; key?: string }) {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null
  }

  componentDidCatch(error: unknown) {
    console.error(error)
    reportError(error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.inline) {
      return (
        <StateMessage
          role="alert"
          icon="💥"
          title="Cette partie de la page a rencontré un problème"
          actions={<button className="btn" onClick={() => this.setState({ failed: false })}>Réessayer</button>}
        >
          Le reste de l’application continue de fonctionner.
        </StateMessage>
      )
    }
    return (
      <StateMessage
        role="alert"
        icon="💥"
        title="Une erreur est survenue"
        actions={<button className="btn" onClick={() => window.location.reload()}>Recharger la page</button>}
      >
        L’application a rencontré un problème inattendu.
      </StateMessage>
    )
  }
}
