'use client'

import Image from 'next/image'
import type { AiClientKind } from '@/lib/desk/aiClientKind'
import styles from './AgentLogoStack.module.css'

type StackSize = 'md' | 'sm'
export type AgentLogoVariant = 'desk' | 'vault'

const STACK: Record<StackSize, { tile: number; overlap: number; containScale: number }> = {
  md: { tile: 34, overlap: 15, containScale: 0.7 },
  sm: { tile: 22, overlap: 10, containScale: 0.72 },
}

/** Desk = ChatGPT + Claude. Vault = Cursor + OpenClaw + Claude Code. */
export function AgentLogoStack({
  size = 'md',
  variant = 'desk',
}: {
  size?: StackSize
  variant?: AgentLogoVariant
}) {
  const s = STACK[size]
  const radius = Math.round(s.tile * 0.26)
  const desk = variant === 'desk'

  return (
    <span
      className={styles.logoStack}
      style={{ height: s.tile }}
      aria-label={
        desk
          ? 'Works with ChatGPT or Claude'
          : 'Works with Cursor, OpenClaw or Claude Code'
      }
    >
      {desk ? (
        <>
          <span
            className={`${styles.logoTile} ${styles.logoChatgpt}`}
            style={{
              zIndex: 2,
              width: s.tile,
              height: s.tile,
              borderRadius: radius,
            }}
          >
            <Image
              src="/assets/agents/chatgpt.jpg"
              alt=""
              width={Math.round(s.tile * s.containScale)}
              height={Math.round(s.tile * s.containScale)}
              className={styles.logoChatgptImg}
              unoptimized
            />
          </span>
          <span
            className={`${styles.logoTile} ${styles.logoOverlap}`}
            style={{
              zIndex: 1,
              width: s.tile,
              height: s.tile,
              borderRadius: radius,
              marginLeft: -s.overlap,
            }}
          >
            <Image
              src="/assets/agents/claude.png"
              alt=""
              width={s.tile}
              height={s.tile}
              className={styles.logoImg}
              unoptimized
            />
          </span>
        </>
      ) : (
        <>
          <span
            className={styles.logoTile}
            style={{
              zIndex: 3,
              width: s.tile,
              height: s.tile,
              borderRadius: radius,
            }}
          >
            <Image
              src="/assets/agents/cursor.png"
              alt=""
              width={s.tile}
              height={s.tile}
              className={styles.logoImg}
              unoptimized
            />
          </span>
          <span
            className={`${styles.logoTile} ${styles.logoOverlap} ${styles.logoOpenclaw}`}
            style={{
              zIndex: 2,
              width: s.tile,
              height: s.tile,
              borderRadius: radius,
              marginLeft: -s.overlap,
            }}
          >
            <Image
              src="/assets/agents/logo-openclaw.png"
              alt=""
              width={s.tile}
              height={s.tile}
              className={styles.logoImg}
              unoptimized
            />
          </span>
          <span
            className={`${styles.logoTile} ${styles.logoOverlap}`}
            style={{
              zIndex: 1,
              width: s.tile,
              height: s.tile,
              borderRadius: radius,
              marginLeft: -s.overlap,
            }}
          >
            <Image
              src="/assets/agents/claude.png"
              alt=""
              width={s.tile}
              height={s.tile}
              className={styles.logoImg}
              unoptimized
            />
          </span>
        </>
      )}
    </span>
  )
}

function AgentTile({
  src,
  size = 28,
  contain,
}: {
  src: string
  size?: number
  contain?: boolean
}) {
  return (
    <span
      className={styles.claudeTile}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.26) }}
      aria-hidden
    >
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        className={contain ? styles.logoChatgptImg : styles.logoImg}
        style={contain ? { width: '70%', height: '70%', margin: 'auto' } : undefined}
        unoptimized
      />
    </span>
  )
}

export function ClaudeTile({ size = 28 }: { size?: number }) {
  return <AgentTile src="/assets/agents/claude.png" size={size} />
}

export function CursorTile({ size = 28 }: { size?: number }) {
  return <AgentTile src="/assets/agents/cursor.png" size={size} />
}

export function ChatGptTile({ size = 28 }: { size?: number }) {
  return <AgentTile src="/assets/agents/chatgpt.jpg" size={size} contain />
}

export function OpenClawTile({ size = 28 }: { size?: number }) {
  return <AgentTile src="/assets/agents/logo-openclaw.png" size={size} />
}

export function NeutralAiTile({ size = 28 }: { size?: number }) {
  return (
    <span
      className={styles.neutralTile}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        fontSize: Math.max(9, Math.round(size * 0.38)),
      }}
      aria-hidden
    >
      AI
    </span>
  )
}

/** Tile for the AI that actually paired. */
export function ConnectedAiTile({
  kind,
  size = 28,
}: {
  kind: AiClientKind
  size?: number
}) {
  if (kind === 'claude') return <ClaudeTile size={size} />
  if (kind === 'cursor') return <CursorTile size={size} />
  if (kind === 'chatgpt') return <ChatGptTile size={size} />
  if (kind === 'openclaw') return <OpenClawTile size={size} />
  return <NeutralAiTile size={size} />
}
