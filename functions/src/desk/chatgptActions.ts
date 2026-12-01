/**
 * ChatGPT Actions (OpenAPI) + Streamable HTTP MCP for desk routing AI.
 * Auth: None at the GPT/plugin layer. After pair, pass api_key in tool args
 * (ChatGPT cannot set a dynamic Bearer from the pair response).
 */
import * as functions from 'firebase-functions'
import {
  CHATGPT_ACTIONS_URL,
  CHATGPT_PUBLIC_MCP_URL,
  CHATGPT_PUBLIC_OPENAPI_URL,
  executeDeskRoutingTool,
} from './routingAgent'
import { deskRoutingAiEnabled } from './routingAgentFlags'

const PROTOCOL_VERSION = '2025-03-26'

function cors(res: functions.Response) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, Mcp-Session-Id')
}

function routePath(req: functions.https.Request): string {
  const raw = String(req.path || req.url || '/')
  const noQ = raw.split('?')[0] || '/'
  const stripped = noQ.replace(/^\/desk_chatgptActions/, '') || '/'
  return stripped.startsWith('/') ? stripped : `/${stripped}`
}

function apiKeyProp() {
  return {
    type: 'string' as const,
    description:
      'api_key returned by pair. Required on every tool except pair. ChatGPT: keep it in conversation memory and pass it each call.',
  }
}

export function buildDeskChatgptOpenApi() {
  const apiKey = apiKeyProp()
  return {
    openapi: '3.1.0',
    info: {
      title: 'PAGA Desk Routing AI',
      description:
        'Pair with a PAGA desk pairing code, then read live rates, pay-in/payout status, and linked banks. Operator desk is read-only by default (no payouts). Never pay in. After pair, pass api_key on every later call.',
      version: '1.0.0',
    },
    servers: [
      { url: 'https://www.mozpaga.xyz/api/desk', description: 'Public mozpaga mirror' },
      { url: CHATGPT_ACTIONS_URL, description: 'Firebase Actions host' },
    ],
    paths: {
      '/pair': {
        post: {
          operationId: 'pair',
          summary: 'Pair with a desk pairing code and receive an api_key',
          description:
            'Exchange the 15-minute pairing code from the PAGA desk Copy prompt. Use name ChatGPT. Save api_key for later tools.',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['code', 'name'],
                  properties: {
                    code: {
                      type: 'string',
                      description: 'Pairing code from PAGA (e.g. ABCD-EFGH)',
                    },
                    name: {
                      type: 'string',
                      description: 'Must be ChatGPT, Claude, or Cursor for the desk icon',
                      enum: ['ChatGPT', 'Claude', 'Cursor'],
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Paired',
              content: {
                'application/json': {
                  schema: { type: 'object', additionalProperties: true },
                },
              },
            },
          },
        },
      },
      '/get_rates': {
        post: {
          operationId: 'get_rates',
          summary: 'Live sell rate, cut-off, delivery, pay-in accounts, conversion helpers',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['api_key'],
                  properties: { api_key: apiKey },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Rates',
              content: {
                'application/json': {
                  schema: { type: 'object', additionalProperties: true },
                },
              },
            },
          },
        },
      },
      '/get_payments': {
        post: {
          operationId: 'get_payments',
          summary: 'Operator ref, balances, liquidity left, last pay-in/payout, recent activity',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['api_key'],
                  properties: { api_key: apiKey },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Payments',
              content: {
                'application/json': {
                  schema: { type: 'object', additionalProperties: true },
                },
              },
            },
          },
        },
      },
      '/get_linked_banks': {
        post: {
          operationId: 'get_linked_banks',
          summary: 'List verified payout bank accounts',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['api_key'],
                  properties: { api_key: apiKey },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Banks',
              content: {
                'application/json': {
                  schema: { type: 'object', additionalProperties: true },
                },
              },
            },
          },
        },
      },
      '/get_mandate': {
        post: {
          operationId: 'get_mandate',
          summary: 'Read what this desk AI is allowed to do',
          'x-openai-isConsequential': false,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['api_key'],
                  properties: { api_key: apiKey },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Mandate',
              content: {
                'application/json': {
                  schema: { type: 'object', additionalProperties: true },
                },
              },
            },
          },
        },
      },
      '/split_payout': {
        post: {
          operationId: 'split_payout',
          summary: 'Split a ZAR payout across verified linked banks',
          description: 'Consequential. Only verified linkedBankId values from get_linked_banks.',
          'x-openai-isConsequential': true,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['api_key', 'legs'],
                  properties: {
                    api_key: apiKey,
                    legs: {
                      type: 'array',
                      description: 'Payout legs',
                      items: {
                        type: 'object',
                        required: ['amountZar', 'linkedBankId'],
                        properties: {
                          amountZar: { type: 'number' },
                          linkedBankId: { type: 'string' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Split queued',
              content: {
                'application/json': {
                  schema: { type: 'object', additionalProperties: true },
                },
              },
            },
          },
        },
      },
    },
  }
}

