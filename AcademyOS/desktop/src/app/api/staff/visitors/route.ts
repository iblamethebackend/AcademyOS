import {changeOfficeVisitors,readOfficeVisitors} from '@/lib/supabase/office-visitors';

export const GET=readOfficeVisitors;
export const POST=changeOfficeVisitors;
