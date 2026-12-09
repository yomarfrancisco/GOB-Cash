import fs from 'fs'
import path from 'path'

export type DocsNavItem = {
  title: string
  /** URL path under /docs, e.g. "" | "faq" | "quickstart/cursor" */
  href: string
  /** Absolute file path to the markdown source */
  filePath: string
}

const ROOT = path.join(process.cwd(), 'docs', 'gitbook')

function mdPathToHref(mdPath: string): string {
  const cleaned = mdPath.replace(/^\.\//, '').replace(/\\/g, '/')
  if (cleaned === 'README.md' || cleaned === 'readme.md') return ''
  return cleaned.replace(/\.md$/i, '')
}

/** Parse SUMMARY.md into a flat nav list (skip HOSTING.md). */
export function loadDocsNav(): DocsNavItem[] {
  const summaryPath = path.join(ROOT, 'SUMMARY.md')
  if (!fs.existsSync(summaryPath)) return []
  const text = fs.readFileSync(summaryPath, 'utf8')
  const items: DocsNavItem[] = []
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*\*\s+\[([^\]]+)\]\(([^)]+)\)\s*$/)
    if (!m) continue
    const title = m[1].trim()
    const rel = m[2].trim().replace(/^\.\//, '')
    if (!rel.toLowerCase().endsWith('.md')) continue
    if (/^hosting\.md$/i.test(rel)) continue
    const filePath = path.join(ROOT, rel)
    if (!fs.existsSync(filePath)) continue
    items.push({ title, href: mdPathToHref(rel), filePath })
  }
  return items
}

export function resolveDocsPage(slug: string[] | undefined): DocsNavItem | null {
  const nav = loadDocsNav()
  const key = (slug || []).join('/')
  const hit = nav.find((item) => item.href === key)
  if (hit) return hit
  if (!key) {
    const readme = path.join(ROOT, 'README.md')
    if (fs.existsSync(readme)) {
      return { title: 'Overview', href: '', filePath: readme }
    }
  }
  return null
}

export function readDocsMarkdown(filePath: string): string {
  return fs.readFileSync(filePath, 'utf8')
}

/** Rewrite relative .md links inside content for the web docs router. */
export function rewriteMarkdownLinks(markdown: string, currentHref: string): string {
  const baseDir = currentHref.includes('/') ? currentHref.replace(/\/[^/]+$/, '') : ''
  return markdown.replace(/\]\(([^)]+)\)/g, (full, raw: string) => {
    const target = String(raw).trim()
    if (
      !target ||
      target.startsWith('http://') ||
      target.startsWith('https://') ||
      target.startsWith('mailto:') ||
      target.startsWith('#') ||
      target.startsWith('/')
    ) {
      return full
    }
    if (!/\.md($|#)/i.test(target)) return full
    const [filePart, hash = ''] = target.split('#')
    let joined = filePart.replace(/^\.\//, '')
    if (joined.startsWith('../')) {
      const up = joined.match(/^(\.\.\/)+/)?.[0] || ''
      const rest = joined.slice(up.length)
      const levels = up.length / 3
      const parts = baseDir ? baseDir.split('/') : []
      const trimmed = parts.slice(0, Math.max(0, parts.length - levels))
      joined = [...trimmed, rest].filter(Boolean).join('/')
    } else if (baseDir) {
      joined = `${baseDir}/${joined}`
    }
    const href = mdPathToHref(joined)
    const web = href ? `/docs/${href}` : '/docs'
    return `](${web}${hash ? `#${hash}` : ''})`
  })
}
