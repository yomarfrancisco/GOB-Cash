import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CAPITAL_CORRIDOR,
  bucketsFromPosition,
  cancelOffer,
  commitOffered,
  emptyBuckets,
  fillOffersFifo,
  offerEligible,
  offerIdle,
  providerRewardFromMargin,
  requestRedemption,
  settleCycle,
  type CapitalOffer,
} from './capitalLedger'

function offer(partial: Partial<CapitalOffer> & Pick<CapitalOffer, 'id' | 'amountUsdc' | 'offeredAtMs'>): CapitalOffer {
  return {
    uid: 'u1',
    corridor: CAPITAL_CORRIDOR,
    minReturnPct: 2.5,
    maxCommitmentHours: 48,
    status: 'open',
    ...partial,
  }
}

describe('capitalLedger', () => {
  it('offers idle into the cycle book', () => {
    const base = { ...emptyBuckets(), suppliedUsdc: 100, idleUsdc: 100 }
    const r = offerIdle(base, 40)
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.buckets.idleUsdc, 60)
    assert.equal(r.buckets.offeredUsdc, 40)
  })

  it('rejects offer beyond idle', () => {
    const r = offerIdle({ ...emptyBuckets(), suppliedUsdc: 10, idleUsdc: 10 }, 11)
    assert.equal(r.ok, false)
  })

  it('cancels an open offer back to idle', () => {
    const r = cancelOffer({ ...emptyBuckets(), suppliedUsdc: 50, idleUsdc: 10, offeredUsdc: 40 }, 40)
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.buckets.idleUsdc, 50)
    assert.equal(r.buckets.offeredUsdc, 0)
  })

  it('commits offered → used', () => {
    const r = commitOffered({ ...emptyBuckets(), suppliedUsdc: 50, offeredUsdc: 50 }, 50)
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.buckets.usedUsdc, 50)
    assert.equal(r.buckets.offeredUsdc, 0)
  })

  it('redeems idle immediately and queues committed', () => {
    const idle = requestRedemption(
      { ...emptyBuckets(), suppliedUsdc: 80, idleUsdc: 30, usedUsdc: 50 },
      30
    )
    assert.equal(idle.ok, true)
    if (!idle.ok) return
    assert.equal(idle.mode, 'idle')
    assert.equal(idle.buckets.suppliedUsdc, 50)
    assert.equal(idle.buckets.idleUsdc, 0)

    const queued = requestRedemption(
      { ...emptyBuckets(), suppliedUsdc: 50, usedUsdc: 50 },
      20
    )
    assert.equal(queued.ok, true)
    if (!queued.ok) return
    assert.equal(queued.mode, 'queued')
    assert.equal(queued.buckets.redemptionRequestedUsdc, 20)
    assert.equal(queued.buckets.usedUsdc, 50)
  })

  it('refuses mid-cycle force redeem beyond queue capacity', () => {
    const r = requestRedemption(
      { ...emptyBuckets(), suppliedUsdc: 50, usedUsdc: 50, redemptionRequestedUsdc: 50 },
      1
    )
    assert.equal(r.ok, false)
  })

  it('settles used: reward to idle, queued principal leaves', () => {
    const r = settleCycle(
      {
        ...emptyBuckets(),
        suppliedUsdc: 100,
        usedUsdc: 100,
        redemptionRequestedUsdc: 40,
      },
      5
    )
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.releasedUsdc, 40)
    assert.equal(r.returnedToIdleUsdc, 60)
    assert.equal(r.buckets.usedUsdc, 0)
    assert.equal(r.buckets.redemptionRequestedUsdc, 0)
    assert.equal(r.buckets.idleUsdc, 65)
    assert.equal(r.buckets.suppliedUsdc, 65)
    assert.equal(r.buckets.earnedUsdToday, 5)
  })

  it('fills eligible offers FIFO and skips ineligible', () => {
    const offers = [
      offer({ id: 'late', amountUsdc: 30, offeredAtMs: 300, minReturnPct: 2 }),
      offer({ id: 'early-hi', amountUsdc: 50, offeredAtMs: 100, minReturnPct: 10 }),
      offer({ id: 'early-ok', amountUsdc: 40, offeredAtMs: 200, minReturnPct: 2 }),
    ]
    const cycle = {
      corridor: CAPITAL_CORRIDOR,
      cycleReturnPct: 6,
      lockHours: 24,
      demandUsdc: 50,
    }
    assert.equal(offerEligible(offers[1]!, cycle), false)
    const fills = fillOffersFifo(offers, cycle)
    assert.deepEqual(
      fills.map((f) => [f.offer.id, f.fillUsdc]),
      [
        ['early-ok', 40],
        ['late', 10],
      ]
    )
  })

  it('splits provider reward pro-rata from vault-attributable margin (40% default)', () => {
    assert.equal(
      providerRewardFromMargin({
        marginUsdc: 100,
        providerSharePct: 0.5,
        usedUsdc: 25,
        totalUsedUsdc: 100,
      }),
      12.5
    )
    // Default share is 40% of vault-attributable only.
    assert.equal(
      providerRewardFromMargin({
        marginUsdc: 100,
        usedUsdc: 25,
        totalUsedUsdc: 100,
      }),
      10
    )
  })

  it('maps legacy position fields into buckets', () => {
    const b = bucketsFromPosition({
      suppliedUsdc: 90,
      withdrawableNowUsd: 40,
      offeredUsdc: 10,
      usedUsdc: 40,
      redemptionRequestedUsdc: 5,
    })
    assert.equal(b.idleUsdc, 40)
    assert.equal(b.offeredUsdc, 10)
    assert.equal(b.usedUsdc, 40)
    assert.equal(b.redemptionRequestedUsdc, 5)
  })
})
