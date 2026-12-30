import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CircleCheck, CircleX, Loader, Undo2 } from 'lucide-react'
import { Details, GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { clientLinkUrl } from '@/lib/booking/client-links'
import { formatCents } from '@/lib/booking/money'
import { purchaseById, purchaseIdFromToken, syncPurchase } from '@/lib/booking/offers'
import { KEEPS_FAILING, report } from '@/lib/report'

export const metadata: Metadata = { title: 'Your payment', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** What someone bought (D-172, D-173). A package goes straight on to booking its sessions. */
export default async function PaidPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ session_id?: string }> }) {
  const [{ token }, { session_id }] = await Promise.all([params, searchParams])
  const id = purchaseIdFromToken(token)
  if (!id) notFound()
  // Back from Stripe: confirm it now if the webhook hasn't arrived yet.
  const back = session_id && /^cs_[A-Za-z0-9_]+$/.test(session_id) ? session_id : null
  if (back) {
    try {
      await syncPurchase(id, back)
    } catch (error) {
      report('Checking the Checkout session failed', error, KEEPS_FAILING)
    }
  }
  const bought = await purchaseById(id)
  if (!bought) notFound()
  const { business } = bought
  if (bought.status === 'paid' && bought.clientLinkId) redirect(`${new URL(clientLinkUrl(bought.clientLinkId)!).pathname}${back || !bought.priceCents ? '?bought=1' : ''}`)
  if (bought.status === 'pending' && back) {
    return (
      <GuestCard>
        <meta httpEquiv="refresh" content="3" />
        <StatusHeader icon={Loader} spin tone="waiting" title="Confirming your payment…">This page updates by itself in a moment.</StatusHeader>
      </GuestCard>
    )
  }
  if (bought.status === 'pending' || bought.status === 'expired') return <GuestCard><StatusHeader icon={CircleX} title="This wasn’t paid">Nothing was charged. If you’d still like it, open the link {business.name} gave you again.</StatusHeader></GuestCard>
  const refunded = bought.status === 'refunded'
  const day = new Intl.DateTimeFormat('en-US', { timeZone: business.timezone, dateStyle: 'long' }).format(bought.paidAt!)
  return (
    <GuestCard>
      {refunded ? <StatusHeader icon={Undo2} title="This was refunded">{business.name} has sent your money back. It can take a few days to arrive.</StatusHeader>
        : <StatusHeader icon={CircleCheck} tone="success" title="Thanks for your payment">We’ve emailed a receipt to {bought.buyerEmail}.</StatusHeader>}
      <Details>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3">
          {[['For', bought.title], ['To', business.name], ['Paid', bought.priceCents ? formatCents(bought.priceCents) : 'Nothing, with a discount code'], ...(bought.discountCents && bought.priceCents ? [['Discount', `${formatCents(bought.discountCents)} off`]] : []), ...(bought.refundedCents ? [['Refunded', formatCents(bought.refundedCents)]] : []), ['On', day]].map(([label, value]) => (
            <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium break-words">{value}</dd></div>
          ))}
        </dl>
      </Details>
      <p className="text-muted-foreground text-center">Questions? Contact {business.name}.</p>
    </GuestCard>
  )
}
