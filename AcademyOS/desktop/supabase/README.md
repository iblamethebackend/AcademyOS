# Supabase connection

## Workspace write permissions

New installs use `schema.sql`. On an existing database, deploy the workspace API that uses server-only writes, then apply `migrations/20261125154031_restrict_workspace_writes.sql` and run `verify.sql`. Confirm that `SUPABASE_SERVICE_ROLE_KEY` is available to the Next.js server before deploying. Authenticated owners keep row-scoped reads. Browser roles must have no INSERT, UPDATE, or DELETE access, including column grants. The server validates registration and updates and keeps owner and revision filters on saves. Invitation writes continue through the existing server-only functions.

Intended project: `gbmnaunmwczatheeqjil`.

The project uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in browser code. The server needs `SUPABASE_SERVICE_ROLE_KEY` for workspace mutations, invitations and signing setup files.

## Current verification status

- **2026-11-16 storage repair:** administrative project access is now available. The missing private `staff-task-submissions` bucket and owner-scoped INSERT/SELECT policies were created using `staff-task-storage.sql`. Remote inspection confirmed `public=false` and a 10 MB bucket limit; campus photos retain their separate 5 MB application limit. An end-to-end upload/download in the owner's signed-in session remains to be verified.
- The connection notes below describe the earlier initial setup and its limitations; they do not supersede this storage repair.
- Official `@supabase/supabase-js` 2.119.0 and `@supabase/ssr` 0.12.7 installed and pinned; registry archive integrity verified.
- Next.js production build and TypeScript checks pass.
- The project's HTTP gateway responds to an unauthenticated health request with the expected missing-key response.
- The connected Supabase account does **not** have permission to inspect this project. No schema changes have been made remotely.
- Public-key Auth settings requests could not be completed from this environment. Live signup, token refresh, password recovery and database isolation have not been verified against the target.
- `NEXT_PUBLIC_SUPABASE_ENABLED=false` preserves the working local preview until the schema and Auth configuration can be verified. Setting the flag alone does not create the database tables.

## Prepared integration

- Browser and per-request server clients; Next.js 16 proxy with Auth-server user verification, cookie refresh and private cache headers.
- Live owner signup, confirmation code / confirmation-link callback, password sign-in, recovery and reset screen.
- Server-side workspace routes with authenticated identity, same-origin mutation checks and an HttpOnly workspace selector cookie.
- Owner-scoped workspace configuration persistence with revision checks to detect concurrent updates. Failed saves remain visible and stop further writes until reload.
- Browser clients use the publishable key. Server routes verify the signed-in account before using the service role.

`schema.sql` creates `public.academyos_workspaces`, which stores school state in JSONB. `invitations.sql` links accepted staff invitations to workspace roster records. The owner manages school setup, and each accepted staff account gets the dashboard for its assigned role.

RLS lets signed-in owners read metadata for their own workspace. The workspace API handles creation and setup updates after verifying the signed-in account and confirmed email. It returns only setup data.

## Complete the live connection

1. Connect the Supabase account that owns this project. Alternatively, run `schema.sql` in this project's SQL editor.
2. Confirm email/password sign-in and email confirmation are configured in Supabase Auth.
3. Add `http://localhost:3000/auth/callback` to the Auth redirect URL allow list. Include the final deployment's callback when deploying. Keep URL allow lists restricted to intended origins.
4. Default confirmation-link emails work with `/auth/callback`. Code entry requires the confirmation email template to include the email token. A six-digit demo code is never accepted in live mode.
5. Verify the table, policies and grants with `verify.sql`, run Auth signup/confirmation/sign-in, then check two separate school owners cannot access each other's rows.
6. Run Supabase security advisors. Only after these pass, set `NEXT_PUBLIC_SUPABASE_ENABLED=true` and restart the local Next.js server.

Do not upload the Greenfield demo dataset automatically. A new live owner begins with a new, empty school configuration. Existing browser-local preview records remain local when switching modes.


