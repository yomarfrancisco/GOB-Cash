import crypto from 'crypto'
import { getDb } from '@/lib/firebase-admin'
import {
  ACCESS_TOKEN_TTL_MS,
  AUTH_CODE_TTL_MS,
  DESK_OAUTH_SCOPES,
  DESK_PUBLIC_MCP_URL,
  isAllowedRedirectUri,
  REFRESH_TOKEN_TTL_MS,
} from '@/lib/desk/oauthConstants'

function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function randomToken(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(24).toString('base64url')}`
}

export type DeskOauthClient = {
  clientId: string
  clientName: string | null
  redirectUris: string[]
  tokenEndpointAuthMethod: string
  createdAtMs: number
}

export async function registerOauthClient(input: {
  clientName?: string
  redirectUris?: string[]
  tokenEndpointAuthMethod?: string
}): Promise<DeskOauthClient> {
  const redirectUris = (input.redirectUris || []).map(String).filter(Boolean)
  for (const uri of redirectUris) {
    if (!isAllowedRedirectUri(uri)) {
      throw Object.assign(new Error(`redirect_uri not allowed: ${uri}`), { status: 400 })
    }
  }
  if (!redirectUris.length) {
    throw Object.assign(new Error('redirect_uris required'), { status: 400 })
  }
  const clientId = `paga_oauth_${crypto.randomBytes(12).toString('hex')}`
  const now = Date.now()
  const client: DeskOauthClient = {
    clientId,
    clientName: input.clientName ? String(input.clientName).slice(0, 128) : null,
    redirectUris,
    tokenEndpointAuthMethod: String(input.tokenEndpointAuthMethod || 'none'),
    createdAtMs: now,
  }
  await getDb().collection('deskOauthClients').doc(clientId).set(client)
  return client
}

export async function getOauthClient(clientId: string): Promise<DeskOauthClient | null> {
  const snap = await getDb().collection('deskOauthClients').doc(String(clientId || '')).get()
  if (!snap.exists) return null
  return snap.data() as DeskOauthClient
}

export async function createAuthCode(input: {
  uid: string
  clientId: string
  redirectUri: string
  codeChallenge: string
  codeChallengeMethod: string
  scope: string
  resource: string
}): Promise<string> {
  const code = randomToken('paga_ac')
  const now = Date.now()
  await getDb()
    .collection('deskOauthCodes')
    .doc(hashSecret(code))
    .set({
      uid: input.uid,
      clientId: input.clientId,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      codeChallengeMethod: input.codeChallengeMethod || 'S256',
      scope: input.scope || DESK_OAUTH_SCOPES.join(' '),
      resource: input.resource || DESK_PUBLIC_MCP_URL,
      expiresAtMs: now + AUTH_CODE_TTL_MS,
      createdAtMs: now,
    })
  return code
}

function verifyPkce(verifier: string, challenge: string, method: string): boolean {
  if (method === 'plain') return verifier === challenge
  const digest = crypto.createHash('sha256').update(verifier).digest()
  const computed = digest
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return computed === challenge
}

export async function exchangeAuthCode(input: {
  code: string
  clientId: string
  redirectUri: string
  codeVerifier: string
  resource?: string
}): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; scope: string }> {
  const codeHash = hashSecret(input.code)
  const ref = getDb().collection('deskOauthCodes').doc(codeHash)
  const snap = await ref.get()
  if (!snap.exists) {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  const data = snap.data() || {}
  if (Number(data.expiresAtMs) < Date.now()) {
    await ref.delete().catch(() => undefined)
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  if (String(data.clientId) !== String(input.clientId)) {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  if (String(data.redirectUri) !== String(input.redirectUri)) {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  if (
    !verifyPkce(
      String(input.codeVerifier || ''),
      String(data.codeChallenge || ''),
      String(data.codeChallengeMethod || 'S256')
    )
  ) {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  const resource = String(input.resource || data.resource || DESK_PUBLIC_MCP_URL)
  if (resource !== DESK_PUBLIC_MCP_URL && resource !== String(data.resource)) {
    // Allow exact MCP resource only
    if (resource !== DESK_PUBLIC_MCP_URL) {
      throw Object.assign(new Error('invalid_target'), { status: 400 })
    }
  }
  await ref.delete().catch(() => undefined)
  return issueTokens({
    uid: String(data.uid),
    clientId: String(data.clientId),
    scope: String(data.scope || DESK_OAUTH_SCOPES.join(' ')),
    resource: DESK_PUBLIC_MCP_URL,
  })
}

async function issueTokens(input: {
  uid: string
  clientId: string
  scope: string
  resource: string
}): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; scope: string }> {
  const accessToken = randomToken('paga_oauth')
  const refreshToken = randomToken('paga_rt')
  const now = Date.now()
  const expiresIn = Math.floor(ACCESS_TOKEN_TTL_MS / 1000)
  const db = getDb()
  await db.collection('deskOauthTokens').doc(hashSecret(accessToken)).set({
    type: 'access',
    uid: input.uid,
    clientId: input.clientId,
    scope: input.scope,
    resource: input.resource,
    expiresAtMs: now + ACCESS_TOKEN_TTL_MS,
    createdAtMs: now,
  })
  await db.collection('deskOauthTokens').doc(hashSecret(refreshToken)).set({
    type: 'refresh',
    uid: input.uid,
    clientId: input.clientId,
    scope: input.scope,
    resource: input.resource,
    expiresAtMs: now + REFRESH_TOKEN_TTL_MS,
    createdAtMs: now,
  })
  return { accessToken, refreshToken, expiresIn, scope: input.scope }
}

export async function refreshAccessToken(input: {
  refreshToken: string
  clientId: string
  resource?: string
}): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; scope: string }> {
  const ref = getDb().collection('deskOauthTokens').doc(hashSecret(input.refreshToken))
  const snap = await ref.get()
  if (!snap.exists) {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  const data = snap.data() || {}
  if (String(data.type) !== 'refresh') {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  if (Number(data.expiresAtMs) < Date.now()) {
    await ref.delete().catch(() => undefined)
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  if (String(data.clientId) !== String(input.clientId)) {
    throw Object.assign(new Error('invalid_grant'), { status: 400 })
  }
  // Rotate refresh token
  await ref.delete().catch(() => undefined)
  return issueTokens({
    uid: String(data.uid),
    clientId: String(data.clientId),
    scope: String(data.scope || DESK_OAUTH_SCOPES.join(' ')),
    resource: DESK_PUBLIC_MCP_URL,
  })
}

export async function resolveOauthAccessToken(
  token: string
): Promise<{ uid: string; scope: string; resource: string } | null> {
  const key = String(token || '').trim()
  if (!key.startsWith('paga_oauth_')) return null
  const snap = await getDb().collection('deskOauthTokens').doc(hashSecret(key)).get()
  if (!snap.exists) return null
  const data = snap.data() || {}
  if (String(data.type) !== 'access') return null
  if (Number(data.expiresAtMs) < Date.now()) return null
  if (String(data.resource) !== DESK_PUBLIC_MCP_URL) return null
  const uid = String(data.uid || '')
  if (!uid) return null
  return {
    uid,
    scope: String(data.scope || ''),
    resource: String(data.resource || ''),
  }
}
