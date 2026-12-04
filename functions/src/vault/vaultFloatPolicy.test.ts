import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  VAULT_PROVIDER_SHARE_PCT,
  isBeforeVaultSameDayCutoff,
  providerPoolFromVaultMargin,
  vaultAttributableMarginUsdc,
} from './vaultFloatPolicy'

describe('vaultFloatPolicy', () => {
  it('defaults provider share to 40%', () => {
    assert.equal(VAULT_PROVIDER_SHARE_PCT, 0.4)
    assert.equal(providerPoolFromVaultMargin({ marginVaultUsdc: 100 }), 40)
  })

  it('caps vault-attributable margin at used × return%', () => {
    // Desk margin 1318.85, vault used 0.01 at 1% → vault slice ≈ 0.0001
    assert.equal(
      vaultAttributableMarginUsdc({
        marginTotalUsdc: 1318.85,
        totalVaultUsedUsdc: 0.01,
        cycleReturnPct: 1,
      }),
      0.0001
    )
  })

  it('pays zero when vault used is zero', () => {
    assert.equal(
      vaultAttributableMarginUsdc({
        marginTotalUsdc: 1318.85,
        totalVaultUsedUsdc: 0,
        cycleReturnPct: 6,
      }),
      0
    )
    assert.equal(providerPoolFromVaultMargin({ marginVaultUsdc: 0 }), 0)
  })

  it('dust sole provider cannot inherit desk margin', () => {
    const marginVault = vaultAttributableMarginUsdc({
      marginTotalUsdc: 1318.85,
      totalVaultUsedUsdc: 0.01,
      cycleReturnPct: 1.04,
    })
    const pool = providerPoolFromVaultMargin({ marginVaultUsdc: marginVault })
    // 0.01 × 1.04% × 40% ≪ 659
    assert.ok(pool < 0.01)
  })

  it('same-day cutoff is before 15:00 SAST', () => {
    // 14:59 SAST = 12:59 UTC
    const before = Date.UTC(2026, 11, 4, 12, 59, 0)
    // 15:00 SAST = 13:00 UTC
    const atCutoff = Date.UTC(2026, 11, 4, 13, 0, 0)
    assert.equal(isBeforeVaultSameDayCutoff(before), true)
    assert.equal(isBeforeVaultSameDayCutoff(atCutoff), false)
  })
})
