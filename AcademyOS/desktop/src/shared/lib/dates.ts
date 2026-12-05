// Date validation and display helpers shared by every feature (isomorphic, no server-only imports).

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Memoised `new Intl.DateTimeFormat(locale, options)`: building a formatter is far costlier than using one. */
export function dateFormat(locale: string, options: Intl.DateTimeFormatOptions = {}) {
  const key = locale + '|' + JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}

/** A real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30 and the like). */
export function validTaskDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

/** Today's date (`YYYY-MM-DD`) in the school's time zone. */
export function schoolDate(timezone: string, now = new Date()) {
  return dateFormat('en-CA', { timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Display label for a `YYYY-MM-DD` date, e.g. "5 Dec" (en-IN, read as a calendar date in UTC). */
export function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return dateFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'));
}
