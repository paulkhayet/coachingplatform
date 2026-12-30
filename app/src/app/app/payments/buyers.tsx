import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { purchases } from '@/db/schema'
import { clientLink } from '@/lib/booking/client-links'
import { codesFor } from '@/lib/booking/discount-codes'
import { formatCents } from '@/lib/booking/money'
import { paidText } from '@/lib/booking/offers'
import { leftText } from '@/lib/booking/sessions-left'
import { stripeLivemode } from '@/lib/stripe/server'

/** Everyone who has paid for one thing: what they paid, and for a package, how many sessions they have left. */
export async function Buyers({ buyers, businessId, timeZone }: { buyers: (typeof purchases.$inferSelect)[]; businessId: string; timeZone: string }) {
  const codes = buyers.some((b) => b.discountCodeId) ? new Map((await codesFor(businessId)).map((c) => [c.id, c.code])) : new Map<string, string>()
  const links = await Promise.all(buyers.map((b) => (b.clientLinkId ? clientLink(b.clientLinkId) : null)))
  const day = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric', year: 'numeric' })
  return (
    <ul className="bg-card divide-y rounded-xl border shadow-xs">
      {buyers.map((b, i) => {
        const link = links[i]
        return (
          <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5">
            <div className="grid min-w-0 flex-1 basis-60 gap-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 text-sm font-semibold break-words">{b.buyerName}</p>
                {b.status === 'refunded' ? <StatusBadge tone="neutral">Refunded</StatusBadge> : b.refundedCents > 0 && <StatusBadge tone="neutral">{formatCents(b.refundedCents)} refunded</StatusBadge>}
              </div>
              <Dots>{[b.buyerEmail, b.paidAt && day.format(b.paidAt)]}</Dots>
              <Dots>{[paidText(b, b.discountCodeId ? codes.get(b.discountCodeId) : null), link && !link.endedAt && leftText(link)]}</Dots>
            </div>
            <div className="flex flex-wrap gap-2">
              {link && <Button asChild variant="outline" size="sm"><Link href={`/app/booking-pages/client-links/${link.id}`}>Their link</Link></Button>}
              {b.stripePaymentIntentId && <Button asChild variant="outline" size="sm"><a href={`https://dashboard.stripe.com/${stripeLivemode ? '' : 'test/'}payments/${b.stripePaymentIntentId}`} target="_blank" rel="noopener noreferrer">See in Stripe <ExternalLink aria-hidden="true" /></a></Button>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
