import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const PUBLIC_ROUTES = ['/login', '/signup', '/auth/callback', '/reset-password', '/'];
const AUTHENTICATED_HOME = '/sistema';

const isPublicRoute = (pathname: string): boolean => {
  return PUBLIC_ROUTES.some((route) => {
    if (route === '/') return pathname === '/';
    return pathname === route || pathname.startsWith(`${route}/`);
  });
};

const isAssetOrApiRoute = (pathname: string): boolean => {
  if (pathname.startsWith('/_next')) return true;
  if (pathname.startsWith('/api')) return true;
  if (pathname.startsWith('/static')) return true;
  if (pathname.startsWith('/assets')) return true;
  if (pathname === '/favicon.ico') return true;
  if (/\.\w+$/.test(pathname)) return true;
  return false;
};

const hasSupabaseSession = (req: NextRequest): boolean => {
  try {
    const cookies = req.cookies.getAll();
    if (!cookies || cookies.length === 0) return false;
    return cookies.some((cookie) => {
      if (!cookie?.name || !cookie?.value) return false;
      const name = String(cookie.name);
      return name.startsWith('sb-') && name.endsWith('-auth-token') && !!cookie.value;
    });
  } catch {
    return false;
  }
};

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isAssetOrApiRoute(pathname)) {
    return NextResponse.next();
  }

  const isLoggedIn = hasSupabaseSession(req);

  if (isPublicRoute(pathname) && isLoggedIn) {
    if (pathname === AUTHENTICATED_HOME) return NextResponse.next();

    const url = req.nextUrl.clone();
    url.pathname = AUTHENTICATED_HOME;
    url.search = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
