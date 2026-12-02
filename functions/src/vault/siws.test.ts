import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_SIWS_ORIGIN, siwsPartsFromOrigin } from './siws'

describe('siwsPartsFromOrigin', () => {
  it('defaults to www.mozpaga.xyz, not paga.cash or Cloud Functions', () => {
    const parts = siwsPartsFromOrigin(null)
    assert.equal(parts.domain, 'www.mozpaga.xyz')
    assert.equal(parts.uri, DEFAULT_SIWS_ORIGIN)
  })

  it('keeps www host when signing on www.mozpaga.xyz', () => {
    const parts = siwsPartsFromOrigin('https://www.mozpaga.xyz')
    assert.equal(parts.domain, 'www.mozpaga.xyz')
    assert.equal(parts.uri, 'https://www.mozpaga.xyz')
  })

  it('keeps apex host when signing on mozpaga.xyz', () => {
    const parts = siwsPartsFromOrigin('https://mozpaga.xyz')
    assert.equal(parts.domain, 'mozpaga.xyz')
    assert.equal(parts.uri, 'https://mozpaga.xyz')
  })

  it('rejects unrelated origins', () => {
    const parts = siwsPartsFromOrigin('https://evil.example')
    assert.equal(parts.domain, 'www.mozpaga.xyz')
    assert.equal(parts.uri, DEFAULT_SIWS_ORIGIN)
  })
})
