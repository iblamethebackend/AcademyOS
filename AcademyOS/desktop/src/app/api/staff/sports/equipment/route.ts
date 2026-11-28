import type {NextRequest} from 'next/server';
import {readDepartmentAssets,writeDepartmentAsset} from '@/lib/supabase/department-asset-route';

export function GET(request:NextRequest) {
  return readDepartmentAssets(request,'sports');
}

export function POST(request:NextRequest) {
  return writeDepartmentAsset(request,'sports');
}
