import Link from 'next/link'
import { loadDocsNav } from '@/lib/docs/gitbookNav'
import { DocsNav } from './DocsNav'
import styles from './docs.module.css'

export const metadata = {
  title: {
    default: 'PAGA developer docs',
    template: '%s · PAGA docs',
  },
  description: 'Connect agents and APIs to the PAGA Mozambique → South Africa corridor.',
}

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  const nav = loadDocsNav().map(({ title, href }) => ({ title, href }))

  return (
    <div className={styles.shell}>
      <div className={styles.frame}>
        <aside className={styles.sidebar}>
          <Link href="/docs" className={styles.brand}>
            PAGA docs
          </Link>
          <p className={styles.brandSub}>Developer reference</p>
          <DocsNav items={nav} />
        </aside>
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  )
}
