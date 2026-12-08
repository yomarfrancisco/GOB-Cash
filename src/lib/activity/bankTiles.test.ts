import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bankTileForTitle } from './bankTiles'

describe('bankTileForTitle', () => {
  it('maps Bank · titles to Part 49.2 brand tiles', () => {
    assert.equal(bankTileForTitle('Bank · FNB approved')?.id, 'FNB')
    assert.equal(bankTileForTitle('Bank · FNB MZ transfer')?.label, 'FNB MZ')
    assert.equal(bankTileForTitle('Bank · Capitec paid out')?.acronym, 'CAP')
    assert.equal(bankTileForTitle('Bank · Moza VISA purchase')?.acronym, 'MOZA')
    assert.equal(bankTileForTitle('Bank · POS declined')?.id, 'POS')
    assert.equal(bankTileForTitle('Bank · BIM reply')?.acronym, 'BIM')
    assert.equal(bankTileForTitle('Bank · SBM reply')?.acronym, 'SBM')
    assert.equal(bankTileForTitle('Bank · Standard Bank reply')?.acronym, 'SBM')
    assert.equal(bankTileForTitle('Bank · Nedbank reply')?.id, 'NEDBANK')
    assert.equal(bankTileForTitle('Bank · BCI reply')?.acronym, 'BCI')
    assert.equal(bankTileForTitle('Bank · ABSA reply')?.acronym, 'ABSA')
    assert.equal(bankTileForTitle('Bank · Vista Bank reply')?.acronym, 'VISTA')
    assert.equal(bankTileForTitle('Bank · FNB approved')?.src, '/assets/banks/bank-fnb.png')
    assert.equal(bankTileForTitle('Bank · ABSA reply')?.src, '/assets/banks/bank-absa.png')
    assert.equal(bankTileForTitle('Bank · Standard Bank reply')?.src, '/assets/banks/bank-standard.png')
    assert.equal(bankTileForTitle('Bank · Capitec paid out')?.src, '/assets/banks/bank-generic.png')
    assert.equal(bankTileForTitle('Bank · Vista Bank reply')?.src, '/assets/banks/bank-vista.png')
    assert.equal(bankTileForTitle('Bank · Discovery Bank reply')?.src, '/assets/banks/bank-discovery.png')
    assert.equal(bankTileForTitle('Bank · Investec reply')?.src, '/assets/banks/bank-investec.png')
    assert.equal(bankTileForTitle('Bank · TymeBank reply')?.src, '/assets/banks/bank-tyme.png')
  })

  it('ignores desk step titles and liaison cards', () => {
    assert.equal(bankTileForTitle('Step 3 · MZN'), null)
    assert.equal(bankTileForTitle('Step 1 · Order'), null)
    assert.equal(bankTileForTitle('ZAR booked'), null)
  })
})
