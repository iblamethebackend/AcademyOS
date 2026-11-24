import {notFound} from 'next/navigation';
import {ClerkLoginScreen} from '@/components/clerk-account-screen';
import {clerkAccountMode} from '@/lib/clerk-account';

export default function Page(){
 if(!clerkAccountMode())notFound();
 return <ClerkLoginScreen/>;
}
