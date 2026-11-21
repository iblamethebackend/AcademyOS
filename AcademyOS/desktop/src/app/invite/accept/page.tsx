import {redirect} from 'next/navigation';
import {signupsPaused} from '@/lib/signup-availability';
import {InvitationAccept} from '@/components/invitation-accept';
import './invitation.css';
export const metadata={title:'Join your school · AcademyOS',referrer:'no-referrer' as const,robots:{index:false,follow:false}};
export default function Page(){if(signupsPaused)redirect('/register-school');return <InvitationAccept/>}
