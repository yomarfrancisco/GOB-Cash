'use client'

import type { ReactNode } from 'react'
import Image from 'next/image'
import { Check, Download } from 'lucide-react'
import { DESK_TEAM } from '@/lib/desk/threadModel'
import { ConnectedAiTile } from './AgentLogoStack'
import { useRoutingAiStore } from '@/store/routingAi'
import paidStyles from './PaidOutStackVisual.module.css'
import liqStyles from './LiquidityOpenVisual.module.css'
import activity from '@/app/activity/activity.module.css'
import styles from './RoutingAiConnectedFeed.module.css'

function StatusChip({ label }: { label: string }) {
  return (
    <span className={activity.statusChip}>
      <Check size={14} strokeWidth={2.6} aria-hidden />
      {label}
    </span>
  )
}

function MessageShell({
  agent,
  time,
  title,
  chip,
  body,
  children,
}: {
  agent: (typeof DESK_TEAM)['leo']
  time: string
  title: string
  chip?: string
  body: string
  children?: ReactNode
}) {
  return (
    <article className={activity.activityItem} data-routing-ai-mock="true">
      <div className={activity.activityAvatar}>
        <Image
          src={agent.avatar}
          alt={agent.name}
          width={46}
          height={46}
          className={activity.avatarImg}
          unoptimized
        />
      </div>
      <div className={activity.activityContent}>
        <div className={activity.msgHeaderText}>
          <div className={activity.activitySpeaker}>{agent.name}</div>
          <div className={activity.activityHeader}>
            <div className={activity.activityTitle}>{title}</div>
            <div className={activity.activityTime}>{time}</div>
          </div>
        </div>
        {chip ? (
          <div className={activity.chipRow}>
            <StatusChip label={chip} />
          </div>
        ) : null}
        <p className={activity.activityBody}>{body}</p>
        {children}
      </div>
    </article>
  )
}

function AiInstructionBubble() {
  const clientKind = useRoutingAiStore((s) => s.agentMeta.clientKind)
  return (
    <div className={activity.activityUserReply}>
      <div className={activity.activityUserReplyLabel}>
        <span className={styles.aiLabel}>
          <ConnectedAiTile kind={clientKind} size={14} />
          Your AI
        </span>
        <span className={activity.activityUserReplyTime}>08:58</span>
      </div>
      <div className={activity.activityUserReplyBody}>
        Hold R 50 000. Split the rest 60/40 with Kanimambo Imports.
      </div>
    </div>
  )
}

function SplitPaidOutStack() {
  return (
    <div className={paidStyles.root} aria-label="Payout complete">
      <div className={paidStyles.stack}>
        <div className={[paidStyles.peek, paidStyles.peekMzn].join(' ')} aria-hidden>
          <span className={paidStyles.peekLane}>MZN</span>
          <span className={paidStyles.peekValue}>Mt 0.00</span>
        </div>
        <div className={[paidStyles.peek, paidStyles.peekZar].join(' ')} aria-hidden>
          <span className={paidStyles.peekLane}>ZAR</span>
          <span className={paidStyles.peekValue}>R 50 000 · held</span>
        </div>
        <div className={paidStyles.front}>
          <div className={paidStyles.frontLane}>Your bank</div>
          <div className={paidStyles.frontAmt}>R 318 000</div>
          <div className={paidStyles.frontSub}>received · 2m ago</div>
          <span className={paidStyles.bankTag}>Absa ··9455 + 1</span>
          <span className={paidStyles.check} aria-hidden>
            <Check size={16} strokeWidth={2.8} />
          </span>
        </div>
      </div>
    </div>
  )
}

function HeldStack() {
  return (
    <div className={liqStyles.root} aria-label="Held earning">
      <div className={liqStyles.stack}>
        <div className={[liqStyles.peek, liqStyles.peekMzn].join(' ')} aria-hidden>
          <span className={liqStyles.peekLane}>MZN</span>
          <span className={liqStyles.peekValue}>Mt 0.00 · all converted</span>
        </div>
        <div className={liqStyles.front}>
          <div className={liqStyles.frontLane}>ZAR</div>
          <div className={liqStyles.frontAmt}>R 50 000</div>
          <div className={liqStyles.frontSub}>held · earning</div>
          <span className={liqStyles.liqTrack} aria-hidden title="Earning bar">
            <span className={liqStyles.liqFill} />
          </span>
        </div>
      </div>
    </div>
  )
}

/** Mock connected-AI desk messages — UI only. */
export function RoutingAiConnectedFeed() {
  const sa = DESK_TEAM.leo
  return (
    <div className={styles.feed}>
      <div className={activity.activityList}>
        <AiInstructionBubble />
      </div>
      <div className={activity.activityList}>
        <MessageShell
          agent={sa}
          time="2m ago"
          title="R 318 000 paid out."
          chip="Paid · split"
          body="R 190 800 in Absa ··9455, R 127 200 to Kanimambo Imports."
        >
          <SplitPaidOutStack />
          <button type="button" className={activity.replyButton} style={{ marginTop: 8 }}>
            <Download size={16} strokeWidth={2.2} aria-hidden />
            Download proof
          </button>
        </MessageShell>
      </div>
      <div className={activity.activityList}>
        <MessageShell
          agent={sa}
          time="now"
          title="R 50 000 held."
          chip="Earning"
          body="It funds other deliveries while it waits, and you're paid for that. Ask your AI to pay it out any time."
        >
          <HeldStack />
        </MessageShell>
      </div>
    </div>
  )
}
