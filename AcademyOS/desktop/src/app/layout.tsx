import type {Metadata} from 'next';
import './globals.css';
import './design-system.css';
import './motion.css';
import '@/components/ui/application-shell.css';
import '@/components/ui/workspace-patterns.css';
import '@/components/ui/workspace-design.css';
import '@/components/ui/entry-theme.css';
import '@/components/ui/macos-controls.css';
import {AppMotion} from '@/components/app-motion';
import {PreviewAccountCleanup} from '@/components/preview-account-cleanup';
import {SessionActivity} from '@/components/session-activity';
import {AppUpdateNotice} from '@/components/app-update-notice';
import {SearchShortcut} from '@/components/search-shortcut';
import {clerkAccountMode} from '@/lib/clerk-account';
export const metadata:Metadata={title:'AcademyOS · School operating system',description:'Your school. One connected system.',icons:{icon:{url:'/brand/academy-mark.svg',type:'image/svg+xml'}}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" data-scroll-behavior="smooth" data-clerk-auth={clerkAccountMode()}><body><AppMotion/><SearchShortcut/><SessionActivity clerkManaged={clerkAccountMode()==='connected'}/><PreviewAccountCleanup/>{children}<AppUpdateNotice currentVersion={process.env.NEXT_PUBLIC_APP_VERSION||''} enabled={process.env.NODE_ENV==='production'}/></body></html>}
