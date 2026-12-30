import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Pencil, UsersRound } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { PageHeader } from '@/components/ui/page-header'
import { lengthOptions, lengthText } from '@/lib/booking/lengths'
import { formatCents } from '@/lib/booking/money'
import { buyersOf, canBeBooked, offerUrl } from '@/lib/booking/offers'
import { sessionsText } from '@/lib/booking/sessions-left'
import { Buyers } from '../../buyers'
import { NeedsStripe } from '../../notices'
import { OfferMenu } from '../../offer-menu'
import { myOffer } from '../../offers'

export const metadata: Metadata = { title: 'Package' }

/** One package: its link, and who has bought it (D-172). */
export default async function PackagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ made?: string; saved?: string }> }) {
  const [{ id }, { made, saved }] = await Promise.all([params, searchParams])
  const found = await myOffer(id)
  if (!found?.offer.sessions || !found.offer.page) notFound()
  const { offer, business } = found
  const [buyers, bookable] = await Promise.all([buyersOf(offer.id), canBeBooked(offer)])
  const url = offerUrl(offer.id)
  const on = !offer.endedAt
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <PageHeader title={offer.title} back={{ href: '/app/payments/packages', label: 'Packages' }} actions={
        <>
          {url && on && !made && <CopyButton text={url} describe={`Copy the link for ${offer.title}`} />}
          <Button asChild variant="outline" size="sm"><Link href={`/app/payments/packages/${offer.id}/edit`}><Pencil aria-hidden="true" /> Edit</Link></Button>
          <OfferMenu id={offer.id} title={offer.title} on={on} sold={buyers.length > 0} url={url} away="/app/payments/packages" />
        </>
      }>
        {sessionsText(offer.sessions!)} for {formatCents(offer.priceCents)}. {offer.page!.title}, {lengthText(lengthOptions(offer.page!))}{offer.sessions! > 1 ? ' each' : ''}.
      </PageHeader>
      {made && on && url && (
        <Alert variant="success"><AlertDescription><p>“{offer.title}” is ready. Copy its link and send it to whoever wants it, or put it on your website.</p><div className="mt-1.5"><CopyButton text={url} describe={`Copy the link for ${offer.title}`} /></div></AlertDescription></Alert>
      )}
      {saved && <Alert variant="success" role="status"><AlertDescription>Saved. What people have already bought stays the same.</AlertDescription></Alert>}
      {!on ? <Alert variant="warning"><AlertDescription>This is turned off, so nobody else can buy it. People who already have can still book their sessions.</AlertDescription></Alert>
        : !bookable && <Alert variant="warning"><AlertDescription>Nobody can host its sessions now, so it can’t be bought. Edit it to choose who hosts.</AlertDescription></Alert>}
      {on && <NeedsStripe businessId={business.id}>People can’t pay for it until you’ve connected Stripe.</NeedsStripe>}
      <section aria-labelledby="buyers" className="grid grid-cols-1 gap-3">
        <h2 id="buyers" className="font-semibold">Who’s bought it{buyers.length > 0 && <span className="text-muted-foreground ml-2 text-sm font-normal tabular-nums">{buyers.length}</span>}</h2>
        {buyers.length ? (
          <>
            <Buyers buyers={buyers} businessId={business.id} timeZone={business.timezone} />
            <p className="text-muted-foreground text-sm">To give someone their money back, refund it in Stripe. A full refund also turns their link off. Sessions they’ve booked stay on until you cancel them.</p>
          </>
        ) : <Empty icon={UsersRound} title="Nobody yet">When someone buys it, you’ll get an email and see them here, with how many sessions they have left.</Empty>}
      </section>
    </div>
  )
}
