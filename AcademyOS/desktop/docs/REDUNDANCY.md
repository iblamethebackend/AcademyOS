# Redundancy and dead code to remove during the restructure

Evidence comes from `node scripts/refactor/graph.mjs` (writes `scripts/refactor/out/graph.json`) plus targeted greps. The snapshot was taken on 2026-12-05 on branch `platform/admin-security-performance`. Paths below are the **current** paths; the matching new paths are in `scripts/refactor/move-map.json`.

How "dead" is defined: the file cannot be reached from any Next.js entry (`src/app/**/{page,layout,route,loading,error,not-found,global-error}`, `src/proxy.ts`). Every import kind counts as a reference: static, dynamic, type-only, CSS `@import`. So do `src/…` path strings in `src/`, `scripts/` and `next.config.ts`.

## A. Dead files: safe to delete (verified by the graph)

| File | Notes |
| --- | --- |
| `src/components/dashboard.tsx` | Legacy demo dashboard; no importers (`/dashboard` renders `account-home.tsx`) |
| `src/lib/dashboard-data.ts` | Only imported by `dashboard.tsx` |
| `src/app/dashboard/dashboard.css` | Not imported anywhere |
| `src/components/shell.tsx` | Legacy setup shell, no importers |
| `src/components/setup-screen.tsx` | Only imported by dead `shell.tsx` |
| `src/components/signup-choice.tsx` | No importers (replaced by Clerk signup) |
| `src/components/staff-activity-overview.tsx` | No importers (superseded by `workspace-staff-activity.tsx`) |
| `src/components/glass-ribbon.tsx` | Old landing-theme remnant, no importers |
| `src/components/ui/cylinder-carousel.tsx` + `.css` | Imported UI-kit component, never used |
| `src/components/ui/liquid-button.tsx` + `.css` | Imported UI-kit component, never used |
| `src/components/ui/text-effect.tsx` | motion-primitives component, never used |
| `src/app/login/auth-theme.css` | Not imported (login uses `login.css`) |

That is 14 files. Delete them in one commit before the moves (`apply-moves.mjs --skip-dead` also skips them), then run `npx tsc --noEmit`.

**Do not delete**, even though the graph reports them as unreachable:
- `src/lib/fonts/NotoSansDevanagari-OFL.txt`: the font licence has to ship with the font.
- `src/features/admin/server/tenant-access.ts`, `src/features/admin/components/tenant-gate.tsx` and `src/lib/supabase/owner-workspace.ts`: these are in-progress work by the other agents and are not wired up yet.

## B. Consolidation plan (top items first)

