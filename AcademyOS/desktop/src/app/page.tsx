import type {Metadata} from 'next';
import {LandingPage} from '@/components/landing/landing-page';
export const metadata:Metadata={title:'AcademyOS · Your Entire School. One Powerful OS.',description:'Explore how AcademyOS connects academics, administration, finances, staff, students, and parents in one school workspace.'};
export default function Home(){return <LandingPage/>}
