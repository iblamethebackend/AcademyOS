import type {NextRequest} from 'next/server';
import {readLabs,writeLabs} from '@/features/labs/server/science-labs';

export function GET(request:NextRequest) {
  return readLabs(request,'teacher','computer');
}

export function POST(request:NextRequest) {
  return writeLabs(request,'teacher','computer');
}
