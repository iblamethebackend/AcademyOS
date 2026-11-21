import {redirect} from 'next/navigation';
import {signupsPaused} from '@/lib/signup-availability';
import {LoginScreen} from '@/components/login-screen';
import '../../login/login.css';
export const metadata={title:'Join your school · AcademyOS'};
export default function Page(){if(signupsPaused)redirect('/register-school');return <LoginScreen destination="/dashboard" variant="signup"/>}
