import {notFound} from 'next/navigation';
import {RoleDashboard} from '@/features/staff-shell/components/role-dashboard/role-dashboard';
import {dashboardScreens, findDashboard} from '@/features/staff-shell/components/role-dashboard/model';

export const dynamicParams = false;
export function generateStaticParams() {
  return dashboardScreens.map(({slug}) => ({role: slug}));
}

type Props = {params: Promise<{role: string}>};
export async function generateMetadata({params}: Props) {
  const screen = findDashboard((await params).role);
  return {title: screen?.role + ' preview · AcademyOS', robots: {index: false}};
}

export default async function Page({params}: Props) {
  const screen = findDashboard((await params).role);
  if (!screen) notFound();
  return <RoleDashboard key={screen.slug} screen={screen}/>;
}
