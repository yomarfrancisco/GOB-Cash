import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  mapRestToTool,
  VAULT_AGENT_TOOLS,
  buildOpenApiDocument,
} from './vaultAgentTransport'

describe('vault agent transport parity map', () => {
  it('maps REST reads to the same tool names MCP exposes', () => {
    assert.deepEqual(mapRestToTool('GET', ['mandate']), {
      kind: 'tool',
      method: 'GET',
      tool: 'get_mandate',
    })
    assert.deepEqual(mapRestToTool('GET', ['capacity']), {
      kind: 'tool',
      method: 'GET',
      tool: 'get_capacity',
    })
    assert.deepEqual(mapRestToTool('GET', ['position']), {
      kind: 'tool',
      method: 'GET',
      tool: 'get_position',
    })
    assert.deepEqual(mapRestToTool('POST', ['deposit-instructions']), {
      kind: 'tool',
      method: 'POST',
      tool: 'deposit_instructions',
    })
    assert.deepEqual(mapRestToTool('POST', ['withdrawals']), {
      kind: 'tool',
      method: 'POST',
      tool: 'request_withdrawal',
    })
    assert.deepEqual(mapRestToTool('GET', ['withdrawals', 'abc123']), {
      kind: 'withdrawal_by_id',
      method: 'GET',
    })
    assert.equal(mapRestToTool('POST', ['pair']).kind, 'pair')
    assert.equal(mapRestToTool('GET', ['openapi.json']).kind, 'openapi')
  })

  it('MCP tool catalog includes pair, deposit, withdraw, get_withdrawal', () => {
    const names = new Set(VAULT_AGENT_TOOLS.map((t) => t.name))
    for (const n of [
      'pair',
      'get_mandate',
      'get_capacity',
      'get_position',
      'deposit_instructions',
      'request_withdrawal',
      'get_withdrawal',
      'get_withdrawal_status',
    ]) {
      assert.ok(names.has(n), `missing tool ${n}`)
    }
  })

  it('OpenAPI documents twin of MCP surface', () => {
    const doc = buildOpenApiDocument()
    assert.equal(doc.openapi, '3.0.3')
    assert.ok(doc.paths['/pair'])
    assert.ok(doc.paths['/withdrawals'])
    assert.ok(doc.paths['/withdrawals/{id}'])
    assert.ok(doc.info.description.includes('MCP'))
  })
})
