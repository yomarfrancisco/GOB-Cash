import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  formatFundIntroInstantCap,
  fundIntroLine,
  fundIntroTitle,
} from './fundIntroCopy'
import { sellMznPerZar, MZN_PER_ZAR } from '@/lib/mznZar'
import { formatDeskRateMtPerZar } from '@/lib/desk/deskMoneyFormat'

describe('fund intro board 51.1 copy', () => {
  it('titles with the inbound bank full name', () => {
    assert.equal(
      fundIntroTitle('en', { routingAction: 'fund_intro' } as never, {
        bankFull: 'Moza Banco',
      }),
      'Send MZN to Moza Banco.'
    )
  })

  it('formats instant cap with non-breaking spaces', () => {
    assert.equal(formatFundIntroInstantCap(100_000), 'R100\u00a0000')
  })

  it('uses the same sell rate source as the received card pill', () => {
    const mid = 3.66
    const live = sellMznPerZar(mid)
    const line = fundIntroLine('en', { routingAction: 'fund_intro' } as never, {
      sellMznPerZar: mid,
      claimFastest: true,
      instantCapZar: 100_000,
    })
    assert.match(line, new RegExp(formatDeskRateMtPerZar(live).replace('.', '\\.')))
    assert.match(line, /^Fastest way in today, at /)
    assert.match(
      line,
      /R100\u00a0000 is instant; the rest in parts that all land within 24\u00a0h\.$/
    )
  })

  it('drops the fastest claim when only one inbound path', () => {
    const line = fundIntroLine('en', { routingAction: 'fund_intro' } as never, {
      sellMznPerZar: MZN_PER_ZAR,
      claimFastest: false,
      instantCapZar: 100_000,
    })
    assert.match(line, /^Today's rate /)
    assert.doesNotMatch(line, /Fastest way/)
  })
})
