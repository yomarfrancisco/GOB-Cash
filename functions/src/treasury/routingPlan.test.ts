import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  assembleRoutingPlan,
  formatPlanWhenLabel,
  nextLiquidityOpenMs,
  nextOperatingLiquidityOpenMs,
  packDualRailResidual,
  packWithin24hBankWindows,
  projectOpenCount,
} from './routingPlan'

const MORNING = Date.UTC(2026, 10, 10, 6, 0, 0) // Tue 10 Nov 2026 08:00 SAST

describe('routingPlan', () => {
  it('returns null when there is no residual (fully liquid)', () => {
    const plan = assembleRoutingPlan({
      nowMs: MORNING,
      fundedMzn: 90_000,
      zarLiquid: 20_134.23,
      mznResidual: 0,
      rate: 4.47,
    })
    assert.equal(plan, null)
  })

  it('returns null when funded MZN is empty', () => {
    assert.equal(
      assembleRoutingPlan({
        nowMs: MORNING,
        fundedMzn: 0,
        zarLiquid: 0,
        mznResidual: 1000,
        rate: 4.47,
      }),
      null
    )
  })

  it('packs residual into within-24h bank windows (Part 56)', () => {
    const residualZar = 1_000_000
    const rate = 4.47
    const mznResidual = residualZar * rate
    const plan = assembleRoutingPlan({
      nowMs: MORNING,
      fundedMzn: mznResidual,
      zarLiquid: 0,
      mznResidual,
      rate,
    })
    assert.ok(plan)
    assert.equal(plan!.eftZar, 0)
    assert.ok(plan!.cardZar > 0)
    assert.ok(plan!.legs.every((l) => l.channel === 'card' || l.channel === 'instant'))
    assert.ok(plan!.fullLiquidAtMs != null)
    assert.ok(plan!.fullLiquidAtMs! - MORNING <= 24 * 60 * 60_000 + 30 * 60_000)
    assert.match(plan!.sentence, /Banks release rand in limited windows/i)
    assert.match(plan!.learningNote || plan!.note, /Planned from \d+ past settlements/i)
    assert.ok(!plan!.legs.some((l) => /guaranteed/i.test(l.chip)))
    for (let i = 1; i < plan!.legs.length; i++) {
      const prev = plan!.legs[i - 1].landsAtMs == null ? 0 : plan!.legs[i - 1].landsAtMs!
      const next = plan!.legs[i].landsAtMs == null ? 0 : plan!.legs[i].landsAtMs!
      assert.ok(prev <= next)
    }
  })

  it('includes liquid-now leg and why-split sentence when zar is already in bank', () => {
    const plan = assembleRoutingPlan({
      nowMs: MORNING,
      fundedMzn: 1_991_000,
      zarLiquid: 100_000,
      mznResidual: 1_544_000,
      rate: 4.47,
    })
    assert.ok(plan)
    assert.ok(plan!.legs.some((l) => l.chip === 'Liquid now'))
    assert.match(plan!.sentence, /is already in your bank/i)
    assert.match(plan!.sentence, /split the rest to fit each one/i)
    assert.ok(plan!.fullLiquidAtMs! - MORNING <= 24 * 60 * 60_000 + 30 * 60_000)
  })

  it('packWithin24hBankWindows keeps all slots inside ~24 h', () => {
    const slots = packWithin24hBankWindows({ residualZar: 5_000_000, nowMs: MORNING })
    assert.ok(slots.length >= 3)
    const last = slots[slots.length - 1]!
    assert.ok(last.landsAtMs - MORNING <= 24 * 60 * 60_000 + 30 * 60_000)
    const sum = slots.reduce((s, row) => s + row.amountZar, 0)
    assert.ok(Math.abs(sum - 5_000_000) < 0.02)
  })

  it('packWithin24hBankWindows varies amounts (not equal slices) and still sums', () => {
    // Mirrors the live desk case: ~R1.09m residual → 5 windows must not be equal.
    const residualZar = 1_090_766
    const slots = packWithin24hBankWindows({ residualZar, nowMs: MORNING })
    assert.ok(slots.length >= 4)
    const sum = slots.reduce((s, row) => s + row.amountZar, 0)
    assert.ok(Math.abs(sum - residualZar) < 0.02, `sum=${sum}`)
    const amounts = slots.map((s) => s.amountZar)
    const unique = new Set(amounts.map((a) => Math.round(a * 100) / 100))
    assert.ok(
      unique.size >= 2,
      `expected uneven probing amounts, got ${amounts.join(', ')}`
    )
    // No two consecutive non-final equal slices at the old equal-split size.
    const equalSlice = residualZar / slots.length
    const nearEqual = amounts.filter((a) => Math.abs(a - equalSlice) < 1).length
    assert.ok(
      nearEqual < slots.length,
      `all slots near equal ${equalSlice}: ${amounts.join(', ')}`
    )
    for (const a of amounts) {
      assert.ok(a >= 400 - 0.02, `probe floor violated: ${a}`)
    }
  })

  it('packWithin24hBankWindows is stable for the same residual+minute', () => {
    const a = packWithin24hBankWindows({ residualZar: 1_090_766, nowMs: MORNING })
    const b = packWithin24hBankWindows({ residualZar: 1_090_766, nowMs: MORNING + 15_000 })
    assert.deepEqual(
      a.map((s) => s.amountZar),
      b.map((s) => s.amountZar)
    )
  })

  it('packDualRailResidual still matches ops R1m doctrine numbers', () => {
    const packed = packDualRailResidual({
      residualZar: 1_000_000,
      nowMs: MORNING,
      nextOpenAtMs: nextOperatingLiquidityOpenMs(MORNING),
      plannedDayTargetZar: 30_000,
    })
    assert.equal(packed.cardZar, 90_000)
    assert.equal(packed.eftZar, 910_000)
    assert.equal(packed.cardLegs.length, 3)
  })

  it('skips Sunday when walking dual-rail card operating days', () => {
    const friMorning = Date.UTC(2026, 10, 13, 6, 0, 0) // Fri 13 Nov 2026 08:00 SAST
    const packed = packDualRailResidual({
      residualZar: 90_000,
      nowMs: friMorning,
      nextOpenAtMs: nextOperatingLiquidityOpenMs(friMorning),
      plannedDayTargetZar: 30_000,
      cardHorizonOperatingDays: 3,
    })
    assert.equal(packed.cardLegs.length, 3)
    const dows = packed.cardLegs.map((l) => {
      const shifted = new Date(l.landsAtMs + 2 * 60 * 60 * 1000)
      return shifted.getUTCDay()
    })
    assert.deepEqual(dows, [5, 6, 1]) // Fri, Sat, Mon
    assert.ok(!dows.includes(0))
  })

  it('projects multi-day open counts from daily reserve (fund helper)', () => {
    const opens = projectOpenCount({
      amountZar: 250_000,
      dailyCapZar: 100_000,
      reservePoolZar: 100_000,
      queueAheadZar: 0,
    })
    assert.equal(opens, 3)
  })

  it('formats open labels in SAST', () => {
    const open = nextLiquidityOpenMs(MORNING)
    const label = formatPlanWhenLabel(open)
    assert.match(label, /09:00/)
  })
})
