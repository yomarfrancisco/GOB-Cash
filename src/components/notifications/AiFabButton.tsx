'use client'

import Image from 'next/image'
import { useRoutingAiStore } from '@/store/routingAi'
import { ConnectedAiTile } from './AgentLogoStack'
import styles from './AiFabButton.module.css'

/**
 * Part 25 — floating AI button (desk + Earn). Logo tiles only, no circle chrome.
 */
export function AiFabButton() {
  const aiState = useRoutingAiStore((s) => s.aiState)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const setAiSheet = useRoutingAiStore((s) => s.setAiSheet)
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)

  if (aiState === 'none') return null

  if (aiState === 'connected') {
    return (
      <button
        type="button"
        className={styles.fab}
        aria-label="Your AI"
        onClick={() => setYourAiOpen(true)}
      >
        <span className={styles.connectedWrap}>
          <span className={styles.connectedTile}>
            <ConnectedAiTile kind={meta.clientKind} size={52} />
          </span>
          <span className={`${styles.dot} ${styles.dotConnected}`} aria-hidden />
        </span>
      </button>
    )
  }

  const waiting = aiState === 'waiting'

  return (
    <button
      type="button"
      className={styles.fab}
      aria-label={waiting ? 'Waiting for your AI' : 'Connect your AI'}
      onClick={() => setAiSheet(waiting ? 'waiting' : 'offer')}
    >
      <span className={styles.stack}>
        {/* ChatGPT back */}
        <span className={styles.stackTile} style={{ left: 32, zIndex: 1 }}>
          <Image
            src="/assets/agents/chatgpt.jpg"
            alt=""
            width={34}
            height={34}
            className={styles.stackTileChatgptImg}
            unoptimized
          />
        </span>
        {/* Cursor middle */}
        <span className={styles.stackTile} style={{ left: 16, zIndex: 2 }}>
          <Image
            src="/assets/agents/cursor.png"
            alt=""
            width={48}
            height={48}
            className={styles.stackTileImg}
            unoptimized
          />
        </span>
        {/* Claude front */}
        <span className={styles.stackTile} style={{ left: 0, zIndex: 3 }}>
          <Image
            src="/assets/agents/claude.png"
            alt=""
            width={48}
            height={48}
            className={styles.stackTileImg}
            unoptimized
          />
          {waiting ? (
            <span className={`${styles.dot} ${styles.dotWaiting}`} aria-hidden />
          ) : null}
        </span>
      </span>
    </button>
  )
}
