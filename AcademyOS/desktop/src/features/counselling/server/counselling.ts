import 'server-only';

import {academicReply} from '@/server/tenancy/academic-scope';

export function counsellingError(error: unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code === '42501') return academicReply({error:'This record is outside your assigned access.'},403);
  if (code === '40001' && message) return academicReply({error:message},409);
  if (code === '22023' && message) return academicReply({error:message},400);
  if (code?.startsWith('22') || code === '23514') return academicReply({error:'Check the form and try again.'},400);
  return academicReply({error:'Counselling records are temporarily unavailable. Try again shortly.'},503);
}

export async function counsellingBody(request: Request): Promise<Record<string,unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return {};
  const data: unknown = await request.json().catch(() => null);
  return data !== null && typeof data === 'object' && !Array.isArray(data) ? data as Record<string,unknown> : {};
}

export function counsellingTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function counsellingDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value;
}
