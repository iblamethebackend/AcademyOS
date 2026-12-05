import screens from './screens.json';

export type DashboardScreen = (typeof screens)[number];
export type WorkPanel = DashboardScreen['panel'];
export const dashboardScreens = screens;
export const previewHref = (slug: string) => '/platform/preview/' + slug;
export const findDashboard = (slug: string) => screens.find(screen => screen.slug === slug);
