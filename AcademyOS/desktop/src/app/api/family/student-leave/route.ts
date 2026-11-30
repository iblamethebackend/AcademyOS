import type { NextRequest } from 'next/server';
import { readStudentLeave, submitStudentLeave } from '@/lib/supabase/student-leave';

export const GET = (request: NextRequest) => readStudentLeave(request, 'guardian');
export const POST = submitStudentLeave;
