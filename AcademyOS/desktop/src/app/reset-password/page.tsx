import {redirect} from 'next/navigation';
import {liveSupabase} from '@/lib/supabase/config';
import {LoginScreen} from '@/components/login-screen';
import {clerkAccountMode} from '@/lib/clerk-account';
import '../login/login.css';
export const metadata={title:'Reset password · AcademyOS'};
export default function Page(){if(clerkAccountMode()||!liveSupabase)redirect('/login');return <LoginScreen variant="reset-password"/>}
