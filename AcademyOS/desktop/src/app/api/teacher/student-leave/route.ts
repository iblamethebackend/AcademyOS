import type { NextRequest } from 'next/server';
import { readStudentLeave, reviewStudentLeave } from '@/lib/supabase/student-leave';

export const GET = (request: NextRequest) => readStudentLeave(request, 'teacher');
export const POST = reviewStudentLeave;
