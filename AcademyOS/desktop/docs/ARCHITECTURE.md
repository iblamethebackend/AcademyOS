# AcademyOS desktop: target architecture

Status: **planned**. The restructure has not been executed yet. Tooling lives in `scripts/refactor/`:

| File | Purpose |
| --- | --- |
| `graph.mjs` | Import graph built with the TypeScript compiler API. Covers static, `export from`, `import()`, `require`, `import('x').T`, CSS `@import` and `src/…` path strings. Writes `out/graph.json` (importers, routes per file, dead files, unused exports). |
| `build-move-map.mjs` | Applies the explicit rules (overrides > folder trees > file-stem prefixes) to every non-route file and writes `move-map.json`. It fails on unmatched files and on target collisions. |
| `move-map.json` | The exhaustive old → new mapping, grouped by domain. Each ambiguous entry has a `reason`, and dead files have `status: "dead"`. |
| `apply-moves.mjs` | Codemod. Dry run by default; `--apply` runs `git mv` and rewrites the imports. See "Running the restructure". |

## 1. Layout

```
src/
  app/**                      routes only: page/layout/route/loading/error + route-private CSS
  proxy.ts                    Next.js proxy (must stay here)
  features/<domain>/
    components/               client/server React for this domain (+ co-located <component>.css)
    hooks/                    domain hooks (use-*.ts)
    lib/                      isomorphic domain logic: types, validation, pure helpers (no server-only imports)
    server/                   server-only: Supabase queries, PDF/CSV builders, access checks ('server-only' first line)
    api/                      (phase 4) route-handler implementations that app/api/**/route.ts re-exports
    styles/                   domain stylesheets shared by several components of the domain
  shared/
    ui/                       design system: primitives.tsx (ex components/ui.tsx), shells, pagination, icons, motion/
    lib/                      framework-agnostic utils (cn, csv, motion tokens, phone, timezones, change-feed, supabase/{browser,config})
    hooks/                    cross-domain hooks (use-academic-resource, change-feed-provider)
    styles/                   global sheets (workspace-design, workspace-patterns, macos-controls, department-surface…)
  server/                     server-only infrastructure, never imported by client components
    supabase/                 server + service-role clients, database error mapping
    auth/                     verified session, Clerk session bridge, account access, session activity
    tenancy/                  tenant/academic scope (academic-scope.ts), staff membership, family access
    http/                     same-origin guard, shared route factories
    documents/                print-document + fonts/ (PDF output)
```

### Domains (`src/features/*`)

| Domain | Contents |
| --- | --- |
| `account` | auth/entry/registration, Clerk screens, sign-in, signup verification, demo session, session activity UI, pending signup |
| `admin` | platform admin (already in place, owned by the admin work stream) |
| `admissions` | enquiries board, offers (+PDF), appointments, seat matrix, conversion, sibling priority, ID cards, family onboarding |
| `alumni` | outreach and mentoring (its own staff department and `/api/staff/alumni`) |
| `academics` | timetable, attendance loop, gradebook, homework, lesson planner, school calendar, permission slips, student leave |
| `arts` | performing arts assets, ensembles, performances, rehearsals, participation |
| `canteen`, `hostel`, `library`, `labs`, `sports`, `transport`, `store` (uniform/book), `facilities`, `it`, `medical`, `counselling` (incl. safeguarding/wellbeing), `custom-department` | one per department |
| `communications` | notices, notice approvals, approvals inbox/routing, parent–teacher messaging/meetings, message translation |
| `exams` | exam datesheets, report cards |
| `finance` | fee ledger, fee responses, Razorpay test |
| `front-office` | visitors, mail register, authorised pickup, certificates, period substitutions/cover |
| `hr` | payroll (+export/payslip PDF), payouts, recruitment, onboarding, probation, appraisals, exits, documents, staff attendance |
| `people` | roster, invitations, roles (`workspace-roles`), directory, member photos, student register/identifiers, staff activity |
| `school-setup` | setup store/model, workspace shell/navigation, campuses, classes, departments, academic year, branding/logo, overview, achievements, houses |
| `family-portal` | family shell, family-facing screens, family portal configuration |
| `teacher`, `director`, `staff-shell` | audience shells and their screens (role dashboards, role switcher, staff task inbox) |
| `site` | landing, marketing pages, campus 3D explorer, pricing, demo/pre-registration inquiry |

