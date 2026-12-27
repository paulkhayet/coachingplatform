/**
 * Whether this person may use a connection the other company is still reviewing: everyone once it's open, and
 * until then only the addresses listed, such as the reviewer's own account.
 */
export function openTo(email: string, env: { open?: string; testers?: string }) {
  if (env.open === 'true') return true
  const testers = (env.testers ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return testers.includes(email.trim().toLowerCase())
}