| # | Duplication | Evidence | Survivor | Call-site change |
| --- | --- | --- | --- | --- |
| 1 | UUID guard `uuid` / `isId` / `isUuid` = `typeof v==='string' && workspaceIdPattern.test(v)` | 51 `uuid`, 13 `isId`, 6 `isUuid` copies; 141 files call `workspaceIdPattern.test` | new `shared/lib/ids.ts` exporting `workspaceIdPattern` and `isUuid` | Delete the local copies and import `isUuid`. Re-export `workspaceIdPattern` from `workspace-roles.ts` for one release, then remove it. **This also stops 140 route modules from pulling in `workspace-roles` → every department lib.** |
| 2 | Route error mapper `function failure(error)` (42501→unavailable, 40001→409, storage-missing→503) | 25 API routes | `server/http/failure.ts`: `routeFailure(error, {label, storageMissing?})` | Each route keeps only its user-facing label |
| 3 | `reply = NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})` and `academicReply` | 22 routes inline `private, no-store`; `academicReply` lives in `supabase/academic-timetable.ts` | `server/http/reply.ts` (`noStore(body, status)`) | Replace the local `reply` with `academicReply`, then move `academicReply` out of the timetable module |
| 4 | Generic date validator living in a domain file: `validTaskDate` / `schoolDate` in `lib/staff-tasks.ts` | 67 importers of `validTaskDate`, most unrelated to tasks | `shared/lib/dates.ts` | Codemod import swap. This removes the staff-tasks → model → every-department edge from department routes |
| 5 | Pagination components: `TransportPagination`, `SportsPagination` (defined inside `sports-pe.tsx`, imported by 21 components), `NoticeArchivePagination` | 3 near-identical pagers | `shared/ui/pagination.tsx` (moved from `transport-pagination.tsx`), renamed `Pagination` | Remove `SportsPagination` from `sports-pe.tsx`. This also stops HR/IT/facilities screens importing the sports screen module. `notice-archive-pagination.tsx` becomes a thin wrapper or is deleted |
| 6 | Date display: `dateLabel` (teacher model, 74 imports), local `dateText` ×4, `formatDate` ×3, `timeLabel`, `dateTime`, ad-hoc `new Intl.DateTimeFormat('en-IN'…)` in 44 files | many formatter instances | `shared/lib/dates.ts` (`dateLabel`, `dateTimeLabel(tz)`, `timeLabel`) with memoised formatters | `lib/teacher/model.ts` re-exports `dateLabel` for one release |
| 7 | INR money formatting: `money`, `currency`, `rupees`, `inr`, `formatINR` | 17 files create `Intl.NumberFormat('en-IN'…)`; 8 local helpers | `shared/lib/money.ts` (`formatPaise(p, {decimals})`) | finance, hr, store, canteen and admin screens |
| 8 | CSV building: `lib/csv.ts`, plus local `csv` in `hr-payroll.tsx`, `medical-camp-consent-register.tsx`, `role-dashboard/work-panel.tsx` and 5 consent-register export routes; `parseCSV` in `lib/imports.ts` is never imported | 9 copies | `shared/lib/csv.ts` (moved) | Use `csvRow`/`csvDocument` from it. The 4 nested `export-history/downloads/**` routes share one `server` helper |
| 9 | Initials avatars | 11 copies of `name.split(/\s+/).slice(0,2).map(w=>w[0])…` | `shared/lib/text.ts` `initials(name)` | profile, roster, teacher avatar, admin |
| 10 | Client fetch boilerplate outside `use-academic-resource` | 18 components still do `useEffect(() => fetch('/api/…'))` by hand | `shared/hooks/use-academic-resource.ts` | Convert them. This also gives those screens change-feed invalidation |
| 11 | Department role registry cycle: `lib/model.ts` and `lib/workspace-roles.ts` import hostel, canteen, medical, transport and other libs just for role constants | 14 department libs reachable from ~100 routes | `features/people/lib/role-registry.ts` (constants only) | Department libs import the registry instead of the reverse |
| 12 | `lib/supabase/academic-timetable.ts` mixes tenant scope (`academicScope`, `academicReply`, `academicDatabaseError`: ~150 importers) with period reads | 1 file, 2 jobs | Scope helpers → `server/tenancy/academic-scope.ts` (the planned move); `readPeriods`, `periodView`, `assignedPeriod` → `features/academics/server/periods.ts` | Split right after the move |
| 13 | Repeated CSS blocks | 67 identical declaration bodies (≥4 declarations) duplicated 124 times across 132 sheets. Top offenders: the flex action row (17 copies), the reset `fieldset` (8+4), visually-hidden `sr-only` (6+4 in two variants) | `shared/styles/workspace-patterns.css` utilities: `.app-actions`, `.app-fieldset`, `.app-sr-only` (already exists) | Replace the selector lists with the shared class names |
| 14 | `shared/styles/department-surface.css` (ex `performing-arts-assets.css`) acts as the de-facto department table/record sheet for 35 components, overlapping `components/ui/workspace-design.css` / `workspace-patterns.css` | overlapping rules | Merge into `workspace-patterns.css` once the department screens use `workspace-surface` | — |
| 15 | Never-imported exports | 93 files export 189 symbols nobody imports (`out/graph.json` → `unusedExports`), e.g. `ThemeToggle`, `WorkspaceNavigation`/`WorkspaceSectionNavigation`/`SidebarProfileButton`, `StatTile`, `SiteError`/`SiteLoading`, `Breadcrumbs`, `parseCSV`, `saveCampus`, `selectCloudWorkspace`, `readLessonDraft`, `canTeachPeriod`, `emptyAttendance`/`addAttendance`, `registeredSchools`/`SETUP_KEY`/`REGISTERED_SCHOOLS_KEY` | — | Drop the `export` keyword, or delete the symbol if it isn't used locally. Most of the list is exported types, which are harmless; prioritise the value exports |

Smaller items:
- Three sign-in visual systems overlap: `components/ui/sign-in.css`, `account-signup-mac.css` and `account-signup.css`, plus the theme-pending/entry-theme sheets. Pick `mac-entry` as the single entry window and fold the other two in.
- `teacher/teacher-ui.tsx` (`TeacherPanel`, `TeacherEmpty`, `TeacherDialog`, …) duplicates `shared/ui/primitives.tsx` (`Modal`, `Empty`, `Badge`). Staff screens import it 19 times, so promote the teacher variants into `shared/ui` and delete the duplicates.
- `clerk-*` files are intentionally kept, but `clerk-preview.ts` and `retired-preview-accounts.ts` / `preview-account-cleanup.tsx` are preview-era code. Re-check them after the preview accounts are retired.

## C. Order
1. Delete the §A files (one commit).
2. Run the moves (ARCHITECTURE.md §3).
3. Items 1–4 and 11: mechanical import swaps that cut the largest import fan-in.
4. Items 5–10.
5. CSS items 13–14, with a visual check per shell.
6. Unused exports (item 15). Run `node scripts/refactor/graph.mjs` after each step; the dead and unused lists must only shrink.
