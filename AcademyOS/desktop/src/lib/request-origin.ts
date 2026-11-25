import type { NextRequest } from 'next/server';

export function isSameOrigin(request: NextRequest) {
  // Next.js can normalize the loopback hostname in request.nextUrl.
  const host = request.headers.get('host') ?? request.nextUrl.host;
  return request.headers.get('origin') === request.nextUrl.protocol + '//' + host;
}
