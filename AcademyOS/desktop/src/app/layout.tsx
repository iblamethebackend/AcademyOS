import type {Metadata} from 'next';
import './globals.css';
import './design-system.css';
import './motion.css';
import {AppMotion} from '@/components/app-motion';
import {PreviewAccountCleanup} from '@/components/preview-account-cleanup';
import {SessionActivity} from '@/components/session-activity';
import {AppUpdateNotice} from '@/components/app-update-notice';
export const metadata:Metadata={title:'AcademyOS \u00b7 Campus management',description:'A smarter campus. A more connected school day.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" data-scroll-behavior="smooth"><body><AppMotion/><SessionActivity/><PreviewAccountCleanup/>{children}<AppUpdateNotice currentVersion={process.env.NEXT_PUBLIC_APP_VERSION||''} enabled={process.env.NODE_ENV==='production'}/></body></html>}
