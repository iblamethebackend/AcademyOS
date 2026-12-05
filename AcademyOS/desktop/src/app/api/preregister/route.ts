import type { NextRequest } from 'next/server';
import { submitSchoolInquiry } from '@/features/site/lib/school-inquiry';
import { signupsPaused } from '@/features/account/lib/signup-availability';

export function POST(request: NextRequest) {
  return submitSchoolInquiry(request, 'preregistration', signupsPaused);
}
