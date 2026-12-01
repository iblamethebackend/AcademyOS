import {changeFamilyPickup,readFamilyPickup} from '@/lib/supabase/authorised-pickup';

export const GET=readFamilyPickup;
export const POST=changeFamilyPickup;
