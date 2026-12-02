/**
 * Clerk is set aside for now. While this is false, every Clerk route, proxy
 * branch and session check is inert and Supabase Auth handles all accounts,
 * regardless of ACADEMYOS_CLERK_AUTH_MODE or ACADEMYOS_CLERK_PREVIEW.
 * Set to true to restore the env-driven Clerk modes described in README.md.
 */
export const CLERK_ENABLED = false;
