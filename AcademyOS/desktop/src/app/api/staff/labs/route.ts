import type {NextRequest} from 'next/server';
import {readLabs,writeLabs} from '@/lib/supabase/science-labs';

export function GET(request:NextRequest) {
  return readLabs(request,'labs');
}

export function POST(request:NextRequest) {
  return writeLabs(request,'labs');
}