const MCP_TOOLS = [
  {
    name: 'pair',
    description:
      'Pair with a PAGA desk pairing code. Use name ChatGPT. Returns api_key — pass it on every later tool.',
    inputSchema: {
      type: 'object',
      required: ['code', 'name'],
      properties: {
        code: { type: 'string', description: 'Pairing code from PAGA Copy prompt' },
        name: {
          type: 'string',
          description: 'ChatGPT, Claude, or Cursor',
          enum: ['ChatGPT', 'Claude', 'Cursor'],
        },
      },
    },
  },
  {
    name: 'get_rates',
    description:
      'Live sell rate (2dp), next pay cut-off 15:00 SAST, delivery 09:00, shared pay-in accounts, ZAR↔MZN conversion helpers. Re-call for every price question.',
    inputSchema: {
      type: 'object',
      required: ['api_key'],
      properties: { api_key: apiKeyProp() },
    },
  },
  {
    name: 'get_payments',
    description:
      'Operator ref, yourWallet vs instantLiquidity (Tem ZAR? = yourInstantHeadroomZar), residual queue, pay-in schedule, activity. Wallet R0 ≠ no desk liquidity.',
    inputSchema: {
      type: 'object',
      required: ['api_key'],
      properties: { api_key: apiKeyProp() },
    },
  },
  {
    name: 'get_linked_banks',
    description: 'Verified payout bank accounts on file (read-only)',
    inputSchema: {
      type: 'object',
      required: ['api_key'],
      properties: { api_key: apiKeyProp() },
    },
  },
  {
    name: 'get_mandate',
    description: 'What this desk AI mandate allows (operator default is read-only)',
    inputSchema: {
      type: 'object',
      required: ['api_key'],
      properties: { api_key: apiKeyProp() },
    },
  },
  {
    name: 'split_payout',
    description: 'Split ZAR payout to verified linked banks (disabled unless mandate.canSplitPayouts)',
    inputSchema: {
      type: 'object',
      required: ['api_key', 'legs'],
      properties: {
        api_key: apiKeyProp(),
        legs: {
          type: 'array',
          items: {
            type: 'object',
            required: ['amountZar', 'linkedBankId'],
            properties: {
              amountZar: { type: 'number' },
              linkedBankId: { type: 'string' },
            },
          },
        },
      },
    },
  },
] as const

async function handleMcpJsonRpc(msg: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const method = String(msg.method || '')
  const id = msg.id
  const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<
    string,
    unknown
  >

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    return null
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'paga-desk-routing-ai', version: '1.0.0' },
        instructions:
          'PAGA operator desk agent. Pair with the user code, then use get_rates and get_payments for live answers. English by default; Portuguese only if the operator writes Portuguese. Read-only — never pay in or execute payouts. Re-fetch tools every question.',
      },
    }
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} }
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS },
    }
  }

  if (method === 'tools/call') {
    const name = String(params.name || '')
    const args =
      params.arguments && typeof params.arguments === 'object'
        ? (params.arguments as Record<string, unknown>)
        : {}
    const out = await executeDeskRoutingTool({ tool: name, body: args })
    const text = JSON.stringify(out.json)
    if (out.status >= 400) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
          isError: true,
        },
      }
    }
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text }],
        structuredContent: out.json,
      },
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  }
}

const REST_TOOLS = new Set([
  'pair',
  'get_rates',
  'get_payments',
  'get_linked_banks',
  'get_mandate',
  'split_payout',
])

export const desk_chatgptActions = functions
  .region('us-central1')
  .https.onRequest(async (req, res) => {
    cors(res)
    if (req.method === 'OPTIONS') {
      res.status(204).send('')
      return
    }

    const path = routePath(req)

    if (req.method === 'GET' && (path === '/openapi.json' || path === '/openapi')) {
      res.status(200).json(buildDeskChatgptOpenApi())
      return
    }

    if (req.method === 'GET' && (path === '/' || path === '')) {
      res.status(200).json({
        ok: true,
        service: 'paga-desk-chatgpt-actions',
        enabled: deskRoutingAiEnabled(),
        openapi: CHATGPT_PUBLIC_OPENAPI_URL,
        mcp: CHATGPT_PUBLIC_MCP_URL,
        firebase_openapi: `${CHATGPT_ACTIONS_URL}/openapi.json`,
        firebase_mcp: `${CHATGPT_ACTIONS_URL}/mcp`,
      })
      return
    }

    // Streamable HTTP MCP (stateless JSON)
    if (path === '/mcp') {
      if (req.method === 'GET' || req.method === 'DELETE') {
        res.status(405).set('Allow', 'POST').json({ error: 'Use POST for MCP JSON-RPC' })
        return
      }
      if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' })
        return
      }
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      if (Array.isArray(body)) {
        const results: unknown[] = []
        for (const item of body) {
          const r = await handleMcpJsonRpc(item as Record<string, unknown>)
          if (r) results.push(r)
        }
        res.status(200).json(results)
        return
      }
      const result = await handleMcpJsonRpc(body as Record<string, unknown>)
      if (!result) {
        res.status(202).send('')
        return
      }
      res.status(200).json(result)
      return
    }

    // REST Actions: /pair, /get_rates, ...
    const tool = path.replace(/^\//, '').split('/')[0] || ''
    if (req.method === 'POST' && REST_TOOLS.has(tool)) {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      const header = String(req.get('authorization') || '')
      const match = header.match(/^Bearer\s+(.+)$/i)
      const out = await executeDeskRoutingTool({
        tool,
        body,
        bearerToken: match?.[1]?.trim() || null,
      })
      res.status(out.status).json(out.json)
      return
    }

    res.status(404).json({
      error: 'Not found',
      paths: ['/openapi.json', '/mcp', '/pair', '/get_rates', '/get_payments', '/get_linked_banks', '/get_mandate', '/split_payout'],
    })
  })
