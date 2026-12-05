export function preregistrationEmailConfig() {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.PREREGISTRATION_FROM_EMAIL?.trim();
  return key && from ? { key, from } : null;
}
