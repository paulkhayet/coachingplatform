import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { UsersRound } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { formatCents } from '@/lib/booking/money'
import { buyersOf, offerUrl } from '@/lib/booking/offers'
import { Buyers } from '../../buyers'
import { NeedsStripe } from '../../notices'
import { OfferMenu } from '../../offer-menu'
import { myOffer } from '../../offers'
import { EditLink } from '../link-form'

export const metadata: Metadata = { title: 'Payment link' }

const typed = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100))

/** One payment link, and who has paid with it (D-173). */
export default async function PaymentLinkPage({ params }: { params: Promise<{ id: string }> }) {
  const found = await myOffer((await params).id)
  if (!found || found.offer.sessions) notFound()
  const { offer, business } = found
  const buyers = await buyersOf(offer.id)
  const url = offerUrl(offer.id)
  const on = !offer.endedAt
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title={offer.title} back={{ href: '/app/payments/links', label: 'Payment links' }} actions={
        <>
          {url && on && <CopyButton text={url} describe={`Copy the link for ${offer.title}`} />}
          <EditLink id={offer.id} paid={buyers.length > 0} values={{ title: offer.title, price: typed(offer.priceCents), description: offer.description ?? '' }} />
          <OfferMenu id={offer.id} title={offer.title} on={on} sold={buyers.length > 0} url={url} away="/app/payments/links" />
        </>
      }>
        <span className="text-foreground font-medium">{formatCents(offer.priceCents)}</span>
        {offer.description && <span className="mt-1 block whitespace-pre-line">{offer.description}</span>}
      </PageHeader>
      {!on && <Alert variant="warning"><AlertDescription>This is turned off, so nobody can pay with it.</AlertDescription></Alert>}
      {on && <NeedsStripe businessId={business.id}>Nobody can pay with it until you’ve connected Stripe.</NeedsStripe>}
      <section aria-labelledby="buyers" className="grid grid-cols-1 gap-3">
        <h2 id="buyers" className="font-semibold">Who’s paid{buyers.length > 0 && <span className="text-muted-foreground ml-2 text-sm font-normal tabular-nums">{buyers.length}</span>}</h2>
        {buyers.length ? (
          <>
            <Buyers buyers={buyers} businessId={business.id} timeZone={business.timezone} />
            <p className="text-muted-foreground text-sm">To give someone their money back, refund it in Stripe.</p>
          </>
        ) : <Empty icon={UsersRound} title="Nobody yet">When someone pays, you’ll get an email and see them here.</Empty>}
      </section>
    </div>
  )
}
