import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Tabbed } from '@/components/tabbed'
import { Button } from '@/components/ui/button'
import { workspacePlan } from '@/lib/billing/server'
import { localDay } from '@/lib/zoned-time'
import { requirePayments } from '../access'
import { NewCode } from '../codes/code-form'
import { NewLink } from '../links/link-form'

const PATH = '/app/payments'

export default async function PaymentsTabsLayout({ children }: { children: React.ReactNode }) {
  const { business } = await requirePayments()
  const { selling } = (await workspacePlan(business.id)).limits
  return (
    <Tabbed title="Payments" label="Payments" tabs={[
      { label: 'Packages', href: `${PATH}/packages`, help: 'packages', about: 'Several sessions, paid for at once. Each buyer gets their own link to book them.', action: selling && <Button asChild><Link href={`${PATH}/packages/new`}><Plus aria-hidden="true" /> New package</Link></Button> },
      { label: 'Payment links', href: `${PATH}/links`, help: 'payment-links', about: 'Take a payment for anything, without a booking.', action: selling && <NewLink /> },
      { label: 'Invoices', href: `${PATH}/invoices`, help: 'invoices', about: 'Send someone a bill, and see when it’s paid.', action: selling && <Button asChild><Link href={`${PATH}/invoices/new`}><Plus aria-hidden="true" /> New invoice</Link></Button> },
      { label: 'Discount codes', href: `${PATH}/codes`, help: 'discount-codes', about: 'Money off anything you charge for, with a code people type before they pay.', action: selling && <NewCode today={localDay(new Date(), business.timezone)} /> },
    ]}>{children}</Tabbed>
  )
}
