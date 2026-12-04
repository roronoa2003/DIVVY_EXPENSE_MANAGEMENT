import { NextResponse } from 'next/server';

import { auth } from 'src/auth';

// ----------------------------------------------------------------------
// Next 16 "proxy" (formerly middleware): route protection with the Auth.js session.

const GUEST_ONLY = ['/sign-in', '/sign-up'];
const PUBLIC = ['/join'];

export const proxy = auth((req) => {
  const { pathname, search } = req.nextUrl;
  const signedIn = !!req.auth?.user;

  if (GUEST_ONLY.some((p) => pathname.startsWith(p))) {
    if (!signedIn) return NextResponse.next();
    const next = req.nextUrl.searchParams.get('next') ?? '/';
    return NextResponse.redirect(new URL(next.startsWith('/') && !next.startsWith('//') ? next : '/', req.nextUrl));
  }
  if (PUBLIC.some((p) => pathname.startsWith(p)) || signedIn) return NextResponse.next();

  const target = new URL('/sign-in', req.nextUrl);
  if (pathname !== '/') target.searchParams.set('next', pathname + search);
  return NextResponse.redirect(target);
});

export const config = {
  // everything except API routes, Next internals and static files
  matcher: ['/((?!api|_next/static|_next/image|assets|tesseract|favicon.ico|.*\\.(?:png|svg|jpg|jpeg|webp|ico|js|wasm|gz)$).*)'],
};
