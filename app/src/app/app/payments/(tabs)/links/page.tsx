import type { Metadata } from 'next'
import { HandCoins } from 'lucide-react'
import { Empty } from '@/components/ui/empty'
import { workspacePlan } from '@/lib/billing/server'
import { formatCents } from '@/lib/booking/money'
import { offersFor } from '@/lib/booking/offers'
import { requirePayments } from '../../access'
import { NeedsStripe, PaymentsUpgrade } from '../../notices'
import { OfferList } from '../../offer-list'
import { NewLink } from '../../links/link-form'

export const metadata: Metadata = { title: 'Payment links' }

/** Taking a payment without a booking (D-173). */
export default async function PaymentLinksPage() {
  const { business, membership } = await requirePayments()
  const [{ limits, personal }, links] = await Promise.all([workspacePlan(business.id), offersFor(business.id, 'payment')])
  return (
    <div className="grid grid-cols-1 gap-6">
      {!limits.selling && <PaymentsUpgrade title="Payment links" owner={membership.role === 'owner'} personal={personal}>Say what it’s for and how much, then send the link.</PaymentsUpgrade>}
      {limits.selling && <NeedsStripe businessId={business.id}>People can’t pay you until you’ve connected Stripe.</NeedsStripe>}
      {links.length === 0 ? limits.selling && (
        <Empty icon={HandCoins} title="No payment links yet" action={<NewLink quiet />}>
          For a deposit, materials, or work you’ve already done. Send the link, and the money goes straight to your Stripe account.
        </Empty>
      ) : (
        <OfferList sold={(n) => (n ? `${n} ${n === 1 ? 'payment' : 'payments'}` : 'No payments yet')} rows={links.map((l) => ({
          id: l.id, title: l.title, href: `/app/payments/links/${l.id}`, on: !l.endedAt, sold: l.sold, facts: [formatCents(l.priceCents)],
        })).sort((a, b) => Number(b.on) - Number(a.on))} />
      )}
    </div>
  )
}
