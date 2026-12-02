# AcademyOS desktop

## Current feature status

| Workspace | Connected school accounts | Preview or planned |
| --- | --- | --- |
| School owner | School registration, campus and academic setup, staff invitations, department records, branding and staff task review | Release checklists include illustrative activities |
| Director | Admin-invited, read-only oversight of active teachers, their departments, campuses and assigned work at the invited school | Teacher assignment and school configuration are managed by the school owner |
| Teacher | School directory, personal profile, assigned campuses and assigned staff tasks | Classroom rosters, timetables, attendance, lesson planning, assignments, assessments, inbox and leave use fictional data in the teacher preview |
| Departments | Team membership and specialized planning records | An admissions record does not create a student enrollment. Finance records track planning and reviews. Payment collection and settlement require a ledger |
| Mobile | The Expo app currently runs as an interactive prototype | Role switching and school records are illustrative |

School setup uses an owner-controlled workspace document with revision checks. Staff access requires an active roster entry and accepted invitation. A member currently has one role and one department per roster entry. Class-scoped permissions, concurrent role grants and historical enrollment are pending.

## Local development

Run `npm ci` and `npm run dev` from this directory. Open `http://localhost:3000`. Connected mode requires the Supabase configuration described in [the backend setup guide](supabase/README.md). Browser-local preview mode uses fictional records and device storage.

### Clerk authentication preview

> **Clerk is currently set aside.** `CLERK_ENABLED` in `src/lib/auth-providers.ts` is `false`, so the Clerk env variables below have no effect and Supabase Auth handles every account. Set it to `true` to restore these modes.

Use the development instance of the selected Clerk application. Set `ACADEMYOS_CLERK_PREVIEW=true` in `.env.local` and configure `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` with that instance's test keys. Restart Next.js and open `/clerk-preview/sign-in`. The sign-up link opens the Clerk sign-up flow. A successful session lands on `/clerk-preview`, where you can sign out.

The preview requires the flag and test keys. Clerk users created here exist in the Clerk development instance. School workspaces and invitations continue to use Supabase. The standard account routes use Supabase Auth when no Clerk account mode is configured.

### Clerk on the standard account routes

Set `ACADEMYOS_CLERK_AUTH_MODE=preview` with Clerk development keys to test the regular `/login` and `/signup` routes. Signup and sign-in land on a signed-in test page. Unsetting the mode restores Supabase entry. The standalone `/clerk-preview` remains available under its own flag.

To test real school access, use a staging database and Clerk instance. In Supabase apply `supabase/clerk-invited-identity.sql` after `supabase/invitations.sql`. Set `ACADEMYOS_CLERK_AUTH_MODE=connected` with the existing Supabase server configuration and matching Clerk keys. In Clerk, configure the desired email and social sign-in methods, require verified email, and set the session inactivity limit to three days to match AcademyOS. Match Clerk sign-up availability to the AcademyOS signup pause when signup is closed.

Before enabling connected mode for existing accounts, migrate them to the target Clerk instance with their Supabase Auth UUID as Clerk `externalId`. Workspace ownership and invitation membership use that UUID. The handoff requires a verified matching primary email. Users who previously enrolled in MFA must enroll in Clerk. Use the same account during migration instead of creating a duplicate Clerk user. New Clerk users and pending invited identities get a linked Supabase identity for workspace access and Storage policies. AcademyOS roles and memberships stay in Supabase.

