/**
 * Best-effort Phantom presence check.
 * Desktop extension / in-app browser: reliable via injected provider.
 * Mobile Safari/Chrome: usually false until opened inside Phantom.
 */

export type PhantomDetectResult = {
  installed: boolean
  provider: 'phantom' | 'solana' | null
}

export function detectPhantomInstalled(): PhantomDetectResult {
  if (typeof window === 'undefined') {
    return { installed: false, provider: null }
  }
  const w = window as Window & {
    phantom?: { solana?: { isPhantom?: boolean } }
    solana?: { isPhantom?: boolean }
  }
  if (w.phantom?.solana?.isPhantom) {
    return { installed: true, provider: 'phantom' }
  }
  if (w.solana?.isPhantom) {
    return { installed: true, provider: 'solana' }
  }
  return { installed: false, provider: null }
}
