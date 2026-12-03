import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildOpportunitySnapshot,
  liveCycleReturnPct,
  opportunityFeedPayload,
  utilizationPct,
} from './capitalOpportunity'

describe('capitalOpportunity', () => {
  it('computes utilization from filled vs demand', () => {
    assert.equal(utilizationPct(50, 100), 50)
    assert.equal(utilizationPct(0, 0), 0)
    assert.equal(utilizationPct(120, 100), 100)
  })

  it('follows the liquidity curve (morning > post-cutoff; ~1% band)', () => {
    // 2026-12-01 10:30 SAST = 08:30 UTC (month-edge seasonality)
    const morning = liveCycleReturnPct(Date.parse('2026-12-01T08:30:00.000Z'))
    // 16:00 SAST = 14:00 UTC — soft after bank cutoff
    const afternoon = liveCycleReturnPct(Date.parse('2026-12-01T14:00:00.000Z'))
    // 04:00 SAST = 02:00 UTC — peak value window
    const preDawn = liveCycleReturnPct(Date.parse('2026-12-01T02:00:00.000Z'))
    assert.ok(morning > afternoon, `morning ${morning} should exceed afternoon ${afternoon}`)
    assert.ok(preDawn > afternoon, `pre-dawn ${preDawn} should exceed afternoon ${afternoon}`)
    assert.ok(morning >= 0.5 && morning <= 1.5)
    assert.ok(afternoon >= 0.4 && afternoon <= 1.2)
  })

  it('builds a snapshot and feed payload', () => {
    const snap = buildOpportunitySnapshot({
      cycleDay: '2026-12-01',
      demandUsdc: 200,
      filledUsdc: 80,
      openOfferUsdc: 40,
      status: 'committed',
      cycleReturnPct: 6,
      shortfallZar: 3620,
    })
    assert.equal(snap.utilizationPct, 40)
    assert.equal(snap.corridor, 'MZN_ZAR')
    const feed = opportunityFeedPayload(snap, [snap], { maxAllocationUsdc: 5000 })
    assert.equal(feed.opportunities.length, 1)
    assert.equal(feed.history.length, 1)
  })
})