**Placement rules** (encoded in `build-move-map.mjs`):
1. *Domain first.* Domain logic (`lib`, `server`) always goes to the domain, whichever audience calls it.
2. *Audience screens.* A screen whose name and only consumers belong to one audience (`family-*`, `teacher-*`, `director-*`) lives in that audience feature. Example: `family-transport.tsx` goes to `family-portal`, while `lib/transport.ts` stays in `transport`.
3. *Real usage over names.* Example: `performing-arts-assets.css` is imported by 35 components in 14 domains, so it becomes `shared/styles/department-surface.css`. `transport-pagination.tsx` has 11 importers in 6 domains, so it becomes `shared/ui/pagination.tsx`.
4. *Server vs lib.* Everything in `lib/supabase/*`, and any `lib/*` that imports `server-only`, goes to `server/`. Everything else goes to `lib/`.
5. Basenames are kept. Only five renames are made, and each one has a reason in the map: `ui.tsx→primitives.tsx`, `supabase/workspace.ts→cloud-workspace.ts`, `supabase/academic-timetable.ts→server/tenancy/academic-scope.ts`, `transport-pagination→pagination`, `performing-arts-assets.css→department-surface.css`. Prefix stripping (`hr/components/hr-payroll.tsx → payroll.tsx`) is a later, separate commit.

## 2. Conventions

**Server/client boundaries**
- Every file in `src/server/**` and `features/*/server/**` starts with `import 'server-only';`. Today 46 files do this, and all of them map into `server/` folders.
- Client components never import from `server/`. Route handlers and server components may import anything.
- `features/*/lib/**` must be safe in both environments. This means no `next/headers`, no service-role client, and no Node built-ins.
- `'use client'` goes on the smallest leaf that needs it. Pages stay server components and pass data down. The owner workspace layout snapshot is the pattern to copy.

**Dependency direction**: `app → features → shared`. `features/*/server → server/*`. `shared` imports nothing from `features` or `server`.
- Cross-feature imports are allowed only into another feature's `lib/` (types and pure helpers), or `server/` when called from server code. Importing another feature's `components/` is only allowed for explicitly reusable widgets, and those should graduate to `shared/ui`.
- Known violation to fix in phase 3: `people/lib/workspace-roles.ts` and `school-setup/lib/model.ts` import every department's role constant (hostel, canteen, medical…). As a result, the department libs end up in the module graph of every API route. Phase 3 moves the department role constants into one `people/lib/role-registry.ts` that does not import any department code.

**Barrels**: do not use `index.ts` barrels that re-export a whole feature. They defeat tree-shaking across the server/client boundary and pull server code into client bundles. If a feature needs a public surface, add `features/<d>/index.ts` with **types only** (`export type {…}`). Import modules by their full path (`@/features/hr/lib/hr-payroll`).

**Import aliases**: `@/*` → `./src/*` already covers `@/features/*`, `@/shared/*` and `@/server/*`, so `tsconfig.json` needs no change. Use `./x` for siblings in the same folder and `@/…` for everything else, with no `../` chains. CSS `@import` stays relative.

**CSS co-location**:
- A component's stylesheet sits next to it (`components/x.tsx` + `components/x.css`).
- A stylesheet shared within a domain goes in `features/<d>/styles/`.
- Global sheets go in `shared/styles/` and are imported only from `app/layout.tsx` or a route layout.
- Route-specific sheets stay in `src/app/**`.

**Naming**: kebab-case files. Component files are named after the screen (`hr-payroll.tsx`), hooks use `use-*.ts`, server modules use the noun (`gradebook.ts`), and PDF/CSV builders use `*-pdf.ts`/`*-export.ts`.

