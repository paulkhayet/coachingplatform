import { notFound } from 'next/navigation'
import { canSeePayments } from '@/lib/roles'
import { requireWorkspace } from '@/lib/workspace'

/** What a business sells apart from its event types (D-171). The money is the business's, so owners and administrators run it. */
export default async function PaymentsLayout({ children }: { children: React.ReactNode }) {
  const { membership } = await requireWorkspace()
  if (!canSeePayments(membership.role)) notFound()
  return children
}
