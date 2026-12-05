import type { NextRequest } from 'next/server';
import { readStudentLeave, reviewStudentLeave } from '@/features/academics/server/student-leave';

export const GET = (request: NextRequest) => readStudentLeave(request, 'teacher');
export const POST = reviewStudentLeave;
