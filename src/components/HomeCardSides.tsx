'use client'

import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import CardStack, { type CardStackHandle, type CardType } from '@/components/CardStack'
import type { FxRates } from '@/lib/exchangeRates/useFxRates'
import { useDeskChromeStore, type HomeSide } from '@/store/deskChrome'
import '@/styles/home-card-sides.css'

/** Thin edge peek of the other stack at rest (matches 64.1 / 64.3). */
const PEEK_PX = 14
/** Snap when dragged past ~⅓ of the travel distance. */
const SNAP_RATIO = 1 / 3
/** Quick flick threshold (px / ms). */
const FLICK_VX = 0.55
/** Finger swipe settle — matches `.is-settling` (320ms). */
const SETTLE_MS_SWIPE = 340
/** FAB double-tap settle — matches `.is-settling-fab` (500ms). */
const SETTLE_MS_FAB = 520

type HomeCardSidesProps = {
  onTopCardChange?: (cardType: CardType) => void
  flipControllerRef?: React.MutableRefObject<{ pause: () => void; resume: () => void } | null>
  aiCycleControllerRef?: React.MutableRefObject<{ pause: () => void; resume: () => void } | null>
  onCardClick?: () => void
  onCreditSurprise?: (amountZAR: number) => void
  onApyPillClick?: (cardType: CardType, amount: number) => void
  fxRates?: FxRates | null
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

const HomeCardSides = forwardRef<CardStackHandle, HomeCardSidesProps>(function HomeCardSides(
  {
    onTopCardChange,
    flipControllerRef,
    aiCycleControllerRef,
    onCardClick,
    onCreditSurprise,
    onApyPillClick,
    fxRates,
  },
  ref
) {
  const homeSide = useDeskChromeStore((s) => s.homeSide)
  const homeSideMotion = useDeskChromeStore((s) => s.homeSideMotion)
  const setHomeSide = useDeskChromeStore((s) => s.setHomeSide)
  const setHomeSideMotion = useDeskChromeStore((s) => s.setHomeSideMotion)
  const setHomeSideProgress = useDeskChromeStore((s) => s.setHomeSideProgress)
  const hydrateHomeSide = useDeskChromeStore((s) => s.hydrateHomeSide)

  const viewportRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [dragPx, setDragPx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [settling, setSettling] = useState(false)

  const dragPxRef = useRef(0)
  const homeSideRef = useRef(homeSide)
  homeSideRef.current = homeSide
  const homeSideMotionRef = useRef(homeSideMotion)
  homeSideMotionRef.current = homeSideMotion
  const sendTopRef = useRef<CardType>('mzn')
  const fundTopRef = useRef<CardType>('earn')
  const onTopCardChangeRef = useRef(onTopCardChange)
  onTopCardChangeRef.current = onTopCardChange

  const pointerIdRef = useRef<number | null>(null)
  const startXRef = useRef(0)
  const startYRef = useRef(0)
  const axisRef = useRef<'undecided' | 'x' | 'y'>('undecided')
  const lastSampleRef = useRef<{ x: number; t: number }>({ x: 0, t: 0 })
  const velocityRef = useRef(0)

  useEffect(() => {
    hydrateHomeSide()
  }, [hydrateHomeSide])

  // Keep page top-card in sync when switching sides (inactive stack stops reporting).
  useEffect(() => {
    onTopCardChangeRef.current?.(
      homeSide === 'fund' ? fundTopRef.current : sendTopRef.current
    )
    const motion = homeSideMotionRef.current
    setSettling(true)
    const settleMs = motion === 'fab' ? SETTLE_MS_FAB : SETTLE_MS_SWIPE
    const t = window.setTimeout(() => {
      setSettling(false)
      if (motion === 'fab') setHomeSideMotion('swipe')
    }, settleMs)
    return () => window.clearTimeout(t)
  }, [homeSide, setHomeSideMotion])

  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Panes are slightly narrower than the viewport so the sibling stack peeks in at rest.
  const paneW = width > 0 ? Math.max(1, width - PEEK_PX) : 0
  const stride = width > 0 ? Math.max(1, width - 2 * PEEK_PX) : 0
  const baseTx = homeSide === 'fund' ? -stride : 0
  const tx = baseTx + dragPx

  const progress = stride > 0 ? clamp(-tx / stride, 0, 1) : homeSide === 'fund' ? 1 : 0

  useEffect(() => {
    setHomeSideProgress(progress)
  }, [progress, setHomeSideProgress])

  const settleTo = useCallback(
    (side: HomeSide) => {
      setDragPx(0)
      dragPxRef.current = 0
      setDragging(false)
      setSettling(true)
      setHomeSide(side, 'swipe')
      window.setTimeout(() => setSettling(false), SETTLE_MS_SWIPE)
    },
    [setHomeSide]
  )

  const finishDrag = useCallback(() => {
    const side = homeSideRef.current
    const offset = dragPxRef.current
    const w = viewportRef.current?.clientWidth ?? width
    const strideNow = Math.max(1, w - 2 * PEEK_PX)
    // Position on the Send→Fund axis after this drag (0 = send, 1 = fund).
    const from = side === 'fund' ? 1 : 0
    const nextProgress = clamp(from - offset / strideNow, 0, 1)
    const vx = velocityRef.current

    let target: HomeSide = side
    if (vx <= -FLICK_VX) target = 'fund'
    else if (vx >= FLICK_VX) target = 'send'
    else if (side === 'send' && nextProgress >= SNAP_RATIO) target = 'fund'
    else if (side === 'fund' && nextProgress <= 1 - SNAP_RATIO) target = 'send'
    else target = nextProgress >= 0.5 ? 'fund' : 'send'

    settleTo(target)
  }, [settleTo, width])

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    pointerIdRef.current = e.pointerId
    startXRef.current = e.clientX
    startYRef.current = e.clientY
    axisRef.current = 'undecided'
    velocityRef.current = 0
    lastSampleRef.current = { x: e.clientX, t: e.timeStamp }
    setSettling(false)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointerIdRef.current !== e.pointerId) return
    const dx = e.clientX - startXRef.current
    const dy = e.clientY - startYRef.current

    if (axisRef.current === 'undecided') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        axisRef.current = 'x'
        setDragging(true)
        try {
          viewportRef.current?.setPointerCapture(e.pointerId)
        } catch {
          // ignore
        }
      } else {
        axisRef.current = 'y'
        pointerIdRef.current = null
        return
      }
    }

    if (axisRef.current !== 'x') return
    e.preventDefault()

    const side = homeSideRef.current
    const w = viewportRef.current?.clientWidth ?? width
    const strideNow = Math.max(1, w - 2 * PEEK_PX)
    // Rubber-band past ends lightly.
    let next = dx
    if (side === 'send') {
      next = clamp(dx, -strideNow * 1.08, strideNow * 0.12)
    } else {
      next = clamp(dx, -strideNow * 0.12, strideNow * 1.08)
    }
    dragPxRef.current = next
    setDragPx(next)

    const dt = Math.max(1, e.timeStamp - lastSampleRef.current.t)
    velocityRef.current = (e.clientX - lastSampleRef.current.x) / dt
    lastSampleRef.current = { x: e.clientX, t: e.timeStamp }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (pointerIdRef.current !== e.pointerId) return
    const wasHorizontal = axisRef.current === 'x'
    pointerIdRef.current = null
    axisRef.current = 'undecided'
    try {
      viewportRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    if (wasHorizontal) finishDrag()
    else {
      setDragging(false)
      setDragPx(0)
      dragPxRef.current = 0
    }
  }

  const onPointerCancel = (e: React.PointerEvent) => {
    if (pointerIdRef.current !== e.pointerId) return
    pointerIdRef.current = null
    axisRef.current = 'undecided'
    settleTo(homeSideRef.current)
  }

  const goSide = (side: HomeSide) => {
    if (side === homeSide && !dragging) return
    settleTo(side)
  }

  const shared = {
    onCardClick,
    onCreditSurprise,
    onApyPillClick,
    fxRates,
  }

  return (
    <div className="home-card-sides-wrap">
      <div
        ref={viewportRef}
        className="home-card-sides"
        style={{ touchAction: dragging ? 'none' : 'pan-y' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <div
          className={[
            'home-card-sides-track',
            dragging ? 'is-dragging' : '',
            settling && homeSideMotion === 'fab' ? 'is-settling-fab' : '',
            settling && homeSideMotion !== 'fab' ? 'is-settling' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            transform: `translate3d(${tx}px, 0, 0)`,
            width: paneW > 0 ? paneW * 2 : '200%',
          }}
        >
          <div
            className="home-card-sides-pane"
            aria-hidden={homeSide !== 'send'}
            style={paneW > 0 ? { flexBasis: paneW, width: paneW, maxWidth: paneW } : undefined}
          >
            <CardStack
              ref={ref}
              modeOverride="desk"
              interactive={homeSide === 'send' && !dragging}
              onTopCardChange={(cardType) => {
                sendTopRef.current = cardType
                if (homeSideRef.current === 'send') onTopCardChangeRef.current?.(cardType)
              }}
              flipControllerRef={flipControllerRef}
              aiCycleControllerRef={aiCycleControllerRef}
              {...shared}
            />
          </div>
          <div
            className="home-card-sides-pane"
            aria-hidden={homeSide !== 'fund'}
            style={paneW > 0 ? { flexBasis: paneW, width: paneW, maxWidth: paneW } : undefined}
          >
            <CardStack
              modeOverride="earn"
              interactive={homeSide === 'fund' && !dragging}
              onTopCardChange={(cardType) => {
                fundTopRef.current = cardType
                if (homeSideRef.current === 'fund') onTopCardChangeRef.current?.(cardType)
              }}
              {...shared}
            />
          </div>
        </div>
      </div>

      <div className="home-card-sides-markers" role="tablist" aria-label="Home card side">
        <button
          type="button"
          role="tab"
          className={`home-card-sides-dot${homeSide === 'send' ? ' is-active' : ''}`}
          aria-selected={homeSide === 'send'}
          aria-label="Send cards"
          onClick={() => goSide('send')}
        />
        <button
          type="button"
          role="tab"
          className={`home-card-sides-dot${homeSide === 'fund' ? ' is-active' : ''}`}
          aria-selected={homeSide === 'fund'}
          aria-label="Fund cards"
          onClick={() => goSide('fund')}
        />
      </div>
    </div>
  )
})

export default HomeCardSides
