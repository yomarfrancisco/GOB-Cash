'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { useRoutingAiStore } from '@/store/routingAi'
import { ClaudeTile } from './AgentLogoStack'
import styles from './YourAiPage.module.css'

const CAPABILITIES = [
  'See rates, payments and arrival times',
  'Split payouts with verified accounts',
  'Hold rands, and earn while they fund deliveries',
  'Pay held rands out',
] as const

export function YourAiPage({ onBack }: { onBack: () => void }) {
  const disconnect = useRoutingAiStore((s) => s.disconnect)
  const [confirm, setConfirm] = useState(false)

  return (
    <section className={styles.root} aria-label="Your AI">
      <button type="button" className={styles.back} onClick={onBack} aria-label="Back">
        <ChevronLeft />
      </button>

      <div className={styles.identityCard}>
        <ClaudeTile size={28} />
        <div className={styles.identityCopy}>
          <div className={styles.identityName}>Claude</div>
          <div className={styles.identityMeta}>Connected Tue 09:10</div>
        </div>
        <span className={styles.pillActive}>Active</span>
      </div>

      <div className={styles.canCard}>
        <div className={styles.canTitle}>Your AI can</div>
        <ul className={styles.canList}>
          {CAPABILITIES.map((line) => (
            <li key={line} className={styles.canRow}>
              <span className={styles.tick} aria-hidden>
                <Check size={14} strokeWidth={2.8} />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className={styles.note}>It can&apos;t pay in, and it only sees your data.</p>

      <button type="button" className={styles.disconnect} onClick={() => setConfirm(true)}>
        Disconnect
      </button>

      {confirm ? (
        <div className={styles.modalScrim} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <div className={styles.modalTitle}>Disconnect your AI?</div>
            <p className={styles.modalBody}>
              It will stop acting on your desk. You can connect again later from a new offer.
            </p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.cancelBtn} onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                onClick={() => {
                  disconnect()
                  onBack()
                }}
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function ChevronLeft() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
