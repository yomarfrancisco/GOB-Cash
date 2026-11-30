import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  marginUsdcFromSpreadMzn,
  pickSettleMarginUsdc,
  spreadMznFromReserveTx,
  sumCorridorMarginUsdc,
} from './capitalMargin'

describe('capitalMargin', () => {
  it('computes MZN spread from ZAR × (sell − cost)', () => {
    // 1000 ZAR × (4.4 − 4.0) = 400 MZN
    assert.equal(
      spreadMznFromReserveTx({
        amountZar: 1000,
        sellRateMZNperZAR: 4.4,
        costRateMZNperZAR: 4.0,
      }),
      400
    )
  })

  it('converts spread MZN to USDC via usdMzn', () => {
    // 640 MZN / 64 MZN per USD = 10 USDC
    assert.equal(marginUsdcFromSpreadMzn(640, 64), 10)
  })

  it('sums corridor margin across txs', () => {
    const r = sumCorridorMarginUsdc({
      usdMzn: 64,
      txs: [
        { amountZar: 1000, sellRateMZNperZAR: 4.4, costRateMZNperZAR: 4.0 },
        { amountZar: 500, sellRateMZNperZAR: 4.4, costRateMZNperZAR: 4.0 },
      ],
    })
    assert.equal(r.spreadMzn, 600)
    assert.equal(r.marginUsdc, 9.375)
    assert.equal(r.txCount, 2)
  })

  it('prefers corridor margin over filled×return floor', () => {
    assert.deepEqual(
      pickSettleMarginUsdc({
        corridorMarginUsdc: 12,
        filledUsdc: 1000,
        cycleReturnPct: 6,
      }),
      { marginUsdc: 12, source: 'corridor_spread' }
    )
    assert.deepEqual(
      pickSettleMarginUsdc({
        corridorMarginUsdc: 0,
        filledUsdc: 1000,
        cycleReturnPct: 6,
      }),
      { marginUsdc: 60, source: 'filled_return' }
    )
  })
})
