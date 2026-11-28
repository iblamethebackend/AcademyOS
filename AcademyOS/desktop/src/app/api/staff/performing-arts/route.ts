import type {NextRequest} from 'next/server';
import {readDepartmentAssets,writeDepartmentAsset} from '@/lib/supabase/department-asset-route';

export function GET(request:NextRequest) {
  return readDepartmentAssets(request,'performing-arts');
}

export function POST(request:NextRequest) {
  return writeDepartmentAsset(request,'performing-arts');
}
