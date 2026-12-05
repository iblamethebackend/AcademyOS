import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {readClassCertificates,reviewClassCertificate} from '@/features/front-office/server/certificates';

export const GET = readClassCertificates;

export function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  return reviewClassCertificate(request);
}
