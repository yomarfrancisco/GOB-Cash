import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { findLinkedBank, resolveSplitLegs, type DeskLinkedBank } from './routingAgentMandate'

const banks: DeskLinkedBank[] = [
  {
    id: 'absa',
    country: 'South Africa',
    bankName: 'Absa',
    accountHolderName: 'Acme',
    accountNumber: '1234567890',
    swiftBic: 'ABSAZAJJ',
    isDefault: true,
  },
  {
    country: 'South Africa',
    bankName: 'FNB',
    accountHolderName: 'Acme Ops',
    accountNumber: '9988776655',
    swiftBic: 'FIRNZAJJ',
  },
]

describe('routingAgentMandate', () => {
  it('resolves legs only to verified linked banks', () => {
    const r = resolveSplitLegs(banks, [
      { amountZar: 600, linkedBankId: 'absa' },
      { amountZar: 400, accountNumber: '6655' },
    ])
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.legs.length, 2)
    assert.equal(r.legs[0]!.amountZar, 600)
    assert.equal(r.legs[1]!.bank.bankName, 'FNB')
  })

  it('rejects unknown destinations', () => {
    const r = resolveSplitLegs(banks, [{ amountZar: 100, accountNumber: '0000' }])
    assert.equal(r.ok, false)
  })

  it('rejects empty bank list', () => {
    const r = resolveSplitLegs([], [{ amountZar: 100, linkedBankId: 'absa' }])
    assert.equal(r.ok, false)
  })

  it('finds by last-4', () => {
    const hit = findLinkedBank(banks, { accountNumber: '7890' })
    assert.equal(hit?.bankName, 'Absa')
  })
})
