/** Which MCP/client AI paired to the desk. */

export type AiClientKind = 'claude' | 'cursor' | 'chatgpt' | 'unknown'

export function inferAiClientKind(name: string | null | undefined): AiClientKind {
  const n = String(name || '')
    .trim()
    .toLowerCase()
  if (!n) return 'unknown'
  if (n.includes('claude') || n.includes('anthropic')) return 'claude'
  if (n.includes('cursor')) return 'cursor'
  if (n.includes('chatgpt') || n.includes('openai') || /\bgpt\b/.test(n)) return 'chatgpt'
  return 'unknown'
}

export function displayAiClientName(kind: AiClientKind, fallbackName?: string | null): string {
  if (kind === 'claude') return 'Claude'
  if (kind === 'cursor') return 'Cursor'
  if (kind === 'chatgpt') return 'ChatGPT'
  const raw = String(fallbackName || '').trim()
  return raw || 'your AI'
}
