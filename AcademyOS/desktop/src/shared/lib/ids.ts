/** Canonical UUID shape used for workspace, member and record ids. */
export const workspaceIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && workspaceIdPattern.test(value);
}
