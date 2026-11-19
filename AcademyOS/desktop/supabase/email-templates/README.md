# School invitation email

`school-invitation.html` is the shared source for new-user invitations and existing-account invitation links. It uses inline styles and presentation tables for email compatibility. All essential information and the action button remain visible if images are blocked. The small GIF has a complete first frame for clients that do not animate images.

Generate the decorative asset with `python scripts/create-email-animation.py` (Pillow required). Publish the asset and both templates from the desktop directory:

```sh
node --env-file=.env.local scripts/publish-invitation-email.cjs
```

This requires private `SUPABASE_ACCESS_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` values plus `NEXT_PUBLIC_SUPABASE_URL`. It sends no emails. The publisher uses a dedicated public `email-assets` bucket containing only decorative assets; browser uploads have no access policy. It verifies the public image and reads back both saved templates after publishing.

The correct hosted configuration keys are `mailer_templates_invite_content` and `mailer_templates_magic_link_content`. The publisher fills the animation URL and substitutes `invite` or `email` for `ACADEMYOS_TOKEN_TYPE`. Preserve the `RedirectTo` and `TokenHash` placeholders: this app passes `/invite/accept?invitation=...` as the redirect and verifies the token only after the recipient clicks Continue.

The magic-link template is currently dedicated to invitations because this app uses email/password for ordinary sign-in. If ordinary magic-link sign-in is added, provide separate copy and routing for that flow before enabling it. Existing delivered emails retain their original appearance; resend an invitation to receive the updated design.

## Owner registration

Use `confirm-owner.html` for Supabase Auth's **Confirm signup** email template.
Allow the exact `/auth/callback` URL for each deployed origin and each local origin used for testing.
Registration and resend request that plain URL. The template sends a signup token hash
directly to the app callback so verification also works in a browser without the
original PKCE cookie. The default Supabase confirmation template uses the original
browser's verifier. An owner who opens that link elsewhere can continue with their
verified credentials inside registration. Invitation and recovery templates are separate.
