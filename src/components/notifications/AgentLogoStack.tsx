'use client'

import Image from 'next/image'
import styles from './AgentLogoStack.module.css'

export function AgentLogoStack() {
  return (
    <span className={styles.logoStack} aria-label="Works with Claude, Cursor and ChatGPT">
      <span className={styles.logoTile} style={{ zIndex: 3 }}>
        <Image
          src="/assets/agents/claude.png"
          alt=""
          width={34}
          height={34}
          className={styles.logoImg}
          unoptimized
        />
      </span>
      <span className={`${styles.logoTile} ${styles.logoOverlap}`} style={{ zIndex: 2 }}>
        <Image
          src="/assets/agents/cursor.png"
          alt=""
          width={34}
          height={34}
          className={styles.logoImg}
          unoptimized
        />
      </span>
      <span
        className={`${styles.logoTile} ${styles.logoOverlap} ${styles.logoChatgpt}`}
        style={{ zIndex: 1 }}
      >
        <Image
          src="/assets/agents/chatgpt.jpg"
          alt=""
          width={34}
          height={34}
          className={styles.logoChatgptImg}
          unoptimized
        />
      </span>
    </span>
  )
}

export function ClaudeTile({ size = 28 }: { size?: number }) {
  return (
    <span
      className={styles.claudeTile}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.26) }}
      aria-hidden
    >
      <Image
        src="/assets/agents/claude.png"
        alt=""
        width={size}
        height={size}
        className={styles.logoImg}
        unoptimized
      />
    </span>
  )
}
