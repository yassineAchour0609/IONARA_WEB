import { NextResponse, type NextRequest } from 'next/server';

// Strict Content Security Policy with a fresh nonce for every page: only the scripts that Next.js and the
// layout emit with this nonce can run, plus what they load themselves ('strict-dynamic': Google sign-in and
// Cloudflare Turnstile). An injected <script> or inline event handler is refused. The pages are already
// rendered per request (the layout reads the language cookie), so the nonce costs nothing extra.
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== 'production';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''} https://accounts.google.com https://challenges.cloudflare.com`,
    "style-src 'self' 'unsafe-inline' https://accounts.google.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' https://accounts.google.com${dev ? ' ws: wss:' : ''}`,
    'frame-src https://accounts.google.com https://challenges.cloudflare.com',
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|assets|favicon.ico|icon.png|apple-icon.png).*)',
      missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }],
    },
  ],
};
