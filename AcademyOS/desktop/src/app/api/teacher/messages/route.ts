import type { NextRequest } from 'next/server';
import { changeParentTeacherMessages, readParentTeacherMessages } from '@/lib/supabase/parent-teacher-messages';

export const GET = (request: NextRequest) => readParentTeacherMessages(request, 'teacher');
export const POST = (request: NextRequest) => changeParentTeacherMessages(request, 'teacher');
