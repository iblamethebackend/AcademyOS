import 'server-only';
import { academicReply } from './reply';
import { familyStorageMissing } from '@/server/tenancy/family-access';

/**
 * One database error code (or several) mapped to a reply. Rules are checked in order.
 * `db` controls whether the database's own message is shown:
 * - `'only'`:   the rule matches only when the error carries a message, and replies with that message;
 * - `'prefer'`: replies with the error's message, falling back to `error`;
 * - unset:      always replies with `error`.
 * `reply` overrides the response entirely (for routes with a shared "unavailable" reply).
 */
export type FailureRule = {
  code: string | readonly string[];
  status?: number;
  error?: string;
  db?: 'only' | 'prefer';
  reply?: () => Response;
};

type FailureText = {
  /** 503 message when the school database has not been migrated yet (`familyStorageMissing`). */
  missing?: string;
  /** Check `missing` before the rules instead of after them. */
  missingFirst?: boolean;
  /** 503 message for every other error. */
  unreachable: string;
};

/** Shared route error mapper: Postgres/PostgREST error → no-store JSON reply. */
export function routeFailure(error: unknown, rules: readonly FailureRule[], text: FailureText) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (text.missingFirst && text.missing && familyStorageMissing(error)) return academicReply({ error: text.missing }, 503);
  for (const rule of rules) {
    if (typeof rule.code === 'string' ? rule.code !== code : !rule.code.includes(code ?? '')) continue;
    if (rule.reply) return rule.reply();
    if (rule.db === 'only') {
      if (!message) continue;
      return academicReply({ error: message }, rule.status);
    }
    return academicReply({ error: rule.db === 'prefer' ? message || rule.error : rule.error }, rule.status);
  }
  if (!text.missingFirst && text.missing && familyStorageMissing(error)) return academicReply({ error: text.missing }, 503);
  return academicReply({ error: text.unreachable }, 503);
}
