import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

function isDocsHost(host: string): boolean {
  const h = host.split(':')[0].toLowerCase()
  return h === 'docs.mozpaga.xyz' || h === 'docs.localhost'
}

/**
 * - Quarantine /profile → home
 * - docs.mozpaga.xyz serves the developer docs at the host root
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const host = request.headers.get('host') || ''

  if (isDocsHost(host)) {
    if (
      pathname.startsWith('/_next') ||
      pathname.startsWith('/api') ||
      pathname.startsWith('/assets') ||
      pathname === '/favicon.ico' ||
      pathname.startsWith('/docs')
    ) {
      return NextResponse.next()
    }
    const url = request.nextUrl.clone()
    url.pathname = pathname === '/' ? '/docs' : `/docs${pathname}`
    return NextResponse.rewrite(url)
  }

  if (pathname !== '/profile' && !pathname.startsWith('/profile/')) {
    return NextResponse.next()
  }

  const url = request.nextUrl.clone()
  url.pathname = '/'
  if (url.searchParams.get('activity') === '1') {
    url.searchParams.delete('activity')
    url.searchParams.set('desk', '1')
  }
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)'],
}
