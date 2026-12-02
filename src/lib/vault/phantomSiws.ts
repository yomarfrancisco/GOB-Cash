'use client'

import { detectPhantomInstalled } from '@/lib/vault/phantomDetect'

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

function encodeBs58(bytes: Uint8Array): string {
  if (!bytes.length) return ''
  const digits = [0]
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i]!
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8
      digits[j] = carry % 58
      carry = (carry / 58) | 0
    }
    while (carry > 0) {
      digits.push(carry % 58)
      carry = (carry / 58) | 0
    }
  }
  let str = ''
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) str += '1'
  for (let i = digits.length - 1; i >= 0; i--) str += BASE58[digits[i]!]!
  return str
}

type PhantomProvider = {
  isPhantom?: boolean
  publicKey?: { toString(): string } | null
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString(): string } }>
  signMessage: (
    message: Uint8Array,
    display?: 'utf8' | 'hex'
  ) => Promise<{ signature: Uint8Array; publicKey?: { toString(): string } }>
}

function getPhantomProvider(): PhantomProvider | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & {
    phantom?: { solana?: PhantomProvider }
    solana?: PhantomProvider
  }
  if (w.phantom?.solana?.isPhantom) return w.phantom.solana
  if (w.solana?.isPhantom) return w.solana
  return null
}

export function phantomProviderAvailable(): boolean {
  return detectPhantomInstalled().installed && Boolean(getPhantomProvider())
}

/**
 * Connect Phantom (if needed) and sign a UTF-8 SIWS challenge message.
 * Returns base58 signature + connected address.
 */
export async function phantomSignSiwsMessage(message: string): Promise<{
  address: string
  signature: string
}> {
  const provider = getPhantomProvider()
  if (!provider) {
    throw new Error(
      'Phantom not found. Open https://www.mozpaga.xyz in Chrome/Brave with the Phantom extension, or in Phantom’s in-app browser.'
    )
  }
  const connected = await provider.connect()
  const address = String(
    connected.publicKey?.toString() || provider.publicKey?.toString() || ''
  ).trim()
  if (!address) {
    throw new Error('Phantom connected but no address returned')
  }
  const encoded = new TextEncoder().encode(message)
  const signed = await provider.signMessage(encoded, 'utf8')
  const signature = encodeBs58(signed.signature)
  if (!signature) {
    throw new Error('Phantom returned an empty signature')
  }
  return { address, signature }
}
