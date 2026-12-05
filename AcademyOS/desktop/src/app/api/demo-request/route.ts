import type { NextRequest } from 'next/server';
import { submitSchoolInquiry } from '@/features/site/lib/school-inquiry';

export function POST(request: NextRequest) {
  return submitSchoolInquiry(request, 'demo');
}