Implementation references: [Supabase SSR clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Account signup verification

Apply `account-signup-rate.sql` and `account-signup-verification.sql` to the intended Supabase database. Enable new users and email confirmation in Supabase Auth. Set the email OTP length to 6, the minimum email resend interval to 30 seconds, and the email OTP expiry to 3600 seconds. If you use a different expiry, set `SIGNUP_EMAIL_OTP_EXPIRY_SECONDS` to the same value in the Next.js server environment. Configure the [confirmation template and callback allow list](email-templates/README.md#account-signup-verification).

Vercel supplies the IP used for signup rate limiting. In self-hosted production, configure your ingress to overwrite a dedicated header with one client IP, restrict access to the app to that ingress, and set `TRUSTED_SIGNUP_IP_HEADER` to the header name. Signup returns 503 when production cannot verify the client IP. The app allows up to five code attempts, five sends per hour per email, and 20 sends per hour per IP. Supabase applies its own limits to Auth requests.

Password signup creates an unconfirmed Auth user and sends one email. The user verifies on `/signup` or through the link in the email. A signup pending cookie resumes verification on refresh and does not grant access to a workspace.

For local development, connect Next.js to the loopback URL of a local Supabase CLI stack with Mailpit enabled. Apply both signup SQL files, allow `http://127.0.0.1:3000/auth/callback`, and configure `auth.email.template.confirmation` in the local Supabase config with the subject above and `content_path = "./supabase/email-templates/confirm-owner.html"`. Set `NEXT_PUBLIC_SUPABASE_ENABLED=true`, `NEXT_PUBLIC_ACCOUNT_SIGNUP_ENABLED=true`, and `NEXT_PUBLIC_SIGNUPS_PAUSED=false` in Next.js. Use the local Supabase project's URL and keys. Open Mailpit at `http://127.0.0.1:54324` to read the email. Signup on a localhost app blocks email delivery through hosted Supabase.

## Google sign-in for local development

1. In Google Auth Platform, configure the consent screen and create a **Web application** OAuth client. If the app is in Testing, add the Google accounts that will test sign-in. Use the Supabase Google provider’s callback URL as the authorized redirect URI in Google Cloud (`https://<project-ref>.supabase.co/auth/v1/callback` for a hosted project).
2. Set the client ID and secret in **Supabase → Authentication → Sign In / Providers → Google**. Add the exact local AcademyOS callback to Supabase’s Redirect URLs, such as `http://127.0.0.1:3000/auth/callback`. Google Cloud receives the Supabase callback and Supabase sends the browser back to the AcademyOS callback.
3. For a shared backend whose public signups are paused, disable **Allow new users to sign up** in Supabase before enabling Google. That setting also affects local clients connected to the same backend. Use a separate development project to test new-account creation.
4. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` alongside `NEXT_PUBLIC_SUPABASE_ENABLED=true` in the local `.env.local` and restart Next.js. Test with an existing account that belongs to an AcademyOS school.

[Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Redirect URL configuration](https://supabase.com/docs/guides/auth/redirect-urls)


## Schema applied by project owner

The project owner ran `schema.sql` successfully in the target SQL Editor. Live Supabase mode is now enabled in the local environment. The migration result was reported by the owner; direct remote schema/RLS verification is still pending.

This agent's execution environment returns `EACCES` for outbound Supabase requests, and the plugin connection is currently unavailable. Run the Next.js dev server from your own terminal to allow its server-side Supabase calls. Open `/api/connection` to inspect Auth reachability and anonymous table restrictions. A successful status check is a prerequisite to testing real signup, but does not replace a two-user RLS test.

Add `http://localhost:3000/auth/callback` to Supabase Auth redirect URLs before using confirmation and recovery links. The shared demo password is not accepted in live mode. Use the password you enter during real registration.

## Confirmation email delivery

A successful signup or resend response acknowledges the request; it does not prove inbox delivery. The registration page states this explicitly. Confirmation emails may contain a link only. Code entry works only when the confirmation template includes `{{ .Token }}`.

If no email arrives, inspect Authentication logs and the mail provider delivery logs. Check whether the address already has a confirmed account, in which case the owner should sign in. Verify custom SMTP configuration: Supabase's built-in mail service only delivers to project team addresses and is rate limited. Configure custom SMTP to send to other school owners. Do not disable email verification to work around delivery failures.

See [SMTP configuration](https://supabase.com/docs/guides/auth/auth-smtp) and [email templates](https://supabase.com/docs/guides/auth/auth-email-templates).

## Staff task attachments

The private `staff-task-submissions` bucket also stores school setup files. Run `staff-task-storage.sql` when provisioning a new project. Existing staff task objects retain their paths and data. The setup file endpoint issues individual signed upload tokens and download URLs for school logos, campus images, and school certificates. Saved setup files in the older path format remain accessible through that endpoint.

## Setup-only School Admin

1. Apply `invitations.sql` and the scoped teaching invitation migration before deploying their application changes.
2. Deploy the application with the setup-only workspace API and signed setup file endpoint.
3. Apply `migrations/20261125154031_restrict_workspace_writes.sql` if it has not already run. Then apply `migrations/20261125160536_school_admin_setup_only.sql` to restrict direct database reads to owner-scoped workspace metadata and remove the old Storage policies.
4. Run `verify.sql`. The authenticated role should be able to read workspace metadata only. Check that a School Admin can edit setup and see a saved logo or certificate, and that an invited Director or Teacher can still open their assigned dashboard.

The setup API preserves staff tasks and department records on save. Existing operational activity stays in storage. The setup console shows changes recorded through the setup flow after this update.

### Multiple workspace roles

In **People & invitations**, open **Manage roles** for a school owner or a teammate who has accepted an invitation. School Admin can add or remove Teacher and Director roles. Class and subject assignments are still managed in **Classes & rosters**. Accounts with more than one dashboard can switch from the account menu within that school.

Role assignments use the existing workspace JSONB field and require the setup-only database protections above. The server ties each assignment to the workspace roster entry and verified account. It checks the assignment on each protected route so changing or clearing the selected role cookie cannot grant access.

## Connected timetable and attendance

Apply `migrations/20261125164059_connected_timetable_attendance.sql` before deploying the timetable and attendance routes. It creates private timetable periods, attendance registers, and per-student attendance entries. Only the service role can access those tables and their write functions directly. The routes verify the school owner or the teacher's current membership and matching class and subject assignment.

School Admin creates dated periods under **Academics → Timetable**. The teacher opens a period from **My day**, **Timetable**, or **Attendance**. A saved draft locks changes to the period. The teacher can update the draft and then finalize the register. Finalized registers cannot be changed through these routes. Offline edits are kept in the open tab until the teacher reconnects and saves.

Recurring schedules, attendance corrections, and offline synchronization are outside this release.

### Period substitutions

Apply `migrations/20261125173104_period_substitutions.sql` after the connected timetable migration and before deploying the substitution routes. An accepted **Front office** account can assign or remove cover under **Staff → Substitutions**. A substitute must have active Teacher access in the same school. Directors can review the day's coverage from their own dashboard.

Cover assigns one dated period. The substitute can record attendance for that period. Class and subject assignments stay as configured, and the original teacher's timetable slot stays reserved. The database blocks conflicting periods and prevents changing the cover once attendance has been saved.

This release assigns cover directly through the front office. Teacher acceptance, notifications, and Vice Principal overrides are still pending.

## Connected homework

Apply `migrations/20261125232022_connected_homework.sql` before deploying the homework routes. It creates service-role-only tables for homework and per-student reviews. The server checks the verified teacher's school membership, authorship, and the current class and subject assignment on each request.

Under **Teacher → Homework**, select a class and subject, save a draft, then publish it. Publishing fixes the assignment details and opens the student work register. Teachers can record handed-in work, whole-point scores, and private feedback for students on the current roster. Closing homework still allows grading work already collected. Student uploads and access through parent or student accounts are pending.

## Connected gradebook

Apply `migrations/20261125233746_connected_gradebook.sql` before deploying the gradebook routes. It creates private marks windows and per-student entries accessed through the server only.

In the Director workspace, open **School work → Marks windows** to schedule entry dates for a verified teacher's current class and subject assignment. Both dates are inclusive in the school's time zone. The Director can see completion totals and close entry early. The teacher opens **Teaching & learning → Gradebook** to save a draft or submit the complete roster. Missing entries stay separate from zero scores, absences and exemptions. Submission locks the sheet and preserves the submitted count. Corrections, approval, and result publication are separate workflows that are still pending.

## Director Today

Apply `migrations/20261125235318_director_today.sql` after the timetable, attendance, substitutions, homework and gradebook migrations. It adds service-role-only reporting functions and a private log for viewing named absences.

The Director workspace updates during the school day and can be filtered by campus. Its student totals use each student's latest finalized period mark and count late students as on site. Periods that have ended without a finalized register appear in **Needs attention**. A Director can open recorded absences for a finalized period and view the matching students on the current class roster. Each opening is logged with the Director account, period and time.

## Connected family portals

Apply `migrations/20261126001046_connected_family_portals.sql` after the timetable, attendance, substitutions and homework migrations. It creates private portal links, records school approval and account acceptance, and stores school notices.

School Admin opens **People & invitations → Students → Family access**, selects the student record, approves the parent, guardian or student email, and shares the **Family portal** link. Families sign in with the approved verified email or choose **Family** when signing up. The signed-in person accepts each link separately. Guardians with several approved children can switch between them. School Admin can revoke a link and enable each portal in **School appearance & settings**. Direct student access defaults to Class 6 and supports a school-set minimum from Class 1 to Class 12.

Directors can publish or withdraw school-wide notices under **Family notices**. The portal shows only the selected student's finalized attendance, their current class timetable, published homework and school notices. Homework uploads, marks publication and email delivery for family invitations are still pending.

## Connected admissions

Apply `migrations/20261126004114_connected_admissions.sql` before deploying admissions. It creates private applications, a stage history and a transaction that enrolls a student in an existing section.

Active **Admissions** and **Front office** staff can log enquiries, set follow-up dates, advance or withdraw applications, and enroll students after recording a verified external Finance receipt reference. Directors see aggregate counts only. Enrollment requires a unique school admission number and a section for the requested grade. It updates the existing student roster atomically.

Integrated collection, document checklists, seat targets, and automatic family access are pending. Schools can approve family access separately from the student roster.

## Connected fee ledger

Apply `migrations/20261126004744_connected_fees.sql` after the family portals migration and before deploying the fee ledger. Finance staff can issue individual INR charges, record cash, bank or UPI payments received elsewhere, and reverse a recorded receipt with a reason. A reversal restores the ledger balance and preserves the original receipt.

Directors see school-wide collection and outstanding totals. Verified guardians can see statements and recorded receipts for each linked child. Student accounts have no fee access. Online checkout, webhooks, refunds, fee plans and concessions are pending.

## Teaching assignments on invitations

After applying `invitations.sql`, apply `migrations/20261125154758_scoped_teacher_invitations.sql` before deploying the teacher invite form. It adds a service-role-only function that saves the teacher's assignments with the pending invitation in a single transaction. Existing invitations keep using the current function when no assignments are selected. After the invitation is accepted, the teacher's existing **My classes** page reads their class and subject assignments.
