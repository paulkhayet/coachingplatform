import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CalendarX2, Clock, Ticket } from 'lucide-react'
import { Fact, PLACES } from '@/components/booking/fact'
import { GuestCard, GuestFrame, StatusHeader } from '@/components/booking/guest-frame'
import { BusinessMark } from '@/components/business-mark'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { businessLogoUrl } from '@/lib/business-logo'
import { takesCodes } from '@/lib/booking/discount-codes'
import { lengthOptions, lengthText } from '@/lib/booking/lengths'
import { formatCents } from '@/lib/booking/money'
import { offerById, offerIdFromToken, offerUrl, purchaseIdFromToken, stopBuying } from '@/lib/booking/offers'
import { clientLinkPage, paymentAccount } from '@/lib/booking/server'
import { sessionsText } from '@/lib/booking/sessions-left'
import { profilePhotoUrl } from '@/lib/profile-photo'
import { buyOffer } from './actions'
import { BuyForm } from './buy-form'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const id = offerIdFromToken((await params).token)
  const offer = id ? await offerById(id) : null
  return { title: offer ? `${offer.title} · ${offer.business.name}` : 'Payment', robots: { index: false } }
}
export const dynamic = 'force-dynamic'

/** Where anyone with the link buys a package (D-172) or makes a payment (D-173). */
export default async function OfferPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ stopped?: string }> }) {
  const [{ token }, { stopped }] = await Promise.all([params, searchParams])
  const id = offerIdFromToken(token)
  const offer = id ? await offerById(id) : null
  if (!offer || !offerUrl(offer.id)) notFound()
  // Back from Stripe without paying.
  const left = stopped ? purchaseIdFromToken(stopped) : null
  if (left) await stopBuying(left)

  const { business, sessions } = offer
  const [pub, account, codes] = await Promise.all([offer.page && clientLinkPage({ page: offer.page }), paymentAccount(business.id), takesCodes(business.id)])
  if (offer.endedAt || !account || (sessions && !pub)) {
    return <GuestCard><StatusHeader icon={CalendarX2} title={offer.endedAt ? 'This isn’t for sale any more' : 'This can’t be paid for right now'}>Contact {business.name} to ask about it.</StatusHeader></GuestCard>
  }
  const personal = business.kind === 'personal'
  const about = pub ? pub.page.description : offer.description
  const each = sessions && sessions > 1 ? Math.round(offer.priceCents / sessions) : null
  return (
    <GuestFrame side={
      <>
        <div className="grid grid-cols-1 gap-3">
          <div className="flex items-center gap-2.5">
            {personal
              ? <Avatar name={business.name} src={await profilePhotoUrl(offer.photoPath)} className="size-9 text-sm" />
              : <BusinessMark name={business.name} logoUrl={businessLogoUrl(business.logoPath)} className="size-9 text-sm" />}
            <span className="text-muted-foreground min-w-0 text-sm font-medium break-words">{business.name}</span>
          </div>
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance break-words">{offer.title}</h1>
        </div>
        <p className="text-2xl font-semibold tabular-nums">{formatCents(offer.priceCents)}{each && <span className="text-muted-foreground ml-2 text-sm font-normal">{formatCents(each)} a session</span>}</p>
        {pub && sessions && (
          <div className="text-muted-foreground grid gap-2 text-sm">
            <Fact icon={Ticket}>{sessionsText(sessions)}{sessions > 1 ? ', booked whenever you like' : ''}</Fact>
            <Fact icon={Clock}>{lengthText(lengthOptions(pub.page))}{sessions > 1 ? ' each' : ''}{personal ? '' : ` with ${pub.hostName}`}</Fact>
            <Fact icon={PLACES[pub.page.locationType].icon}>{PLACES[pub.page.locationType].label}</Fact>
          </div>
        )}
        {about && <p className="text-sm break-words whitespace-pre-line">{about}</p>}
      </>
    }>
      {left && <Alert variant="info" className="mb-5 max-w-md"><AlertDescription>You left before paying, so nothing was charged. You can try again below.</AlertDescription></Alert>}
      <BuyForm action={buyOffer.bind(null, token)} businessId={business.id} priceCents={offer.priceCents} sessions={sessions} takesCodes={codes} />
    </GuestFrame>
  )
}