Verify a migrated owner, a new school signup, an employee invitation, and sign-out on staging before using connected mode on the live site. [Clerk's Supabase migration guide](https://clerk.com/docs/guides/development/migrating/supabase)

### Public website analytics

Public website analytics are enabled when `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and `NEXT_PUBLIC_POSTHOG_HOST` are set at build time. Add both as Vercel Production config and redeploy. PostHog receives public page views, signup clicks and successful demo requests. Event properties omit URL query strings, account data and form contents. Session replay, autocapture and persistent visitor storage are disabled.

## Validation

```powershell
npm run build
npm run check
```

Browser scripts require Playwright and Microsoft Edge. Install `playwright` as a development dependency, or set `PLAYWRIGHT_MODULE` to an existing local installation, then run with the local server active:

```powershell
node scripts/login-review.mjs
node scripts/signup-review.mjs
node scripts/auth-layout-review.mjs
node scripts/dashboard-review.mjs
node scripts/review.mjs
```

Results and screenshots are written to the ignored `test-results/` directory. The login checks cover demo sessions, redirects, recovery, visibility, persistence, sign-out, and disabled browser storage. The sign-up checks cover invitation states, immutable invited email, password validation, no password persistence and no automatic privilege grant. Layout checks verify viewport dimensions and visible controls through validation states at desktop, tablet and phone sizes.

### Site design and motion checks

The landing page uses Motion Primitives Animated Group for the hero entrance and Watermelon Platform Tabs for the school role explorer. Source revisions and licenses are in `vendor/landing-ui-LICENSE.txt`. It includes light and dark modes, an interactive product example, the campus explorer, searchable feature groups, a setup walkthrough and FAQs. The hero entrance respects the system’s reduced-motion preference and the site’s motion setting.

Run the current site regression check against a local **demo-mode** server (`NEXT_PUBLIC_SUPABASE_ENABLED=false`):

```powershell
$env:BASE_URL='http://127.0.0.1:3000'
node scripts/site-ui-review.mjs
```

This check covers the public page, workspace routes, mobile navigation, profile editing, dialog dismissal, reduced motion, and idle animation frames. It uses local fixtures and does not create real school accounts or send emails.

## Assets

- `public/brand/academy-mark.svg` is the AcademyOS orbit mark and favicon. `src/components/brand.tsx` combines the mark with the Inter wordmark.
- `public/fonts/InterVariable.woff2`: locally served Inter from the upstream rsms/inter repository, with license in `public/fonts/OFL.txt`.
- `public/images/campus.png`: original campus image generated with the built-in image-generation tool. The image is a fictional campus, not a photograph of a particular school. The original is retained in the image-generation output directory.

Final campus image prompt:

> Photorealistic architectural photograph for a school software dashboard welcome banner. A beautiful contemporary K-12 school campus in India, elegant cream-white three-storey building with large glass windows and subtle stone panels, lush landscaped green lawn and small trees, gently blurred green leaves in upper right foreground, sunny soft morning daylight, calm pale blue white sky. Horizontal wide composition, main school building on the right two thirds, open soft sky and pale garden on left suitable to fade into white UI. No people, no signs, no lettering, no logos, no watermarks. Natural understated premium architecture photography, realistic, gently muted sage-green colors, not futuristic, no dark shadows.


## Local registration preview

`/signup` now offers two entries: **Register your school** and **Join your school**. Existing invitation sign-up is at `/signup/join`. School registration is at `/register-school`.

The school registration preview has four steps: owner account details, simulated email verification, school identity/contact/workspace address, and review. Use the visible verification code `246810`; no email is sent. Codes expire after five minutes in the UI and can be renewed. Passwords are checked in memory and then discarded.

Creation saves a separate browser-local school workspace with the owner as its only staff member, one main campus, no students, and no completed setup steps. It then opens `/setup`. The previous Greenfield fixture and other registered schools remain separate. A workspace address must be unique within this browser. Real global uniqueness and email verification need a backend.

After signing out of a local preview, password sign-in requires a connected account service. Existing registered school data stays in the browser, but there is no shared preview password. Resetting a registered school preview keeps its original identity while restoring its empty onboarding state.

Run `node scripts/registration-review.mjs` with the local server running to verify the owner-to-setup flow, isolation, duplicate addresses, password non-persistence, rejection of retired demo credentials, and one-screen layouts through validation states.


## Historical setup notes

The following describes the initial preview release. See the current feature status above for connected behavior.

School management originally lived at `/workspace`, with horizontal navigation and glass panels. `/dashboard` and legacy `/setup` routes redirect to the appropriate workspace page. There is no separate Campus dashboard entry or traditional left navigation panel. Registration and owner sign-in lead to the School Workspace.

Workspace pages: overview, school profile, campuses, academic year, people/invitations, departments, branding, launch and settings. Counts use the current local roster, and newly registered schools begin empty.

Supabase integration is prepared behind `NEXT_PUBLIC_SUPABASE_ENABLED`. See `supabase/README.md` for exact status and activation steps. Live mode remains disabled until the intended project is accessible, the schema is applied, and authentication and RLS are tested. The supplied service-role key is not part of the app.


## Stable local development

`npm run dev` explicitly uses Webpack. The previous Turbopack dev session repeatedly emitted `HMR hash mismatch` and forced full login-page reloads. A running server must be restarted to pick up the changed dev command. Browser verification with `scripts/login-stability.mjs` confirmed a single document load, retained email input for 12 seconds, working recovery navigation, and no runtime errors.

For isolated browser checks, `ACADEMYOS_ISOLATED_PREVIEW=1` uses `.next-preview` instead of the active server cache. This directory is ignored by Git.

New school registration requires a physical school address in the School step. The address appears in review and in the school profile, and is saved in local and cloud school configuration. Timezone is not requested or displayed; an address does not infer the school timezone. Run `node scripts/registration-location-review.cjs` for validation and persistence checks.

## Staff activity and assigned work

The overview includes staff submission counts and links to `/workspace/staff-activity`. School owners can assign tasks to active roster members with a due date and instructions, record received work as notes and/or files, review submissions, complete tasks, and reopen them. Filters cover member, status, overdue work and search. Staff activity means a recorded submission in the last seven days, not online presence. Each record explicitly identifies the school owner as its recorder. No notifications or staff self-service access are created.

Task records use the existing school configuration persistence and are optional for older workspaces. Daily overdue status uses the school's selected timezone. Attachments accept PDF, CSV, TXT, DOCX, XLSX, PNG and JPEG, up to 10 MB. In local preview, actual files live in IndexedDB and are available only in that browser; JSON configuration exports include attachment metadata, not file bytes. Browser data cleanup removes local files. Live uploads use a private Supabase Storage bucket with school-owner policies; apply `supabase/staff-task-storage.sql` to enable them in a new project. Upload errors remain visible and do not create a submitted task. The existing target project's missing storage migration was applied on 2026-11-16; the private bucket and owner-scoped INSERT/SELECT policies were verified remotely.

Validation: `node scripts/staff-tasks-review.cjs` covers old workspace compatibility, task/submission validation, completion evidence, staff activity windows, overdue status, school timezones and upload limits.

## School achievements and certificates

School profile includes Achievements & certificates above the campus list. Owners can add or edit achievements and certificate entries with a title, issuer, date and description. Certificate entries require a PDF, PNG or JPEG file (up to 10 MB); achievement entries may omit the file. Cards support search, a details/certificate preview and download. Replacing a file while editing does not discard the existing reference if upload fails.

Records persist inside the school configuration, with optional-field compatibility for older workspaces and validation on workspace saves. Files use the existing private school-owner storage configured by `supabase/staff-task-storage.sql`. Apply that migration once if the shared file bucket is not yet configured. Preview mode stores file bytes in IndexedDB; JSON exports contain metadata only. The target project's private bucket and owner-scoped policies are configured; a real signed-in upload/download still requires verification in the owner's session. Existing files are retained when a record's file is replaced; file deletion is not exposed.

Run `node scripts/school-achievements-review.cjs` for metadata, file type/size, date, duplicate and compatibility checks.

Workspace notifications now open as a nonmodal popup anchored to the bell. Outside click, Escape, the close button and a second bell click dismiss it. Notification history scrolls within the popup, unread activity clears when viewed, and narrow screens keep the popup within the viewport.

Invitations offer existing school departments and suggested departments, including academic subjects, administration, HR and finance. Selecting a suggestion creates that department together with the invited roster member when the invitation is prepared; cancelling does not create it. Existing departments are reused by normalized name. Department assignment does not alter the candidate's account role. `node scripts/invitation-department-review.cjs` covers assignment integrity, duplicates, stale selections and limits.

## Campus profiles and people mapping

Every campus has its own photo, physical address, in-charge, staff mapping and student mapping. The Campuses page and the campus cards in School profile use the same management form. A selected in-charge is included in that campus's staff mapping. Staff and students may be explicitly mapped to more than one campus; changing one campus does not remove mappings elsewhere. Counts and the in-charge's name appear on every campus card. New registrations copy the entered school address to their primary campus; existing campuses remain compatible and can be completed in Manage campus.

Photos accept valid JPG/PNG images up to 5 MB, with preview and replacement. They use the existing private school-owner file bucket (`supabase/staff-task-storage.sql`) in live mode and IndexedDB in preview mode. The campus UUID scopes each photo independently. The missing bucket and owner-scoped upload/read policies were applied and verified remotely on 2026-11-16. Upload errors distinguish missing storage, expired sessions, access denial, file limits and connection problems. A real signed-in upload/download still requires verification in the owner's session. Replaced/removed photo references do not delete retained file objects.

Saving validates campus codes, people references and mapping consistency on the server as well as in the UI. Removing an additional campus requires confirmation, preserves school staff/student records and leaves other campuses untouched. The primary campus cannot be removed. Campus in-charge is an organisational assignment, not a change to account permissions. Run `node scripts/campus-management-review.cjs` for multi-campus, mapping, compatibility, photo, duplicate-code and deletion checks.

The campus in-charge dropdown also offers Add new campus in-charge, with inline name/email fields. Save campus creates the school staff record and campus assignment together; cancelling creates neither. Existing email addresses must be selected from the staff list rather than added again. The new roster designation is Campus in-charge and does not create a login, send email or grant account permissions. Existing staff can be reused as in-charge for multiple campuses.

Subject entry offers correctly spelled common subject suggestions below the input, including prefix, abbreviation and typo matches. Mouse selection or arrow keys plus Enter add the canonical subject name. Already-added subjects are marked, common aliases normalize consistently, and custom subjects remain supported. Suggestions run locally without a spelling API. Run `node scripts/subject-suggestions-review.cjs` for matching, aliases, duplicates and custom input checks.

The Assign task form also offers Add new staff member inline. Name, email, roster role and an optional school/suggested department are saved together with the task. Duplicate emails require selecting the existing active staff record. Invalid task/staff details and cancellation create no member, department or task. New staff are roster records; no authentication account, email or access link is created.

Assigned work can also be filtered by department alongside staff, status and search. The department dropdown includes school-created departments, all remaining suggested departments and No department. It matches the assignee's current roster department; choosing a filter does not create departments or change assignments. Task cards show that department for context.

The staff task filter includes Add new staff member, opening a standalone roster form without creating a task. On save, the new person is selected in the staff filter and preselected if Assign task is opened. Staff creation shares validation with inline task creation; cancellation and duplicate emails do not create records. Clear-filter labels are No assigned staff, No assigned department and No assigned status. Filters continue to combine normally.

After a task is assigned, staff/department/status filters select the saved assignee, their current department (or No department), and Assigned; stale search text is cleared so the new task is visible. The automatically focused task stays visible as it is submitted, completed or reopened. Manually changing any filter or search stops automatic tracking, preserving user control. Cancelling assignment leaves the existing filters unchanged.

## Email invitations

School owners can send or resend invitations from People & invitations. Supabase Auth delivers them using the project's configured Resend SMTP provider. The recipient verifies their email, sets a password, and opens /staff with their own school assignments. School-owner access remains separate.

Deployment requires supabase/invitations.sql and these server environment variables: SUPABASE_SERVICE_ROLE_KEY and APP_URL=https://www.academy-os.live. Keep the service-role key private; never prefix it with NEXT_PUBLIC_. Configure Supabase Auth's site URL and allowlist to include the public /invite/accept route. The invite email template must link to {{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=invite; the magic-link template uses type=email. RedirectTo includes the invitation query parameter.

The invitation expires in 24 hours; Auth verification tokens can expire sooner. Resend is limited to once per minute per invitation, plus the project's SMTP rate limit. A sent response means the provider accepted the request, not that inbox delivery was confirmed. Revoking the roster invitation blocks acceptance.

Validation: npm run check, npm run build, node --env-file=.env.local scripts/invitations-db-review.cjs, and node scripts/invitations-ui-review.cjs with the local server running. The database review rolls all test writes back and uses two existing verified account IDs without sending mail or changing passwords. The browser review mocks email verification; complete an inbox test after deploying.

## New-version notice

The root layout mounts a site-wide update notice in production. The build embeds an opaque version derived from the Git commit and Vercel deployment identity. A public, uncached /api/version endpoint reports the active deployment. Visible online tabs check after five seconds, then once per minute, and recheck on focus or reconnection with a 15-second throttle. Requests time out after eight seconds. Hidden tabs do not poll.

A different deployed version offers Reload now or Later. Reload preserves the current URL, never happens automatically, and is blocked while a workspace save or marked busy form is in progress. Later suppresses that specific version for the tab session; a subsequent deployment can notify again. Existing tabs loaded before this feature was deployed must reload once to receive the checker. No GitHub webhook or new environment variable is required on Vercel. Development mode disables the notice.

Validation: node scripts/app-update-review.cjs against a production preview on localhost:3002 (or set REVIEW_URL). The browser check mocks newer version responses and verifies detection, dismissal, saving, reload, network failures and hidden-tab behaviour.

## Returning users and three-day inactivity

The landing page resolves the signed-in account and shows Go to dashboard for school owners, teachers and staff, across desktop/mobile navigation and primary calls to action. Signed-in users without a school can continue setup. /login also redirects verified, active accounts to their role dashboard.

Apply supabase/session-activity.sql for new projects (already applied to the connected project). It stores activity per verified Supabase Auth session, with RLS and server-role-only access. The server checks inactivity before touching a session. Three days without activity permanently expires that session; a fresh login creates a new Auth session. Existing sessions are initially dated from their Auth session creation, so an older session may need one fresh sign-in after rollout. Other devices have independent sessions.

Real pointer/key/wheel/touch interactions and returning to a visible tab update activity at most once a minute; document navigation also counts. Periodic status checks, link prefetches, automatic token refresh and app-version polling do not extend expiry. Protected pages/APIs enforce the timeout on the server. Network failures do not clear valid credentials; protected requests fail closed if session checks are unavailable. Local previews use the same three-day rolling window in browser storage.

Validation: node --env-file=.env.local scripts/session-activity-db-review.cjs rolls back test writes to an existing session; node scripts/session-access-review.cjs checks redirects and API enforcement. Run node scripts/landing-account-review.cjs against a live-mode production preview on localhost:3002 to test account-aware landing links with mocked destination responses. No real email or test account is created.
