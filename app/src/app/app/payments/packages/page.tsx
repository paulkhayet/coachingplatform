import type { Metadata } from 'next'
import Link from 'next/link'
import { Package, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { workspacePlan } from '@/lib/billing/server'
import { lengthOptions, lengthText } from '@/lib/booking/lengths'
import { formatCents } from '@/lib/booking/money'
import { canBeBooked, offersFor } from '@/lib/booking/offers'
import { sessionsText } from '@/lib/booking/sessions-left'
import { requireWorkspace } from '@/lib/workspace'
import { NeedsStripe, PaymentsUpgrade } from '../notices'
import { OfferList } from '../offer-list'
import { PaymentTabs } from '../tabs'

export const metadata: Metadata = { title: 'Packages' }

/** Several sessions, paid for at once (D-172). */
export default async function PackagesPage() {
  const { business, membership } = await requireWorkspace()
  const [{ limits, personal }, packages] = await Promise.all([workspacePlan(business.id), offersFor(business.id, 'package')])
  const bookable = await Promise.all(packages.map(canBeBooked))
  const add = limits.selling && <Button asChild><Link href="/app/payments/packages/new"><Plus aria-hidden="true" /> New package</Link></Button>
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Packages" actions={packages.length > 0 && add}>Several sessions, paid for at once. Each buyer gets their own link to book them.</PageHeader>
      <PaymentTabs current="packages" />
      {!limits.selling && <PaymentsUpgrade title="Packages" owner={membership.role === 'owner'} personal={personal}>Sell 8 sessions with one payment, and let your client book all 8.</PaymentsUpgrade>}
      {limits.selling && <NeedsStripe businessId={business.id}>People can’t pay for a package until you’ve connected Stripe.</NeedsStripe>}
      {packages.length === 0 ? limits.selling && (
        <Empty icon={Package} title="No packages yet" action={add}>
          Sell 5 lessons or 8 sessions together. People pay once, book whenever suits them, and you both see how many are left.
        </Empty>
      ) : (
        <OfferList sold={(n) => (n ? `${n} sold` : 'None sold yet')} rows={packages.map((p, i) => ({
          id: p.id, title: p.title, href: `/app/payments/packages/${p.id}`, edit: `/app/payments/packages/${p.id}/edit`, on: !p.endedAt, sold: p.sold,
          facts: [sessionsText(p.sessions!), formatCents(p.priceCents), p.page && `${p.page.title}, ${lengthText(lengthOptions(p.page), 'min')}`],
          problem: !bookable[i] && 'Nobody can host it, so it can’t be bought',
        })).sort((a, b) => Number(b.on) - Number(a.on))} />
      )}
    </div>
  )
}
