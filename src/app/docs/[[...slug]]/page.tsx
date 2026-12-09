import { notFound } from 'next/navigation'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  loadDocsNav,
  readDocsMarkdown,
  resolveDocsPage,
  rewriteMarkdownLinks,
} from '@/lib/docs/gitbookNav'
import styles from '../docs.module.css'

type PageProps = {
  params: { slug?: string[] }
}

export function generateStaticParams() {
  return loadDocsNav().map((item) => ({
    slug: item.href ? item.href.split('/') : [],
  }))
}

export function generateMetadata({ params }: PageProps) {
  const page = resolveDocsPage(params.slug)
  if (!page) return { title: 'Not found' }
  return { title: page.title }
}

export default function DocsPage({ params }: PageProps) {
  const page = resolveDocsPage(params.slug)
  if (!page) notFound()

  const raw = readDocsMarkdown(page.filePath)
  const markdown = rewriteMarkdownLinks(raw, page.href)

  return (
    <article className={styles.article}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
    </article>
  )
}
