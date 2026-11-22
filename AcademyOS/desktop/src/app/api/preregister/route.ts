import type { NextRequest } from 'next/server';
import { submitSchoolInquiry } from '@/lib/school-inquiry';
import { signupsPaused } from '@/lib/signup-availability';

export function POST(request: NextRequest) {
  return submitSchoolInquiry(request, 'preregistration', signupsPaused);
}
