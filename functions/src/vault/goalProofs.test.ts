import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  aiInstructedPayoutSharePct,
  buildGoalProofPayload,
  externalCapitalMultiple,
  gapUsdc,
  liabilitiesUsdc,
  ownFloatUsdc,
  providerReturnPct,
} from './goalProofs'

describe('goalProofs', () => {
  it('sums liabilities and gap', () => {
    assert.equal(liabilitiesUsdc({ idleUsdc: 10, offeredUsdc: 5, usedUsdc: 20 }), 35)
    assert.equal(gapUsdc(36, 35), 1)
  })

  it('computes own float and external multiple', () => {
    assert.equal(ownFloatUsdc(1810, 18.1), 100)
    assert.equal(externalCapitalMultiple(250, 100), 2.5)
    assert.equal(externalCapitalMultiple(10, 0), null)
  })

  it('provider return and AI share', () => {
    assert.equal(
      providerReturnPct({ filledUsdc: 100, providerShareUsdc: 6 }),
      6
    )
    assert.equal(aiInstructedPayoutSharePct(10, 4), 40)
    assert.equal(aiInstructedPayoutSharePct(0, 0), null)
  })

  it('builds public payload with reconcile flag', () => {
    const p = buildGoalProofPayload({
      atMs: 1,
      usdcOnChain: 100,
      book: { idleUsdc: 40, offeredUsdc: 10, usedUsdc: 50 },
      zarReserve: 1810,
      mznReserve: 0,
      usdZar: 18.1,
      utilizationPct: 80,
      lockHours: 18,
      providerReturnPct: 6,
      connectedProviderAgents: 2,
      withdrawalsTotal: 5,
      withdrawalsAiInstructed: 1,
      lastCycle: {
        cycleDay: '2026-12-01',
        filledUsdc: 50,
        marginUsdc: 3,
        status: 'settled',
        providerShareUsdc: 1.5,
      },
      treasuryAddress: '2pVRNVuUekuTgpY7nCj7aUD1mZ7LApBNspxVCiuTYHyh',
      usdcMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    })
    assert.equal(p.reconciled, true)
    assert.equal(p.vaultBook.liabilitiesUsdc, 100)
    assert.equal(p.goal.externalCapitalMultiple, 0.5)
    assert.equal(p.goal.aiInstructedPayoutSharePct, 20)
    assert.ok(p.treasury.solscanAccountUrl.includes('solscan.io'))
  })
})
