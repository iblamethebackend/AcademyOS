// Client-side change bus for interconnected dashboards.
// ChangeFeedProvider polls GET /api/workspace/changes and broadcasts the tables that changed in this school;
// data hooks declare which tables they read (derived from their endpoint below) and refetch silently.
// Writes made in this tab are broadcast immediately, so other panels on screen update without waiting for a poll.

export type ChangeListener = (sources: readonly string[]) => void;
const listeners = new Set<ChangeListener>();
const pokes = new Set<() => void>();

/** Any table in the school. */
export const anyChange = '*';
/** School configuration: profile, roster, classes, campuses, departments. */
export const configChange = 'workspaces';

export function onWorkspaceChange(listener: ChangeListener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function emitWorkspaceChange(sources: readonly string[]) {
  if (!sources.length) return;
  for (const listener of [...listeners]) {
    try { listener(sources); } catch { /* A failing panel must not stop the others. */ }
  }
}

/** Ask the feed to check for changes now (e.g. right after this tab saved something). */
export function pokeChangeFeed() {
  for (const poke of [...pokes]) poke();
}
export function onChangeFeedPoke(poke: () => void) {
  pokes.add(poke);
  return () => { pokes.delete(poke); };
}

// Table-name prefixes (without "academyos_") each endpoint reads. Unlisted endpoints fall back to their
// first path segment, e.g. /api/staff/library -> library_*. Every endpoint also depends on the configuration.
const segmentSources: Record<string, readonly string[]> = {
  admissions: ['admission', 'student_', 'family_links', 'invitations'],
  alumni: ['alumni'],
  approvals: ['approval', 'hr_leave', 'store_purchase', 'family_notice', 'certificates', 'student_leave', 'facilities_order'],
  'authorised-pickup': ['pickup'],
  canteen: ['canteen'],
  certificates: ['certificates'],
  counselling: ['counselling', 'career_guidance', 'safeguarding', 'wellbeing'],
  'counselling-referrals': ['counselling'],
  'counselling-summaries': ['counselling'],
  'custom-department': ['custom_department'],
  'department-notices': ['family_notice', 'department_notice'],
  'director-today': [anyChange],
  'exam-datesheets': ['exam_'],
  facilities: ['facilities', 'safety_', 'stores_', 'store_purchase', 'sports_bookings', 'sports_venues', 'department_asset'],
  'family-notices': ['family_notice', 'department_notice'],
  fees: ['fee_'],
  hostel: ['hostel'],
  hr: ['hr_'],
  it: ['it_'],
  'computer-labs': ['it_'],
  labs: ['lab_'],
  library: ['library'],
  'mail-register': ['front_office_mail'],
  marks: ['marks_', 'report_'],
  'medical-room': ['medical', 'medicine', 'health_profile', 'care_alert', 'vaccination'],
  'care-alerts': ['care_alert', 'health_profile'],
  'performing-arts': ['arts_', 'rehearsal', 'department_asset'],
  'performance-participation': ['arts_'],
  'permission-slips': ['calendar_permission', 'school_calendar'],
  'report-cards': ['report_', 'marks_'],
  'school-calendar': ['school_calendar', 'calendar_permission', 'exam_'],
  sports: ['sports', 'fitness', 'house', 'department_asset'],
  substitutions: ['timetable', 'attendance'],
  'syllabus-coverage': ['syllabus', 'lesson_plans'],
  lessons: ['lesson_plans', 'syllabus', 'homework'],
  homework: ['homework'],
  attendance: ['attendance', 'timetable'],
  timetable: ['timetable', 'attendance'],
  messages: ['parent_teacher'],
  ptm: ['ptm', 'parent_teacher'],
  'my-class': [anyChange],
  'student-leave': ['student_leave', 'hostel_leave'],
  'student-access': ['family_links'],
  'student-id-card': ['student_identifiers', 'student_sr', 'admission'],
  'wellbeing-check-in': ['wellbeing'],
  transport: ['transport'],
  'uniform-book-store': ['uniform_book_store', 'store_stock'],
  visitors: ['visitor_log'],
  houses: ['house'],
  roles: ['invitations'],
  'family-access': ['family_links'],
  'approval-routing': ['approval'],
  'school-directory': ['invitations', 'hr_staff_profiles'],
};

/** Tables an endpoint depends on, as prefixes of the table name without "academyos_". */
export function changeSourcesFor(url: string): readonly string[] {
  const path = url.split(/[?#]/)[0].replace(/^https?:\/\/[^/]+/, '');
  const parts = path.split('/').filter(Boolean); // ['api','staff','fees',...]
  if (parts[0] !== 'api') return [];
  if (parts[1] === 'workspace' && parts[2] === 'changes') return [];
  if (parts[1] === 'version' || (parts[1] === 'account' && parts[2] !== 'school-directory')) return [];
  // The family day view and owner configuration combine many registers.
  if (parts[1] === 'family' && parts.length === 2) return [anyChange];
  if (parts[1] === 'workspace' && parts.length === 2) return [configChange];
  const segment = parts[1] === 'account' ? parts[2] : parts[2];
  if (!segment) return [configChange];
  return [configChange, ...(segmentSources[segment] ?? [segment.replace(/-/g, '_')])];
}

export function changeMatches(dependencies: readonly string[], sources: readonly string[]) {
  if (!dependencies.length) return false;
  if (dependencies.includes(anyChange)) return true;
  return sources.some(source => {
    const table = source.replace(/^academyos_/, '');
    return dependencies.some(prefix => table.startsWith(prefix));
  });
}
