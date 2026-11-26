import type {NextRequest} from 'next/server';
import {readLabs,writeLabs} from '@/lib/supabase/science-labs';

export function GET(request:NextRequest) {
  return readLabs(request,'teacher');
}

export function POST(request:NextRequest) {
  return writeLabs(request,'teacher');
}
