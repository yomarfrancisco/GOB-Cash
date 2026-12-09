'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import styles from './docs.module.css'

export function DocsNav({
  items,
}: {
  items: { title: string; href: string }[]
}) {
  const pathname = usePathname() || '/docs'
  return (
    <ul className={styles.nav}>
      {items.map((item) => {
        const href = item.href ? `/docs/${item.href}` : '/docs'
        const active = pathname === href || pathname === `${href}/`
        return (
          <li key={href}>
            <Link href={href} className={active ? styles.navActive : undefined}>
              {item.title}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
