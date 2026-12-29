import 'server-only'
import { notFound } from 'next/navigation'
import { openTo } from '@/lib/open-to'
import { getUser } from '@/lib/workspace'

// Who can see how schedulefa.st itself is doing (D-147). It's a server setting, so nobody can give it to themselves.

/** Whether this person runs schedulefa.st. Their address has to be confirmed, so it's really theirs. */
export const runsCompany = (user: { email?: string; email_confirmed_at?: string } | null) =>
  Boolean(user?.email && user.email_confirmed_at) && openTo(user!.email!, { testers: process.env.COMPANY_OWNERS })

/** For every page and action about the company. Anyone else is told there's nothing here. */
export async function requireCompany() {
  if (!runsCompany(await getUser())) notFound()
}

/** The addresses whose accounts aren't customers: our own, and the ones Google's and Zoom's reviewers use. */
export const notCustomers = () =>
  [process.env.COMPANY_OWNERS, process.env.COMPANY_LEAVE_OUT, process.env.ZOOM_TESTERS, process.env.GOOGLE_CALENDAR_TESTERS]
    .flatMap((list) => (list ?? '').split(',')).map((email) => email.trim().toLowerCase()).filter(Boolean)
