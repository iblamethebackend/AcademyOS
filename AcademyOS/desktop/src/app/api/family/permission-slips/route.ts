import {readFamilyPermissionSlips,respondToPermissionSlip} from '@/lib/supabase/permission-slips';

export const GET=readFamilyPermissionSlips;
export const POST=respondToPermissionSlip;
