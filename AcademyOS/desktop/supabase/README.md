# Supabase connection

## Workspace write permissions

New installs use `schema.sql`. On an existing database, deploy the workspace API that uses server-only writes, then apply `migrations/20261125154031_restrict_workspace_writes.sql` and run `verify.sql`. Confirm that `SUPABASE_SERVICE_ROLE_KEY` is available to the Next.js server before deploying. Authenticated owners keep row-scoped reads. Browser roles must have no INSERT, UPDATE, or DELETE access, including column grants. The server validates registration and updates and keeps owner and revision filters on saves. Invitation writes continue through the existing server-only functions.

Intended project: `gbmnaunmwczatheeqjil`.

The project URL and supplied public anon key are configured in ignored `.env.local`. The provided service-role key was not saved or used by application code. It is not needed for the owner-scoped integration.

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
- Public keys only in browser code; no service-role client.

`schema.sql` creates one additive foundation table, `public.academyos_workspaces`. Configuration contains the existing typed school state as JSONB. Rosters currently remain configuration records; these are not separate authenticated student/staff memberships. Normalized operational tables and live invitation delivery are later modules. Live access is school-owner-only at this stage.

RLS allows a signed-in user to create/read/update only workspaces whose `owner_id` is their verified Auth user ID. No permissions are derived from editable user metadata. The application also requires confirmed email before school creation. Owner identity and workspace address cannot be changed through UPDATE grants. Actual deletion is not exposed.

## Complete the live connection

1. Connect the Supabase account that owns this project. Alternatively, run `schema.sql` in this project's SQL editor.
2. Confirm email/password sign-in and email confirmation are configured in Supabase Auth.
3. Add `http://localhost:3000/auth/callback` to the Auth redirect URL allow list. Include the final deployment's callback when deploying. Keep URL allow lists restricted to intended origins.
4. Default confirmation-link emails work with `/auth/callback`. Code entry requires the confirmation email template to include the email token. A six-digit demo code is never accepted in live mode.
5. Verify the table, policies and grants with `verify.sql`, run Auth signup/confirmation/sign-in, then check two separate school owners cannot access each other's rows.
6. Run Supabase security advisors. Only after these pass, set `NEXT_PUBLIC_SUPABASE_ENABLED=true` and restart the local Next.js server.

Do not upload the Greenfield demo dataset automatically. A new live owner begins with a new, empty school configuration. Existing browser-local preview records remain local when switching modes.

The service-role key shared in chat should be rotated in Supabase before production use. Updating it is unnecessary for this integration because the app does not use it.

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

Run `staff-task-storage.sql` in this project's SQL editor to create the private `staff-task-submissions` bucket and owner-scoped INSERT/SELECT policies. This is a separate additive migration; the base workspace schema does not create Storage. Objects use `<workspace UUID>/<task UUID>/<file UUID>.<extension>`. Task/submission metadata remains inside owner-scoped workspace configuration. Staff membership and self-service logins are not enabled by this migration.

Test file upload/download as the owner and verify another school owner and an unauthenticated client cannot read or insert under that workspace's prefix. Public URLs are not used. The migration was applied to the target project on 2026-11-16 after confirming the bucket and policies were absent. The private bucket and owner-scoped policy definitions were verified remotely; real owner upload/download remains to be verified.

School achievement certificates reuse the same private bucket and owner policies. Their paths use the achievement UUID in the middle segment. No additional table or public bucket is required. Certificate metadata is validated with workspace updates.

Campus photos reuse the private file bucket and owner policies, with the campus UUID as the middle path segment. Campus address, in-charge and roster mappings are validated metadata in the existing workspace configuration; no new database table is required. Apply the existing file-storage migration if the shared bucket is not configured.

## Teaching assignments on invitations

After applying `invitations.sql`, apply `migrations/20261125154758_scoped_teacher_invitations.sql` before deploying the teacher invite form. It adds a service-role-only function that saves the teacher's assignments with the pending invitation in a single transaction. Existing invitations keep using the current function when no assignments are selected. After the invitation is accepted, the teacher's existing **My classes** page reads their class and subject assignments.
