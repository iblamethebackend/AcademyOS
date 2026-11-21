import {signupsPaused} from '@/lib/signup-availability';
import {preregistrationEmailConfig} from '@/lib/preregistration-email';
import {LoginScreen} from '@/components/login-screen';
import '../login/login.css';
import './registration.css';
export const metadata=signupsPaused
 ? {title:'Pre-register your school · AcademyOS',description:'School signups are temporarily paused. Register your interest in AcademyOS.'}
 : {title:'Register your school · AcademyOS',description:'Create your school owner preview and begin guided school setup.'};
export default function Page(){return <LoginScreen destination="/setup" variant={signupsPaused?"signup-paused":"register-school"} preregistrationAvailable={signupsPaused&&!!preregistrationEmailConfig()}/>}
