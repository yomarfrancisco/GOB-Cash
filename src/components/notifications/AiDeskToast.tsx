'use client'

import { useEffect } from 'react'
import { useRoutingAiStore } from '@/store/routingAi'
import styles from './AiDeskToast.module.css'

const TOAST_MS = 2500

/** Toast above the AI FAB (disconnect / pause / resume) — standard light chrome. */
export function AiDeskToast() {
  const toast = useRoutingAiStore((s) => s.aiToast)
  const clearAiToast = useRoutingAiStore((s) => s.clearAiToast)

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => clearAiToast(), TOAST_MS)
    return () => window.clearTimeout(id)
  }, [toast, clearAiToast])

  if (!toast) return null

  return (
    <div className={styles.toast} role="status" aria-live="polite" key={toast.id}>
      {toast.message}
    </div>
  )
}
