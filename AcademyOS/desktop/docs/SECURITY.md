# AcademyOS security: tenant isolation

AcademyOS is multi-tenant. Every school is one `academyos_workspaces` row; about 190 `academyos_*` tables hang off it by
`workspace_id`. This document records how one school is kept out of another school's dashboards and data, the audit done
in December 2026, what was fixed, and how to re-verify it.

## How isolation works

**Identity.** Supabase Auth issues the session (cookies set by `/api/account/entry`). Clerk is disabled. `src/proxy.ts`
refreshes the session, enforces the three-day inactivity sign-out (`academyos_check_session_activity`) and redirects
signed-out visitors away from dashboard paths.

**Membership is always re-derived on the server.** No route trusts a school id from the client on its own:

| Caller | Where the school comes from | Helper |
|---|---|---|
| School owner | `academyos_workspaces.owner_id = auth user` | `academicScope(ws,'owner')`, `/api/workspace`, `/api/workspace/files`, `/api/workspace/roles` |
| Staff (all departments, teacher, director, principal) | accepted `academyos_invitations` row for this user **and** a matching active roster member in that school's configuration, with the required role | `staffMembership` / `staffAccount` (`src/lib/supabase/staff.ts`), `academicScope(ws, role)` (`src/lib/supabase/academic-timetable.ts`) |
| Guardian / student | accepted, unrevoked `academyos_family_links` row whose email equals the verified account email and whose `user_id` is the caller | `readFamilyLinks` (`src/lib/supabase/family-access.ts`) |
| Platform admin | active `academyos_platform_admins` row bound to the verified account | `adminApi` / `requireAdminPage` (`src/features/admin/server/auth.ts`) |

`workspaceId` query/body values, the `academyos-workspace` / `academyos-staff-workspace` / `academyos-workspace-role` /
`academyos-staff-view` cookies and `?school=<slug>` only *select among* schools the caller already belongs to. A forged
value resolves to "no membership" and the request gets 401/403/404.

**Records are scoped twice.** After the route has the verified `workspaceId`, it calls a service-role RPC with
`p_workspace`. Every RPC that takes a record id locks or reads that record with `workspace_id = p_workspace`
(`select … for update`) before changing it, child tables use composite `(workspace_id, …)` foreign keys, and campus-scoped
modules intersect with `academyos_approval_campuses(config, member)`. A static scan of all 415 public functions found no
statement that uses a client-supplied id without a workspace predicate (or a parent row already loaded with one).

**The database is not reachable from the browser.** All `academyos_*` tables have RLS enabled and no grants to `anon` or
`authenticated`, except:

- `academyos_workspaces`: `authenticated` may `SELECT id, owner_id, slug, school_name, revision, created_at, updated_at`
  of rows it owns (policy `owner_read`); the `configuration` column is not granted.
- `academyos_invite_review_requests`: owners read review requests for their own school (policy, column grants).
- `academyos_timezone_names`: public reference list of IANA zone names.
- `academyos_can_receive_transport_incidents(text)`: the Realtime `realtime.messages` policy gate. It returns true only
  when the caller is a Director/Principal of the school (and campus) named in the topic.

Every other function is `EXECUTE`-able by `service_role` only. All 150+ `SECURITY DEFINER` functions set
`search_path = ''`. Views (`academyos_visible_family_links`, `academyos_hr_payroll_payout_history`) are
`security_invoker` and have no client grants.

**Storage.** Buckets `staff-task-submissions` and `teacher-profile-photos` are private and have no `storage.objects`
policies, so the Storage API refuses every client read, list and upload. The server issues short-lived signed URLs only
for paths it has checked: `<workspaceId>/<folder>/<uuid>.<ext>` that are recorded in the caller's own school setup
(`hasSetupFile`, `memberPhotoObjectPath`, `schoolLogoObjectPath`) or `<userId>/<uuid>.<ext>` for the caller's own
profile photo (`teacherPhotoPath`). Upload URLs are always minted under the verified school's folder.

