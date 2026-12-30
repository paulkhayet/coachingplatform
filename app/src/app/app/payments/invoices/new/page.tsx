import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { requireWorkspace } from '@/lib/workspace'
import { NeedsStripe } from '../../notices'
import { InvoiceForm } from './form'

export const metadata: Metadata = { title: 'New invoice' }

export default async function NewInvoicePage() {
  const { business } = await requireWorkspace()
  // The list says what it takes.
  if (!(await workspacePlan(business.id)).limits.selling) redirect('/app/payments/invoices')
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader title="New invoice" back={{ href: '/app/payments/invoices', label: 'Invoices' }}>We’ll email it with a link to pay you online.</PageHeader>
      <NeedsStripe businessId={business.id}>You can’t send an invoice until you’ve connected Stripe.</NeedsStripe>
      <InvoiceForm />
    </div>
  )
}
