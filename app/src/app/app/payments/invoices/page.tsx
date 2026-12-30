import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus, ReceiptText } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { StatusBadge, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { checkOpenInvoices, invoicesFor, invoiceUrl, isOverdue, type Invoice } from '@/lib/booking/invoices'
import { formatCents } from '@/lib/booking/money'
import { stripeLivemode } from '@/lib/stripe/server'
import { requireWorkspace } from '@/lib/workspace'
import { NeedsStripe, PaymentsUpgrade } from '../notices'
import { PaymentTabs } from '../tabs'
import { InvoiceActions } from './invoice-actions'

export const metadata: Metadata = { title: 'Invoices' }

const badge = (i: Invoice): [Tone, string] => (i.status === 'paid' ? ['success', 'Paid'] : i.status === 'void' ? ['neutral', 'Cancelled'] : isOverdue(i) ? ['danger', 'Overdue'] : i.status === 'uncollectible' ? ['neutral', 'Won’t be paid'] : ['info', 'Waiting'])

/** Bills for one person each, and which have been paid (D-174). */
export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ sent?: string; made?: string }> }) {
  const [{ business, membership }, { sent, made }] = await Promise.all([requireWorkspace(), searchParams])
  const { limits, personal } = await workspacePlan(business.id)
  await checkOpenInvoices(business.id)
  const invoices = await invoicesFor(business.id)
  const add = limits.selling && <Button asChild><Link href="/app/payments/invoices/new"><Plus aria-hidden="true" /> New invoice</Link></Button>
  const day = new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, month: 'short', day: 'numeric', year: 'numeric' })
  const owed = invoices.filter((i) => i.status === 'open').reduce((sum, i) => sum + i.totalCents, 0)
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Invoices" actions={invoices.length > 0 && add}>Send someone a bill, and see when it’s paid.</PageHeader>
      <PaymentTabs current="invoices" />
      {!limits.selling && <PaymentsUpgrade title="Invoices" owner={membership.role === 'owner'} personal={personal}>Say what someone owes you, and they get an email with a link to pay it.</PaymentsUpgrade>}
      {limits.selling && <NeedsStripe businessId={business.id}>You can’t send an invoice until you’ve connected Stripe.</NeedsStripe>}
      {invoices[0] && sent && <Alert variant="success" role="status"><AlertDescription>Sent to {invoices[0].clientEmail}. We’ll email you when it’s paid.</AlertDescription></Alert>}
      {invoices[0] && made && <Alert variant="warning"><AlertDescription>Your invoice is ready, but we couldn’t email it. Copy its link below and send it yourself.</AlertDescription></Alert>}
      {invoices.length === 0 ? limits.selling && (
        <Empty icon={ReceiptText} title="No invoices yet" action={add}>
          For work you’ve done or are about to do. They pay online, and the money goes straight to your Stripe account.
        </Empty>
      ) : (
        <>
          {owed > 0 && <p className="text-muted-foreground -mb-2 text-sm"><span className="text-foreground font-medium tabular-nums">{formatCents(owed)}</span> still to be paid</p>}
          <ul className="bg-card divide-y rounded-xl border shadow-xs">
            {invoices.map((i) => {
              const [tone, status] = badge(i)
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                  <div className="grid min-w-0 flex-1 basis-60 gap-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h2 className="min-w-0 text-sm font-semibold break-words">{i.clientName}</h2>
                      <StatusBadge tone={tone}>{status}</StatusBadge>
                    </div>
                    <Dots>{[formatCents(i.totalCents), i.lines.length > 1 ? `${i.lines[0].what} and ${i.lines.length - 1} more` : i.lines[0].what]}</Dots>
                    <Dots>{[i.status === 'paid' && i.paidAt ? `Paid ${day.format(i.paidAt)}` : i.status === 'void' ? `Sent ${day.format(i.createdAt)}` : `Due ${day.format(i.dueAt)}`, i.number, i.clientEmail]}</Dots>
                  </div>
                  <InvoiceActions id={i.id} name={i.clientName} total={formatCents(i.totalCents)} open={i.status === 'open'} url={invoiceUrl(i.id)} stripeUrl={`https://dashboard.stripe.com/${stripeLivemode ? '' : 'test/'}invoices/${i.stripeInvoiceId}`} />
                </li>
              )
            })}
          </ul>
        </>
      )}
      {limits.selling && <p className="text-muted-foreground text-sm">Stripe charges a small fee for each invoice that’s paid, on top of its card fee. <a href="https://stripe.com/invoicing/pricing" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">See Stripe’s prices</a></p>}
    </div>
  )
}
