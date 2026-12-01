import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/lib/request-origin';
import {academicReply} from '@/lib/supabase/academic-timetable';
import {readClassCertificates,reviewClassCertificate} from '@/lib/supabase/certificates';

export const GET = readClassCertificates;

export function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  return reviewClassCertificate(request);
}
