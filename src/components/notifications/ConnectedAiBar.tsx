'use client'

import { useRoutingAiStore } from '@/store/routingAi'
import { ClaudeTile } from './AgentLogoStack'
import styles from './ConnectedAiBar.module.css'

export function ConnectedAiBar() {
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const paused = meta.status === 'paused'
  const label = paused
    ? `${meta.name || 'Your AI'} · paused`
    : meta.name
      ? `${meta.name} connected`
      : 'AI connected'

  return (
    <button
      type="button"
      className={styles.bar}
      onClick={() => setYourAiOpen(true)}
      aria-label="Your AI"
    >
      <ClaudeTile size={28} />
      <span className={styles.label}>{label}</span>
      <span
        className={paused ? `${styles.dot} ${styles.dotPaused}` : styles.dot}
        aria-hidden
      />
      <span className={styles.chevron} aria-hidden>
        ›
      </span>
    </button>
  )
}
