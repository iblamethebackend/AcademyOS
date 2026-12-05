import type {Metadata} from 'next';
import {LandingPage} from '@/features/site/components/landing/landing-page';
export const metadata:Metadata={title:'AcademyOS · Your Entire School. One Powerful OS.',description:'Explore how AcademyOS connects academics, administration, finances, staff, students, and parents in one school workspace.',verification:{google:'I-VCHjWhxt2tip7fj90EsiUJkbpyVZowgJQeJJdqISg'}};
export default function Home(){return <LandingPage/>}
