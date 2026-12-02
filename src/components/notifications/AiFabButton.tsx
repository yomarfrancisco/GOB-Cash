'use client'

import Image from 'next/image'
import { useDeskChromeStore } from '@/store/deskChrome'
import { useRoutingAiStore } from '@/store/routingAi'
import { isVaultAgentMode, useEarnAgentStore } from '@/store/earnAgent'
import { vaultCardAgentKind } from '@/lib/vault/vaultCardAgentMode'
import { ConnectedAiTile } from './AgentLogoStack'
import styles from './AiFabButton.module.css'

/**
 * Part 28 — same FAB spot. Desk = ChatGPT + Claude. Vault = Cursor + OpenClaw + Claude Code.
 */
export function AiFabButton() {
  const chromeMode = useDeskChromeStore((s) => s.mode)
  const deskAiState = useRoutingAiStore((s) => s.aiState)
  const meta = useRoutingAiStore((s) => s.agentMeta)
  const setAiSheet = useRoutingAiStore((s) => s.setAiSheet)
  const setYourAiOpen = useRoutingAiStore((s) => s.setYourAiOpen)
  const earnAgent = useEarnAgentStore((s) => s.agent)
  const waitingPrompt = useEarnAgentStore((s) => s.waitingPrompt)
  const setManageOpen = useEarnAgentStore((s) => s.setManageOpen)

  if (chromeMode === 'earn') {
    if (isVaultAgentMode(earnAgent)) {
      const kind = vaultCardAgentKind({ earnAgent })
      return (
        <button
          type="button"
          className={styles.fab}
          aria-label="Your vault agent"
          onClick={() => setManageOpen(true)}
        >
          <span className={styles.connectedWrap}>
            <span className={styles.connectedTile}>
              <ConnectedAiTile kind={kind} size={52} />
            </span>
            <span className={`${styles.dot} ${styles.dotConnected}`} aria-hidden />
          </span>
        </button>
      )
    }

    const waiting = earnAgent.status === 'waiting' || Boolean(waitingPrompt)

    return (
      <button
        type="button"
        className={styles.fab}
        aria-label={waiting ? 'Waiting for vault agent' : 'Connect a vault agent'}
        onClick={() => setAiSheet(waiting ? 'waiting' : 'offer')}
      >
        <span className={styles.stack}>
          <span className={styles.stackTile} style={{ left: 32, zIndex: 1 }}>
            <Image
              src="/assets/agents/claude.png"
              alt=""
              width={48}
              height={48}
              className={styles.stackTileImg}
              unoptimized
            />
          </span>
          <span className={styles.stackTile} style={{ left: 16, zIndex: 2 }}>
            <Image
              src="/assets/agents/logo-openclaw.png"
              alt=""
              width={48}
              height={48}
              className={styles.stackTileImg}
              unoptimized
            />
          </span>
          <span className={styles.stackTile} style={{ left: 0, zIndex: 3 }}>
            <Image
              src="/assets/agents/cursor.png"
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

  if (deskAiState === 'none') return null

  if (deskAiState === 'connected') {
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

  const waiting = deskAiState === 'waiting'

  return (
    <button
      type="button"
      className={styles.fab}
      aria-label={waiting ? 'Waiting for your AI' : 'Connect your AI'}
      onClick={() => setAiSheet(waiting ? 'waiting' : 'offer')}
    >
      <span className={styles.stackTwo}>
        <span className={`${styles.stackTile} ${styles.stackTileChatgpt}`} style={{ left: 16, zIndex: 1 }}>
          <Image
            src="/assets/agents/chatgpt.jpg"
            alt=""
            width={34}
            height={34}
            className={styles.stackTileChatgptImg}
            unoptimized
          />
        </span>
        <span className={styles.stackTile} style={{ left: 0, zIndex: 2 }}>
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
