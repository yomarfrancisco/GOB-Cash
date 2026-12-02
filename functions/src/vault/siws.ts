/**
 * Part 27 Stage 4 — Sign-In With Solana helpers for agent wallet auth.
 * Canonical message is SIWS-shaped; verify Ed25519 over UTF-8 bytes.
 */
import * as crypto from 'crypto'
import * as admin from 'firebase-admin'
import bs58 from 'bs58'

const DOMAIN = 'paga.cash'
const URI = 'https://us-central1-gobankless-dev.cloudfunctions.net/vault_mcpEarnAgent'
const NONCE_TTL_MS = 10 * 60 * 1000

function db() {
  return admin.firestore()
}

function noncesCol(uid: string) {
  return db().collection('users').doc(uid).collection('vaultSiwsNonces')
}

export type SiwsChallenge = {
  domain: string
  address: string
  statement: string
  uri: string
  version: string
  chainId: string
  nonce: string
  issuedAt: string
  expirationTime: string
  message: string
  expiresAtMs: number
}

export function isLikelySolanaAddress(addr: string): boolean {
  try {
    const bytes = bs58.decode(String(addr || '').trim())
    return bytes.length === 32
  } catch {
    return false
  }
}

export function buildSiwsMessage(parts: {
  domain: string
  address: string
  statement: string
  uri: string
  version: string
  chainId: string
  nonce: string
  issuedAt: string
  expirationTime: string
}): string {
  return [
    `${parts.domain} wants you to sign in with your Solana account:`,
    parts.address,
    '',
    parts.statement,
    '',
    `URI: ${parts.uri}`,
    `Version: ${parts.version}`,
    `Chain ID: ${parts.chainId}`,
    `Nonce: ${parts.nonce}`,
    `Issued At: ${parts.issuedAt}`,
    `Expiration Time: ${parts.expirationTime}`,
  ].join('\n')
}

/** Issue a single-use SIWS challenge bound to uid (+ optional action + address). */
export async function issueSiwsChallenge(params: {
  uid: string
  address: string
  statement: string
  action?: string
}): Promise<SiwsChallenge> {
  const address = String(params.address || '').trim()
  if (!isLikelySolanaAddress(address)) {
    throw Object.assign(new Error('Invalid Solana address'), { status: 400 })
  }
  const now = Date.now()
  const expiresAtMs = now + NONCE_TTL_MS
  const nonce = crypto.randomBytes(16).toString('hex')
  const issuedAt = new Date(now).toISOString()
  const expirationTime = new Date(expiresAtMs).toISOString()
  const challenge: SiwsChallenge = {
    domain: DOMAIN,
    address,
    statement: params.statement.slice(0, 280),
    uri: URI,
    version: '1',
    chainId: 'mainnet',
    nonce,
    issuedAt,
    expirationTime,
    message: '',
    expiresAtMs,
  }
  challenge.message = buildSiwsMessage(challenge)

  await noncesCol(params.uid).doc(nonce).set({
    nonce,
    address,
    action: params.action || null,
    message: challenge.message,
    createdAtMs: now,
    expiresAtMs,
    usedAtMs: null,
  })

  return challenge
}

export function verifyEd25519(
  address: string,
  message: string | Uint8Array,
  signatureBs58: string
): boolean {
  try {
    const publicKey = bs58.decode(address)
    if (publicKey.length !== 32) return false
    const signature = bs58.decode(String(signatureBs58 || '').trim())
    if (signature.length !== 64) return false
    const data = typeof message === 'string' ? Buffer.from(message, 'utf8') : Buffer.from(message)
    // Ed25519 SPKI DER prefix + 32-byte raw pubkey (avoids raw-format typing gaps).
    const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')
    const keyObject = crypto.createPublicKey({
      key: Buffer.concat([spkiPrefix, Buffer.from(publicKey)]),
      format: 'der',
      type: 'spki',
    })
    return crypto.verify(null, data, keyObject, Buffer.from(signature))
  } catch {
    return false
  }
}

/**
 * Verify SIWS payload: signature covers `message`, nonce exists unused,
 * address matches challenge, not expired. Consumes the nonce.
 */
export async function consumeSiwsProof(params: {
  uid: string
  address: string
  message: string
  signature: string
  expectedAction?: string
}): Promise<{ ok: true; nonce: string }> {
  const address = String(params.address || '').trim()
  const message = String(params.message || '')
  const signature = String(params.signature || '').trim()
  if (!isLikelySolanaAddress(address)) {
    throw Object.assign(new Error('Invalid Solana address'), { status: 400 })
  }
  if (!message || !signature) {
    throw Object.assign(new Error('SIWS message and signature required'), { status: 400 })
  }

  const nonceMatch = message.match(/\nNonce: ([a-f0-9]{16,})\n/i)
  const nonce = nonceMatch?.[1]
  if (!nonce) {
    throw Object.assign(new Error('SIWS message missing nonce'), { status: 400 })
  }

  const ref = noncesCol(params.uid).doc(nonce)
  const snap = await ref.get()
  if (!snap.exists) {
    throw Object.assign(new Error('Unknown or expired SIWS nonce'), { status: 401 })
  }
  const row = snap.data() || {}
  if (row.usedAtMs) {
    throw Object.assign(new Error('SIWS nonce already used'), { status: 401 })
  }
  const expiresAtMs = Number(row.expiresAtMs) || 0
  if (Date.now() > expiresAtMs) {
    await ref.delete().catch(() => undefined)
    throw Object.assign(new Error('SIWS nonce expired'), { status: 401 })
  }
  if (String(row.address) !== address) {
    throw Object.assign(new Error('SIWS address mismatch'), { status: 401 })
  }
  if (String(row.message) !== message) {
    throw Object.assign(new Error('SIWS message mismatch'), { status: 401 })
  }
  if (
    params.expectedAction &&
    row.action &&
    String(row.action) !== String(params.expectedAction)
  ) {
    throw Object.assign(new Error('SIWS action mismatch'), { status: 401 })
  }
  if (!verifyEd25519(address, message, signature)) {
    throw Object.assign(new Error('Invalid SIWS signature'), { status: 401 })
  }

  await ref.set({ usedAtMs: Date.now() }, { merge: true })
  return { ok: true, nonce }
}
