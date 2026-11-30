'use client'

import { useRoutingAiStore } from '@/store/routingAi'
import { ClaudeTile } from './AgentLogoStack'
import styles from './ConnectedAiBar.module.css'

export function ConnectedAiBar() {
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)
  return (
    <button
      type="button"
      className={styles.bar}
      onClick={() => setYourAiOpen(true)}
      aria-label="Your AI"
    >
      <ClaudeTile size={28} />
      <span className={styles.label}>AI connected</span>
      <span className={styles.dot} aria-hidden />
      <span className={styles.chevron} aria-hidden>
        ›
      </span>
    </button>
  )
}
