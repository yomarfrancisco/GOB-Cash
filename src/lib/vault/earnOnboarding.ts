export type EarnOnboardingEvent =
  | 'phantom_detected'
  | 'phantom_linked'
  | 'deposit_completed'
  | 'pag_earned'
  | 'checklist_hidden'

export type EarnOnboardingHistoryItem = {
  atMs: number
  event: EarnOnboardingEvent
  detail?: string
}

export type EarnOnboardingState = {
  phantomDetectedAtMs: number | null
  phantomLinkedAtMs: number | null
  depositCompletedAtMs: number | null
  pagEarnedAtMs: number | null
  checklistHiddenAtMs: number | null
  history: EarnOnboardingHistoryItem[]
}

export const EMPTY_EARN_ONBOARDING: EarnOnboardingState = {
  phantomDetectedAtMs: null,
  phantomLinkedAtMs: null,
  depositCompletedAtMs: null,
  pagEarnedAtMs: null,
  checklistHiddenAtMs: null,
  history: [],
}

export function parseEarnOnboarding(raw: unknown): EarnOnboardingState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_EARN_ONBOARDING, history: [] }
  const o = raw as Record<string, unknown>
  const historyRaw = Array.isArray(o.history) ? o.history : []
  const history: EarnOnboardingHistoryItem[] = []
  for (const row of historyRaw) {
    if (!row || typeof row !== 'object') continue
    const r = row as Record<string, unknown>
    const event = String(r.event || '') as EarnOnboardingEvent
    const atMs = Number(r.atMs) || 0
    if (!atMs) continue
    if (
      event !== 'phantom_detected' &&
      event !== 'phantom_linked' &&
      event !== 'deposit_completed' &&
      event !== 'pag_earned' &&
      event !== 'checklist_hidden'
    ) {
      continue
    }
    history.push({
      atMs,
      event,
      detail: r.detail == null ? undefined : String(r.detail),
    })
  }
  return {
    phantomDetectedAtMs:
      o.phantomDetectedAtMs == null ? null : Number(o.phantomDetectedAtMs) || null,
    phantomLinkedAtMs: o.phantomLinkedAtMs == null ? null : Number(o.phantomLinkedAtMs) || null,
    depositCompletedAtMs:
      o.depositCompletedAtMs == null ? null : Number(o.depositCompletedAtMs) || null,
    pagEarnedAtMs: o.pagEarnedAtMs == null ? null : Number(o.pagEarnedAtMs) || null,
    checklistHiddenAtMs:
      o.checklistHiddenAtMs == null ? null : Number(o.checklistHiddenAtMs) || null,
    history,
  }
}
