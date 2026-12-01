/** Public Claude-directory connector (read-only desk MCP + OAuth). */

export const DESK_PUBLIC_MCP_PATH = '/api/desk/public/mcp'
export const DESK_PUBLIC_MCP_URL = `https://www.mozpaga.xyz${DESK_PUBLIC_MCP_PATH}`
export const DESK_OAUTH_ISSUER = 'https://www.mozpaga.xyz'

export const DESK_OAUTH_SCOPES = ['desk.read'] as const

export const DESK_OAUTH_RESOURCE_METADATA_URL =
  'https://www.mozpaga.xyz/.well-known/oauth-protected-resource'

export const DESK_OAUTH_RESOURCE_METADATA_BY_PATH_URL =
  'https://www.mozpaga.xyz/.well-known/oauth-protected-resource/api/desk/public/mcp'

/** Claude web / Desktop / mobile callback. */
export const CLAUDE_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback'

export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const AUTH_CODE_TTL_MS = 10 * 60 * 1000

export function isAllowedRedirectUri(uri: string): boolean {
  const u = String(uri || '').trim()
  if (!u) return false
  if (u === CLAUDE_REDIRECT_URI) return true
  // Claude Code loopback (port-agnostic)
  try {
    const parsed = new URL(u)
    if (
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:')
    ) {
      return true
    }
  } catch {
    return false
  }
  return false
}