**CSRF.** Mutating routes require `Origin` to equal the request host (`isSameOrigin`), auth cookies are `SameSite=Lax`
and bodies must be JSON.

## Audit (December 2026)

Scope: all 162 route handlers under `src/app/api/**` (plus the new `/api/admin/**` and `/api/workspace/changes`), the
server components and layouts that read data (`/staff`, `/staff/department`, `/director`, `/teacher`, `/workspace`,
`/family`, `/dashboard`), `src/proxy.ts`, and the DEV database catalog (tables, RLS, grants, default privileges,
functions, views, sequences, storage buckets and policies, Realtime policies).

### Findings

| ID | Severity | Location | Finding | Fix |
|---|---|---|---|---|
| DB-1 | Medium | `public` schema default privileges | Supabase's default ACL grants `ALL` on every **new** table, sequence and function in `public` to `anon` and `authenticated`, and Postgres grants `EXECUTE` on new functions to `PUBLIC`. Isolation depended on every migration remembering to revoke. It had already been missed once during this work (the platform audit-log identity sequence). One missed revoke on a table or `SECURITY DEFINER` RPC would expose it to every signed-in user of every school, or to anonymous callers. | Migration `20261206030000_tenant_isolation_hardening.sql`: revoke the default grants for objects created by `postgres` in `public`, revoke `EXECUTE … FROM PUBLIC` by default (with the existing `extensions` behaviour kept explicitly), and sweep any function or relation that still had a client grant. |
| DB-2 | Low | Sequences `academyos_counselling_audit_id_seq`, `academyos_director_attendance_views_id_seq`, `academyos_platform_audit_log_id_seq` | `anon`/`authenticated` had `USAGE, SELECT, UPDATE` (inherited from the default ACL). It does not leak data, but lets any caller burn ids. | Same migration: revoke from client roles on all `public` sequences. |
| DB-3 | Low | `public._academyos_seed_applied` (migration bookkeeping) | The only public table without RLS. It had no client grants, so it was not readable. | RLS enabled in the migration and in `scripts/seed/apply-schema.mjs` for fresh projects. |
| APP-1 | Low | `POST /api/staff/counselling`, `/api/staff/counselling/career-guidance`, `/api/teacher/counselling-referrals` | No explicit same-origin check. The JSON content-type requirement and `SameSite=Lax` cookies already blocked cross-site form posts, but these were the only staff mutations without it. | `isSameOrigin` added, as on every other mutation. |
| APP-2 | Low | `PATCH /api/workspace` (new platform lifecycle check) | The suspended/cancelled/trial-expired check ran on the raw `academyos-workspace` cookie *before* the ownership check, so any signed-in user who knew another school's UUID could learn that school's billing lifecycle state from the error. | The early check now runs only for a school the caller owns; the owner-verified plan/lifecycle check later in the handler is unchanged. |
| APP-3 | Low | `src/proxy.ts` matcher | The new platform console (`/admin/**`, `/api/admin/**`), the most privileged surface, was outside the proxy, so the three-day inactivity sign-out did not apply there (pages and APIs still required a verified platform-admin account). | Both paths added to the proxy matcher. |

Reviewed and found sound (no change needed):

- **Tenant scoping of `workspaceId`**: every staff/teacher/director route calls `academicScope` (or `staffMembership`,
  `certificateScope`, `staffReports`) with the client's id, which re-checks accepted invitation + active roster member + role.
  Owner routes add `.eq('owner_id', user.id)`.
- **IDOR**: direct table reads in routes (`report-cards`, `certificates`, `admissions`, `homework`, `gradebook`,
  `attendance`, `family-access`) all filter by the verified `workspace_id` or by a parent row already loaded with it.
- **Campus scoping**: campus-scoped RPCs intersect with `academyos_approval_campuses`; dashboards use `staffCampuses`.
- **Cookie tampering**: selector cookies are httpOnly and only ever passed to `staffMembership` / owner queries that
  re-check membership; a forged school id falls back to "no access".
