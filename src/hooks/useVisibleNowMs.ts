'use client'

import { useEffect, useState, type RefObject } from 'react'

/**
 * Clock that only ticks while `rootRef` is on screen.
 * Keeps countdown / progress UI alive without burning the main thread offscreen.
 */
export function useVisibleNowMs(
  rootRef: RefObject<HTMLElement | null>,
  intervalMs = 250,
  active = true
): number {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!active) return

    let intervalId = 0
    let raf = 0
    let obs: IntersectionObserver | null = null
    let cancelled = false

    const stop = () => {
      if (intervalId) {
        window.clearInterval(intervalId)
        intervalId = 0
      }
    }
    const start = () => {
      if (intervalId || cancelled) return
      setNowMs(Date.now())
      intervalId = window.setInterval(() => setNowMs(Date.now()), intervalMs)
    }

    const attach = (node: HTMLElement) => {
      if (typeof IntersectionObserver === 'undefined') {
        start()
        return
      }
      obs = new IntersectionObserver(
        (entries) => {
          if (cancelled) return
          if (entries.some((e) => e.isIntersecting)) start()
          else stop()
        },
        { root: null, threshold: 0.05, rootMargin: '48px 0px' }
      )
      obs.observe(node)
    }

    const tryAttach = () => {
      const node = rootRef.current
      if (node) {
        attach(node)
        return
      }
      // Ref may not be set on the first effect tick; retry once after paint.
      raf = window.requestAnimationFrame(() => {
        if (cancelled) return
        const retry = rootRef.current
        if (retry) attach(retry)
        else start()
      })
    }

    tryAttach()
    return () => {
      cancelled = true
      if (raf) cancelAnimationFrame(raf)
      obs?.disconnect()
      stop()
    }
  }, [active, intervalMs, rootRef])

  return nowMs
}
