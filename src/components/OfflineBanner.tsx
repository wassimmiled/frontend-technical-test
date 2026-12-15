import { useEffect, useState } from 'react'
import styles from '../styles/State.module.css'

/**
 * Banner (in the page flow, so it never overlaps content) shown while the browser is offline.
 */
export function OfflineBanner() {
  const [online, setOnline] = useState(true)

  useEffect(() => {
    /**
     * Reads the browser online state.
     */
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  return online ? null : <div className={styles.banner} role="alert">Vous êtes hors ligne. Les messages ne seront pas envoyés.</div>
}
