import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cycleDayToSettleAt,
  demandUsdcFromDeskPlan,
  deskShortfallZar,
  marginFromFilledReturn,
  resolveCycleMarginUsdc,
  shortfallToDemandUsdc,
} from './capitalDeskBridge'

describe('capitalDeskBridge', () => {
  it('sums ZAR shortfall from want − booked', () => {
    assert.equal(
      deskShortfallZar([
        { wantZar: 100_000, bookedZar: 60_000 },
        { wantZar: 20_000, bookedZar: 20_000 },
        { wantZar: 10_000, bookedZar: 0 },
      ]),
      50_000
    )
  })

  it('converts shortfall to demand USDC', () => {
    assert.equal(shortfallToDemandUsdc(1810, 18.1), 100)
    const d = demandUsdcFromDeskPlan([{ wantZar: 1810, bookedZar: 0 }], 18.1)
    assert.equal(d.demandUsdc, 100)
    assert.equal(d.shortfallZar, 1810)
  })

  it('floors margin from filled × return %', () => {
    assert.equal(marginFromFilledReturn(1000, 6), 60)
  })

  it('prefers recorded margin when present', () => {
    assert.deepEqual(
      resolveCycleMarginUsdc({ marginUsdc: 12.5, filledUsdc: 1000, cycleReturnPct: 6 }),
      { marginUsdc: 12.5, source: 'recorded' }
    )
    assert.deepEqual(
      resolveCycleMarginUsdc({ marginUsdc: null, filledUsdc: 1000, cycleReturnPct: 6 }),
      { marginUsdc: 60, source: 'filled_return' }
    )
  })

  it('settles yesterday SAST day at return', () => {
    // 2026-12-01 09:00 SAST = 2026-12-01 07:00 UTC
    const at = Date.parse('2026-12-01T07:00:00.000Z')
    assert.equal(cycleDayToSettleAt(at), '2026-11-30')
  })
})
