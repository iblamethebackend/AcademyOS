import type {Metadata} from 'next';
import './globals.css';
import './design-system.css';
import './motion.css';
import '@/components/ui/application-shell.css';
import '@/components/ui/workspace-patterns.css';
import '@/components/ui/workspace-design.css';
import '@/components/ui/entry-theme.css';
import '@/components/ui/macos-controls.css';
import './theme-pending.css';
import {AppMotion} from '@/components/app-motion';
import {PreviewAccountCleanup} from '@/components/preview-account-cleanup';
import {SessionActivity} from '@/components/session-activity';
import {AppUpdateNotice} from '@/components/app-update-notice';
import {SearchShortcut} from '@/components/search-shortcut';
import {clerkAccountMode} from '@/lib/clerk-account';
// Runs before first paint: applies the saved appearance so dark-mode users never see a light frame.
// useTheme() keeps <html data-theme> in sync and removes `theme-pending` once React has the same theme.
const themeScript="try{var t=localStorage.getItem('academyos.landing-theme');if(t==='dark'||t==='light'){var d=document.documentElement;d.dataset.theme=t;d.style.colorScheme=t;if(t==='dark')d.classList.add('theme-pending')}}catch(e){}";
export const metadata:Metadata={title:'AcademyOS · School operating system',description:'Your school. One connected system.',icons:{icon:{url:'/brand/academy-mark.svg',type:'image/svg+xml'}}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" data-scroll-behavior="smooth" data-clerk-auth={clerkAccountMode()} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeScript}}/></head><body><AppMotion/><SearchShortcut/><SessionActivity clerkManaged={clerkAccountMode()==='connected'}/><PreviewAccountCleanup/>{children}<AppUpdateNotice currentVersion={process.env.NEXT_PUBLIC_APP_VERSION||''} enabled={process.env.NODE_ENV==='production'}/></body></html>}
