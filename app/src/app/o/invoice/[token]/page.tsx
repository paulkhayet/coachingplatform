import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CircleX, CloudOff } from 'lucide-react'
import { GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { checkInvoice, invoiceById, invoiceIdFromToken } from '@/lib/booking/invoices'
import { KEEPS_FAILING, report } from '@/lib/report'

export const metadata: Metadata = { title: 'Your invoice', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** Sends someone on to their invoice at Stripe, where they pay it or see that they have (D-174). */
export default async function InvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const id = invoiceIdFromToken((await params).token)
  const invoice = id && (await invoiceById(id))
  if (!invoice) notFound()
  let to: string | null | undefined
  let closed = false
  try {
    const said = await checkInvoice(invoice)
    closed = said.status === 'void'
    to = said.hosted_invoice_url
  } catch (error) {
    report('Opening an invoice failed', error, KEEPS_FAILING)
  }
  if (closed) return <GuestCard><StatusHeader icon={CircleX} title="This invoice was cancelled">There’s nothing to pay. If you have questions, reply to the email it came in.</StatusHeader></GuestCard>
  if (to) redirect(to)
  return <GuestCard><StatusHeader icon={CloudOff} title="We can’t open your invoice right now">Please try again in a few minutes. If it keeps happening, reply to the email it came in.</StatusHeader></GuestCard>
}
