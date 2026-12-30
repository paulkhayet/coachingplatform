import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { CalendarX2, CircleCheck, Clock, CreditCard, Loader, Mail } from 'lucide-react'
import { BookedDetails, RequestDetails } from '@/components/booking/booked-details'
import { DetailRow, Details, GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { LocalTime } from '@/components/booking/local-time'
import { Button } from '@/components/ui/button'
import { BOOKED_COOKIE, bookingIdFromToken, bookingView, manageUrl, movedLink, syncCheckout } from '@/lib/booking/server'
import { clientLinkUrl } from '@/lib/booking/client-links'
import { parseAfterLinks } from '@/lib/booking/after-booking'
import { Measure } from '@/components/booking/measure'
import { bookingPath } from '@/lib/booking/links'
import { cancelOnlyFor } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { KEEPS_FAILING, report } from '@/lib/report'
import { CHECK_SPAM } from '@/lib/site'

export const metadata: Metadata = { title: 'Your booking' }
export const dynamic = 'force-dynamic'

export default async function BookedPage({ params, searchParams }: { params: Promise<{ business: string; page: string; id: string }>; searchParams: Promise<{ session_id?: string }> }) {
  const [{ business, page, id }, { session_id }] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  // Back from Stripe: confirm the payment now if the webhook hasn't arrived yet.
  if (session_id && /^cs_[A-Za-z0-9_]+$/.test(session_id)) {
    try {
      await syncCheckout(id, session_id)
    } catch (error) {
      report('Checking the Checkout session failed', error, KEEPS_FAILING)
    }
  }
  const view = await bookingView(id)
  if (!view) notFound()
  if (view.business.slug !== business) {
    // The link was changed while they were paying (D-099).
    if ((await movedLink(business))?.business !== view.business.slug) notFound()
    redirect(`${bookingPath(view.business.slug, page)}/booked/${id}${session_id ? `?session_id=${encodeURIComponent(session_id)}` : ''}`)
  }
  const { booking } = view

  const home = bookingPath(business)
  // A one-off (D-167) that wasn't booked after all is still waiting on its own link.
  const again = (view.oneOff && booking.clientLinkId && clientLinkUrl(booking.clientLinkId)) || home
  const back = <Link href={home} className="text-muted-foreground hover:text-foreground justify-self-center text-center text-sm break-words hover:underline">Back to {view.business.name}</Link>
  const what = `${booking.title} with ${view.hostName}${view.hostName === view.business.name ? '' : ` (${view.business.name})`}.`

  if (booking.status === 'pending_payment' && !booking.needsApproval) {
    return (
      <GuestCard>
        {/* Check again shortly; payment confirmation usually takes a few seconds. */}
        <meta httpEquiv="refresh" content="3" />
        <StatusHeader icon={Loader} spin tone="waiting" title="Confirming your payment…">This page updates by itself in a moment.</StatusHeader>
      </GuestCard>
    )
  }
  // Straight from paying: on to the host's own page, if they have one (D-162). Later visits show the booking.
  if (session_id && booking.status === 'confirmed' && booking.paymentStatus === 'paid' && view.page?.afterUrl) redirect(view.page.afterUrl)
  // Nobody answered, or paid, by the time a request had to be (D-105).
  const ranOut = booking.needsApproval && (booking.status === 'expired' || (booking.status !== 'confirmed' && booking.status !== 'cancelled' && booking.holdExpiresAt! <= new Date()))
  if (booking.status === 'expired' || ranOut) {
    return (
      <GuestCard>
        <StatusHeader icon={CalendarX2} title="This time wasn’t booked">{booking.needsApproval && !booking.approvedAt ? 'The host didn’t answer in time, so the request ran out.' : 'Payment wasn’t completed in time, so the time was released.'}</StatusHeader>
        <Button asChild className="justify-self-center"><Link href={again}>Choose another time</Link></Button>
      </GuestCard>
    )
  }

  // For the host's own Google Analytics and Meta Pixel (D-164): the event type's public link, never this page's address.
  const measure = view.page && !view.page.forClientLink && !booking.clientLinkId && ['confirmed', 'requested'].includes(booking.status) && (
    <Measure business={view.business} path={`${bookingPath(view.business.slug, view.page.slug)}/booked`} title={view.page.title} booked={{ id: booking.id, requested: booking.status === 'requested' }} />
  )

  // The address alone can end up in a shared link or browser history, so it doesn't show who booked or let
  // anyone change it (D-079). The browser that booked can see it all; the email works anywhere.
  const token = (await cookies()).get(BOOKED_COOKIE)?.value
  if (!token || bookingIdFromToken(token) !== booking.id) {
    // Someone who booked on another website and has just paid has no cookie from us either (D-096).
    const justPaid = Boolean(session_id) && booking.status === 'confirmed' && booking.paymentStatus === 'paid'
    return (
      <GuestCard>
        <StatusHeader icon={justPaid ? CircleCheck : Mail} tone={justPaid ? 'success' : 'waiting'} title={justPaid ? 'Payment received. You’re booked' : 'Check your email'}>
          To keep bookings private, the details are only in the email we sent you. The link in it lets you {booking.sessionId ? 'cancel your place' : booking.needsApproval ? 'cancel' : 'reschedule or cancel'}. {CHECK_SPAM}
        </StatusHeader>
        {back}
        {justPaid && measure}
      </GuestCard>
    )
  }

  if (booking.status === 'requested' || booking.status === 'pending_payment') {
    const accepted = booking.status === 'pending_payment'
    const price = booking.priceCents ? formatCents(booking.priceCents) : undefined
    return (
      <div className="grid grid-cols-1 gap-6">
        <GuestCard>
          <StatusHeader icon={accepted ? CircleCheck : Clock} tone={accepted ? 'success' : 'waiting'} title={accepted ? 'Your request was accepted' : 'Request sent'}>
            {what} {accepted ? `Pay ${price} to confirm it.` : `We’ve emailed the details to ${booking.guestEmail}. ${CHECK_SPAM}`}
          </StatusHeader>
          {accepted
            ? <Button asChild size="lg" className="sm:justify-self-center"><a href={manageUrl(booking.id)}>Go to payment</a></Button>
            : <RequestDetails booking={booking} hostName={view.hostName} request={{ answerBy: booking.holdExpiresAt!, price }} manageUrl={manageUrl(booking.id)} />}
        </GuestCard>
        {back}
        {measure}
      </div>
    )
  }

  const cancelled = booking.status === 'cancelled'
  const paid = booking.paymentStatus === 'paid' && booking.priceCents ? `${formatCents(booking.priceCents)} paid by card.` : booking.paymentStatus === 'refunded' ? 'Refunded in full.' : null
  const note = paid && <DetailRow icon={CreditCard}><p>{paid}</p></DetailRow>
  return (
    <div className="grid grid-cols-1 gap-6">
      <GuestCard>
        {cancelled
          ? <StatusHeader icon={CalendarX2} title="This booking was cancelled">{booking.title} with {view.business.name} was cancelled.</StatusHeader>
          : <StatusHeader icon={CircleCheck} tone="success" title="You’re booked">{what} A confirmation is on its way to {booking.guestEmail}. {CHECK_SPAM}</StatusHeader>}
        {cancelled
          ? <Details><LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />{note}</Details>
          : <BookedDetails booking={booking} hostName={view.hostName} token={token} manageUrl={manageUrl(booking.id)} cancelOnly={cancelOnlyFor(booking)} note={note} links={parseAfterLinks(view.page?.afterLinks)} />}
      </GuestCard>
      {back}
      {measure}
    </div>
  )
}
