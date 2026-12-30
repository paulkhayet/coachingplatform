import { requirePayments } from './access'

/** What a business sells apart from its event types (D-171). The money is the business's, so owners and administrators run it. */
export default async function PaymentsLayout({ children }: { children: React.ReactNode }) {
  await requirePayments()
  return children
}
