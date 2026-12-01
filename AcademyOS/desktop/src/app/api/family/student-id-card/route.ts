import type {NextRequest} from 'next/server';
import {certificateError,readStudentIdCard} from '@/lib/supabase/certificates';

export async function GET(request:NextRequest) {
  try {
    return await readStudentIdCard(request);
  } catch (error) {
    return certificateError(error);
  }
}
