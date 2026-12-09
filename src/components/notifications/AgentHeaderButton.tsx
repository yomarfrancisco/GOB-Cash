'use client'

import Image from 'next/image'
import { useRoutingAiStore } from '@/store/routingAi'
import { useEarnAgentStore } from '@/store/earnAgent'
import {
  isAgentConnected,
  isAgentWaiting,
} from '@/lib/agent/agentConnection'
import listStyles from '@/components/Inbox/FinancialInboxListSheet.module.css'
import styles from './AgentHeaderButton.module.css'

/**
 * Quiet header control — left of close. Spark when idle, avatar when paired.
 */
export function AgentHeaderButton() {
  const deskAiState = useRoutingAiStore((s) => s.aiState)
  const aiSheet = useRoutingAiStore((s) => s.aiSheet)
  const setAiSheet = useRoutingAiStore((s) => s.setAiSheet)
  const earnAgent = useEarnAgentStore((s) => s.agent)
  const waitingPrompt = useEarnAgentStore((s) => s.waitingPrompt)

  const connected = isAgentConnected({ deskAiState, earnAgent })
  const waiting = isAgentWaiting({ deskAiState, earnAgent, waitingPrompt })

  const onClick = () => {
    if (connected) {
      setAiSheet(aiSheet === 'agent' || aiSheet === 'limits' ? 'none' : 'agent')
      return
    }
    if (waiting || aiSheet === 'waiting') {
      setAiSheet(aiSheet === 'waiting' ? 'none' : 'waiting')
      return
    }
    setAiSheet(aiSheet === 'offer' ? 'none' : 'offer')
  }

  return (
    <button
      type="button"
      className={`${listStyles.deskAskClose} ${styles.aiBtn}${
        connected ? ` ${styles.aiBtnConnected}` : ''
      }`}
      aria-label={connected ? 'Your agent' : 'Connect your AI'}
      aria-pressed={connected}
      onClick={onClick}
    >
      {connected ? (
        <Image
          src="/assets/avatar-profile.png"
          alt=""
          width={48}
          height={48}
          className={styles.avatar}
          unoptimized
        />
      ) : (
        <Image
          src="/assets/agents/ai-spark.svg"
          alt=""
          width={22}
          height={22}
          className={styles.spark}
          unoptimized
        />
      )}
    </button>
  )
}
