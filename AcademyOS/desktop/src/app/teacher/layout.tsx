import {TeacherProvider} from '@/components/teacher/teacher-context';
import {TeacherShell} from '@/components/teacher/teacher-shell';
import '../workspace/workspace.css';
import '../workspace/workspace-theme.css';
import './teacher.css';
import './teacher-theme.css';
import './teacher-frame.css';
export const metadata={title:'Teacher workspace · AcademyOS',description:'Your classes, lessons and teaching day in one calm workspace. Interactive teacher UI preview.'};
export default function TeacherLayout({children}:{children:React.ReactNode}){return <TeacherProvider><TeacherShell>{children}</TeacherShell></TeacherProvider>}
