import type { NextRequest } from 'next/server';
import { changeParentTeacherMessages, readParentTeacherMessages } from '@/features/communications/server/parent-teacher-messages';

export const GET = (request: NextRequest) => readParentTeacherMessages(request, 'guardian');
export const POST = (request: NextRequest) => changeParentTeacherMessages(request, 'guardian');
