# AcademyOS

**Your entire school. One powerful OS.** AcademyOS runs admissions, teaching, attendance, fees, HR, transport, the medical room, the family portal and 20+ other departments from one connected school workspace, with a dashboard for every role.

The web app uses a **macOS-inspired interface**: each workspace is a window on a soft wallpaper, with a frosted source-list sidebar, working traffic lights, a unified toolbar with back/forward controls, segmented controls, sheets, and full light and dark appearances. It is responsive from 360 px phones to wide desktops.

![Owner workspace](docs/screenshots/owner-workspace-light.png)

| Light | Dark |
|---|---|
| ![Landing](docs/screenshots/landing-light.png) | ![Landing dark](docs/screenshots/landing-dark.png) |
| ![Director](docs/screenshots/director-light.png) | ![Director dark](docs/screenshots/director-dark.png) |
| ![Teacher](docs/screenshots/teacher-light.png) | ![Teacher dark](docs/screenshots/teacher-dark.png) |
| ![Finance](docs/screenshots/finance-light.png) | ![Finance dark](docs/screenshots/finance-dark.png) |
| ![Family portal](docs/screenshots/family-light.png) | ![Family portal dark](docs/screenshots/family-dark.png) |

| Sign in | Admissions | HR | Teacher on a phone |
|---|---|---|---|
| ![Sign in](docs/screenshots/sign-in-light.png) | ![Admissions](docs/screenshots/admissions-light.png) | ![HR](docs/screenshots/hr-light.png) | ![Teacher mobile](docs/screenshots/teacher-mobile-light.png) |

## What's inside

| Path | Contents |
|---|---|
| [`AcademyOS/desktop`](AcademyOS/desktop) | Next.js 16 + React 19 + TypeScript web app with Supabase (Auth, Postgres, Storage) |
| [`AcademyOS/desktop/supabase`](AcademyOS/desktop/supabase) | Schema, invitations, storage policies and 150+ migrations |
| [`AcademyOS/mobile`](AcademyOS/mobile) | React Native / Expo prototype |
| [`AcademyOS/README.md`](AcademyOS/README.md) | Blueprints, requirements, screen galleries |
| [`deliverables`](deliverables/README.md) | Original CampusOS reference material |

### Dashboards

| Workspace | Route | Who |
|---|---|---|
| School owner | `/workspace` | School profile, campuses, academic year, people and invitations, classes, departments, staff tasks, branding, settings |
| Director | `/director` | Read-only oversight, approvals, attendance, marks, notices |
| Teacher | `/teacher` | My day, classes, timetable, attendance, lessons, assignments, assessments, inbox, tasks and leave |
| Staff departments | `/staff` | Principal, Front office, Admissions, Finance, HR, Examinations, Library, Science labs, Performing arts, Sports & PE, Facilities & stores, Transport, Medical room, Counsellor, Safeguarding lead, School IT, Hostel & meals, Canteen, Uniform & book store, Alumni, Communications |
| Family | `/family` | Guardian and student portal |
| Previews | `/platform/preview/<role>` | 27 interactive role previews with sample data |

## Run locally

```powershell
cd AcademyOS/desktop
npm ci
Copy-Item .env.example .env.local   # then fill in your Supabase project values
npm run dev -- --port 3000
```

Open http://127.0.0.1:3000. With `NEXT_PUBLIC_SUPABASE_ENABLED=false` the app runs as a browser-local preview with sample data (register a school at `/register-school`, verification code `246810`).

### Connect a development database and create test users

Use a **separate development Supabase project**, never production.

```bash
# 1. Apply the full schema (setup files + all migrations, in order; resumable)
SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=<dev-ref> node scripts/seed/apply-schema.mjs
#    or: node scripts/seed/apply-schema.mjs --print > setup.sql  and paste it into the SQL editor

# 2. Put the dev project's URL, publishable key and service-role key in .env.local, with
#    NEXT_PUBLIC_SUPABASE_ENABLED=true

# 3. Seed "QA Test School" with one confirmed account per dashboard
node scripts/seed/seed-test-users.mjs
```

The seeder creates an owner, director, principal, two teachers, every department role, a guardian and a student (all `@qa.academyos.test`, shared password printed by the script and written to `test-results/TEST-ACCOUNTS.md`). It uses the app's own invitation RPCs, so accounts behave exactly like accepted invitations. Re-running rebuilds the QA school.

## Authentication

Supabase Auth handles every account. Clerk is **set aside**: `CLERK_ENABLED` in `AcademyOS/desktop/src/lib/auth-providers.ts` is `false`, so no Clerk middleware, route or session check runs. Set it to `true` to restore the env-driven Clerk modes described in the [desktop README](AcademyOS/desktop/README.md).

## Quality checks

```bash
cd AcademyOS/desktop
npx tsc --noEmit                              # types
node scripts/qa/landing-check.mjs             # public site: every CTA, menu, accordion; no overflow
node scripts/qa/entry-check.mjs               # sign-in, sign-up, school registration flows
node scripts/qa/owner-check.mjs               # owner workspace end to end (local preview)
node scripts/qa/teacher-previews-check.mjs    # teacher workspace + 27 role previews
BASE_URL=http://127.0.0.1:3001 node scripts/qa/live-login-sweep.mjs     # every seeded account signs in
BASE_URL=http://127.0.0.1:3001 node scripts/qa/live-dashboards-check.mjs # every live dashboard
node scripts/qa/readme-shots.mjs              # regenerate the screenshots above
```

Browser checks use Playwright with Microsoft Edge (`channel: 'msedge'`). They fail on page errors, console errors, server errors and horizontal overflow, at desktop and phone sizes.

## Design system

- Tokens (light and dark) and the window shell: `src/components/ui/application-shell.{tsx,css}`
- Traffic lights, history controls, appearance switch: `src/components/ui/mac-chrome.{tsx,css}`
- Push buttons, fields, pop-up menus, tables, badges, sheets, toasts: `src/components/ui/macos-controls.css`
- Accent: systemIndigo `#5856d6` (dark `#7d7aff`); typography: SF Pro where available, Inter elsewhere.
