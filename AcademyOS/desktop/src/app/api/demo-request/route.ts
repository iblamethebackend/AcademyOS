import type { NextRequest } from 'next/server';
import { submitSchoolInquiry } from '@/lib/school-inquiry';

export function POST(request: NextRequest) {
  return submitSchoolInquiry(request, 'demo');
}
