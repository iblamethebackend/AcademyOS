import {readPermissionRegister,savePermissionSlip} from '@/lib/supabase/permission-slips';

export const GET=readPermissionRegister;
export const POST=savePermissionSlip;
