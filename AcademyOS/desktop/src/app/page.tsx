import type {Metadata} from 'next';
import {LandingPage} from '@/components/landing/landing-page';
export const metadata:Metadata={title:'AcademyOS · Your school. One connected system.',description:'A connected school workspace. Explore available foundations and the AcademyOS roadmap for learning, operations and mobile.'};
export default function Home(){return <LandingPage/>}
