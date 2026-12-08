import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { maskPhoneForDesk } from './maskPhoneForDesk'

describe('maskPhoneForDesk', () => {
  it('masks Moz numbers as +258 84 ••• 4417', () => {
    assert.equal(maskPhoneForDesk('+2588412344417'), '+258 84 \u2022\u2022\u2022 4417')
  })

  it('returns null for empty / invalid', () => {
    assert.equal(maskPhoneForDesk(null), null)
    assert.equal(maskPhoneForDesk(''), null)
    assert.equal(maskPhoneForDesk('123'), null)
  })
})
