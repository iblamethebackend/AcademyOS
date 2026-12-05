import {SignIn,SignUp} from '@clerk/nextjs';
import {notFound} from 'next/navigation';
import {clerkPreview,clerkPreviewEnabled} from '@/features/account/lib/clerk-preview';

export default async function Page({params}: {params: Promise<{entry: string[]}>}) {
 if (!clerkPreviewEnabled()) notFound();
 const {entry: [screen]} = await params;
 if (screen === 'sign-in') return <SignIn routing="path" path={clerkPreview.signIn}/>;
 if (screen === 'sign-up') return <SignUp routing="path" path={clerkPreview.signUp}/>;
 notFound();
}
