# AcademyOS workspace and public navigation

## Design system

The web app uses Next.js App Router, React, TypeScript and existing CSS. The shared `ApplicationShell` provides a 48px top bar, 56px icon rail, contextual sidebar, breadcrumbs and independent content scrolling. Sidebar collapse persists in browser storage. At compact widths the sidebar becomes a dismissible drawer. `WorkspaceHeader`, `WorkspaceTabs`, `ContextPanel`, `Metrics` and `DataPanel` reuse shared surface, border, spacing, control and status tokens.

The school overview uses the current workspace's enrollment, campus mappings, class roster and staff tasks. CSS charts display those counts alongside accessible numeric values. Recent activity uses the stored event descriptions. The activity schema currently has no timestamps.

`PublicNavbar` is shared by the homepage, public content and public account forms. The AcademyOS wordmark is centered on desktop, Resources opens on click or Arrow Down, and the compact menu returns focus to its trigger on dismissal. Set `NEXT_PUBLIC_ACADEMYOS_ANNOUNCEMENT` and optionally `NEXT_PUBLIC_ACADEMYOS_ANNOUNCEMENT_URL` before building to show the announcement. Both values are empty by default.

## Route and module coverage

| Routes | Coverage |
| --- | --- |
| `/workspace`, `/workspace/overview`, `/workspace/operations` | School overview, campus filtering, workload, activity and administration. |
| `/workspace/school`, `/workspace/campuses`, `/workspace/academics` | School profile, campus directory and academic-year forms. |
| `/workspace/people`, `/workspace/staff-activity` | Staff, student roster, invitations, imports, classes, assignment records and staff submissions. Search opens matching records in the current school's views. |
| `/workspace/departments`, `/workspace/departments/[id]` | Creation, team assignment and record views for existing department templates, including finance planning, admissions, examinations, HR, communications, library, transport, inventory and health. |
| `/workspace/branding`, `/workspace/settings` | School appearance, document defaults, workspace availability, exports and lifecycle controls. |
| `/setup/[[...section]]`, `/workspace/launch` | Existing compatibility redirects. |
| `/teacher`, `/teacher/classes`, `/teacher/timetable`, `/teacher/attendance`, `/teacher/lessons`, `/teacher/assignments`, `/teacher/assessments`, `/teacher/inbox`, `/teacher/work` | Teacher workspace and its existing connected records, preview workflows and device drafts. |
| `/staff`, `/director` | School-linked staff, directory and director review workspaces. |
| `/dashboard`, `/login`, `/signup`, `/signup/join`, `/register-school`, `/reset-password`, `/invite/accept` | Account entry, verification, authentication, invitation acceptance, registration status and recovery. |
| `/`, `/platform/try-now`, public catalog routes below | Consistent public navbar and compact component styling on public tool and catalog pages. The homepage content and animations remain available. |
| `/platform/preview/[role]` | All 27 dashboard previews use the common shell with illustrative records and preview actions. |
| Expo | All 18 roles use the neutral workspace theme with responsive tabs, module search, tasks, inbox and role switching. |

## Authorization and data

The migration preserves route paths, browser and API contracts, Supabase schemas, authentication and server-side access checks. School switching uses the existing account destination endpoint. Owner search uses the current school configuration, while campus filtering uses the school's existing roster mappings. Existing signup settings continue to control account entry and registration.

Finance workspaces show existing planning records. Live fee collection, student and parent accounts, and other illustrative role workflows require their corresponding backend services before they can use real data. Connected roles should receive a fixture-based acceptance pass in an authorized test tenant. Expo validation covered the browser preview.

## Local verification

- Browser checks passed for owner routes, campus filtering, roster search and pagination, the finance editor and all nine teacher routes.
- All 27 web role previews and all 18 Expo roles passed local browser checks. The Expo checks exercised task review, module search, messages and responsive navigation.
- The public header passed browser checks at 375px, 768px, 1024px and 1440px with the announcement enabled and disabled. Checks covered viewport-centered desktop branding, sticky scrolling, CTA dimensions, destination routes, Escape and focus handling, and paused school registration.
- Both TypeScript checks, the Next.js production build and the Expo web export passed. Next.js surfaced a dependency advisory during the build. The packages do not define a lint command.
- An unauthenticated browser session was redirected to sign-in from the owner, teacher, staff, director and account pages. The account-destination endpoint returned HTTP 401.
- The existing teacher and department model scripts passed. The staff task fixture expects a former seed user. The campus fixture references staff IDs missing from its current seed.

## Public catalog routes

- Product — `/product/school`, `/product/students`, `/product/learning`, `/product/operations`, `/product/campus-life`, `/product/community`.
- Workspaces — `/workspaces/director`, `/workspaces/teacher`, `/workspaces/staff`, `/workspaces/families`, `/workspaces/students`.
- Field guides — `/blog/launch-a-school`, `/blog/campus-rollout`, `/blog/invite-teachers`, `/blog/department-handoffs`, `/blog/academic-year`.
- Comparisons — `/compare/spreadsheets`, `/compare/group-chats`, `/compare/shared-drives`, `/compare/separate-campus-tools`, `/compare/rollout-options`.
- Trust centre — `/privacy`, `/terms`, `/refunds`, `/delivery`, `/dpa`, `/dpdp`, `/ai-transparency`, `/soc2-readiness`, `/security`.
- Resources — `/pricing`, `/how-it-works`, `/faq`, `/blog`, `/compare`, `/tools/readiness-check`, `/platform/school-report`, `/contact`, `/legal`.
- Company — `/about`.

## Dashboard preview slugs

`access`, `school-admin`, `director`, `principal`, `school-office`, `academic-head`, `operations-head`, `subject-teacher`, `class-teacher`, `student`, `guardian`, `admissions`, `timetable`, `exams`, `finance`, `hr`, `library`, `transport`, `facilities`, `communications`, `laboratories`, `arts`, `sports`, `counseling`, `medical`, `it`, `board`.
