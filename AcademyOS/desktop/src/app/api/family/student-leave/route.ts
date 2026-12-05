import type { NextRequest } from 'next/server';
import { readStudentLeave, submitStudentLeave } from '@/features/academics/server/student-leave';

export const GET = (request: NextRequest) => readStudentLeave(request, 'guardian');
export const POST = submitStudentLeave;
