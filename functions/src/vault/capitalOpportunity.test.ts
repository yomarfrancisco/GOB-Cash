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

  it('uses step-down return in the open window', () => {
    // 2026-12-01 10:30 SAST = 08:30 UTC
    assert.equal(liveCycleReturnPct(Date.parse('2026-12-01T08:30:00.000Z')), 6.25)
    // before open 08:00 SAST = 06:00 UTC
    assert.equal(liveCycleReturnPct(Date.parse('2026-12-01T06:00:00.000Z')), 6)
    // after cutoff 16:00 SAST = 14:00 UTC
    assert.equal(liveCycleReturnPct(Date.parse('2026-12-01T14:00:00.000Z')), 6)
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
