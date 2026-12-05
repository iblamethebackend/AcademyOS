export function preregistrationEmailConfig(senderOverride?: string) {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = senderOverride || process.env.PREREGISTRATION_FROM_EMAIL?.trim();
  return key && from ? { key, from } : null;
}