- **`user_metadata`** (writable by the user through the public Auth API) is only used for display name, phone, bio and
  the user's own photo path (prefix-checked against the user id). Authorization never reads it.
- **Invite codes**: 24 random digits, SHA-256 hashed at rest, per-IP lookup gate (`academyos_invite_gate`) and
  per-account lockout in `academyos_redeem_invite`; a code redeemed by a different email becomes an owner review request
  rather than access. Email-link invitations are bound to the invited address.
- **Family links**: only links whose email matches the verified account; pending links expose no student data.
- **Error messages**: "not a member", "does not exist" and "wrong school" return the same text and status, so ids and
  slugs cannot be enumerated across schools. Database errors are mapped to generic messages.
- **Razorpay test webhook**: HMAC-SHA256 signature over the raw body with `timingSafeEqual`, size limit, test-only.
- **New code from the parallel work streams**: `/api/workspace/changes` resolves the school from verified membership
  and returns table names only; the `server.ts` user cache is only reused for a request the proxy stamped with an
  HMAC (service-key) proof over the exact session cookies, and the proxy strips any client-sent proof header; platform
  admin tables and functions are service-role only and every `/api/admin/**` route goes through `adminApi`.

Residual notes (accepted):

- Write RPCs called with the service role trust the route for the actor's role (they verify the record's school, not
  the actor). Only `service_role` can execute them, so this is defense in depth rather than a gap.
- A client-chosen record id that collides with another school's existing id makes a create fail with "changed" instead of
  succeeding; that only reveals that some school used that random UUID.
- The change-feed membership cache and the platform-admin session lookup can keep a revoked member's access to
  *table names only* (change feed) for up to 60 seconds.

## Verifying

```
set -a; . ./.env.staged; set +a
node scripts/seed/seed-test-users.mjs        # once: QA Test School (28 accounts)
node scripts/seed/seed-rival-tenant.mjs      # QA Rival School (9 accounts) + stable target records in both schools
BASE_URL=http://127.0.0.1:3011 node scripts/qa/tenant-isolation-check.mjs both
```

`tenant-isolation-check.mjs` signs in as owner, director, teacher, finance, admissions, library, medical, counsellor and
parent in each school, then for both directions:

1. calls every `/api/**` handler (all methods) with the other school's `workspaceId` / family link / slug and realistic
   parameters, plus the same call anonymously and a positive control against the caller's own school;
2. IDOR probes: own `workspaceId` with the other school's fee charge, library book and copy, admission, medical visit,
   counselling session and referral, guardian link, setup file path, member roles, directory, change feed; writes are
   verified by reading the victim's data back;
3. loads every dashboard page with forged selector cookies pointing at the other school;
4. PostgREST with the user's JWT and the publishable key: `select` on every table, writes on sensitive tables, every RPC
   with arguments, and GraphQL;
5. Storage: bucket listing, object listing, reads (default, authenticated, public), signed URLs, uploads, overwrites and
   deletes against probe objects in the other school's folder.

Any response that contains the other school's data (school, student and staff names, admission numbers, the seeded
record titles, its e-mail domain) or a 2xx on a cross-tenant write is a failure. Results go to
`test-results/tenant-isolation/report.md`.

## Rules for new code

- Resolve the school with `academicScope` / `staffMembership` / `readFamilyLinks` / owner check before touching data;
  never use a client `workspaceId` directly.
- In SQL, load every client-supplied record id with `workspace_id = p_workspace` (and campus where relevant) before using
  it; prefer composite `(workspace_id, id)` foreign keys.
- New tables: `enable row level security`; grant only to `service_role`. New functions: `security definer` only when
  needed, always `set search_path = ''`, and `grant execute … to service_role` only. The default privileges now enforce the
  private default; the isolation check fails if a table or RPC becomes reachable with a user JWT.
- Storage paths: `<workspaceId>/…` or `<userId>/…`, minted on the server after the membership check.
- Mutations: `isSameOrigin(request)` first.
