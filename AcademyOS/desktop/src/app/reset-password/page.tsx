import {redirect} from 'next/navigation';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {LoginScreen} from '@/features/account/components/login-screen';
import {clerkAccountMode} from '@/features/account/server/clerk-account';
import '../login/login.css';
export const metadata={title:'Reset password · AcademyOS'};
export default function Page(){if(clerkAccountMode()||!liveSupabase)redirect('/login');return <LoginScreen variant="reset-password"/>}