**Route handlers (phase 4)**: `app/api/**/route.ts` becomes `export {GET, POST} from '@/features/<d>/api/<name>'`. Shared reply helpers (`noStore()`, `failure()`, `isUuid()`) go in `server/http/`. See REDUNDANCY.md items 1–3.

**Tests and scripts**:
- Browser/E2E review scripts stay in `scripts/*-review.{cjs,mjs}` and `scripts/qa/`.
- Unit tests, once added, sit next to their module as `*.test.ts`.
- Refactor tooling is in `scripts/refactor/`. Seed and perf scripts are in `scripts/seed/` and `scripts/perf/`.
- The codemod rewrites the `src/…` paths the review scripts read (38 files).

## 3. Running the restructure

```
node scripts/refactor/graph.mjs                      # refresh graph + dead/unused report
node scripts/refactor/build-move-map.mjs             # regenerate move-map.json (fails on new unmapped files)
node scripts/refactor/apply-moves.mjs                # dry run: counts, sample rewrites, warnings
node scripts/refactor/apply-moves.mjs --apply [--domains shared/ui,shared/lib] [--skip-dead]
npx tsc --noEmit
```

What `--apply` does:
1. `git mv -k` for every move (a plain rename for untracked files or outside git).
2. Rewrites the specifiers and the `src/…` path strings, including `next.config.ts` `outputFileTracingIncludes`, the `scripts/prepare-message-translation.cjs` JSON path, and the `process.cwd()` font paths.
3. Updates the `components.json` shadcn aliases.
4. Deletes the folders the moves emptied.
5. Re-resolves every import and exits non-zero if new unresolved specifiers appear.

**Verified on a snapshot** taken in `%TEMP%\aos-refactor-test`, outside the repo, with `node_modules` linked by junction:
- 580 moves and 589 files rewritten (2,665 specifiers, 84 path strings).
- `tsc --noEmit`: 0 errors before, 0 errors after.
- The dead-file set is identical before and after, and no new unresolved imports appeared.
- In a throwaway git repo, git recorded all 580 moves as renames (R), with balanced insertions and deletions (2756/2756).

### Recommended execution order
1. **Freeze**: merge or park the five in-flight branches first. The map is regenerated from the tree, so files added since then fail loudly instead of being skipped.
2. **Delete the dead files** (REDUNDANCY.md §A) in a separate commit, then run `tsc`.
3. **Move infrastructure**: `--domains shared/ui,shared/lib,shared/hooks,shared/styles,server/supabase,server/auth,server/tenancy,server/http,server/documents`. These files are the hubs, so this touches the most importers. Run `tsc` and smoke-test `npm run dev` on login, workspace, staff, teacher, family and director.
4. **Move features** in batches: account+site, school-setup+people, then the departments. Use one commit per batch so `git log --follow` stays clean.
5. **Phase 3, consolidation** (REDUNDANCY.md §B): extract shared helpers, merge pagination, break the role-registry cycle.
6. **Phase 4**: thin out `app/api/**/route.ts` into `features/*/api`.
7. Run `next build` once on CI or a machine with enough memory. `outputFileTracingIncludes` for the PDF fonts must be checked in the build trace.

### Risks
- **Concurrent edits.** Another agent's branch that still imports `@/lib/...` will break after the merge. Fix: rerun `apply-moves.mjs` on that branch, because the old→new map is deterministic.
- **Runtime-only paths.** The fonts are read through `process.cwd()` and the translation assets are read by a prebuild script. Both are rewritten, but they only fail at runtime: test a payslip PDF, an offer PDF and the message translation.
- **CSS order.** Global CSS import order is unchanged, because only paths change. Still do a visual pass on the shells.
- **Windows case-insensitivity.** The map is checked for case-insensitive collisions, and the resolver flags case-mismatched imports.
- **`.next` caches** reference old paths. Delete `.next*` after applying.
