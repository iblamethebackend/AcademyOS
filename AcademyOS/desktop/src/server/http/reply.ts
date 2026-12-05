import 'server-only';
import { NextResponse } from 'next/server';

/** JSON reply for authenticated API routes: never cached by browsers or proxies. */
export const academicReply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
