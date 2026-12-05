import {notFound} from 'next/navigation';
import {ClerkLoginScreen} from '@/features/account/components/clerk-account-screen';
import {clerkAccountMode} from '@/features/account/server/clerk-account';

export default function Page(){
 if(!clerkAccountMode())notFound();
 return <ClerkLoginScreen/>;
}
