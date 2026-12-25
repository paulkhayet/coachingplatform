import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { CircleCheck, Clock, Loader, Mail } from 'lucide-react'
import { BookedDetails, RequestDetails } from '@/components/booking/booked-details'
import { LocalTime } from '@/components/booking/local-time'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BOOKED_COOKIE, bookingIdFromToken, bookingView, manageUrl, movedLink, syncCheckout } from '@/lib/booking/server'
import { bookingPath } from '@/lib/booking/links'
import { cancelOnlyFor } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'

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
      console.error('Checking the Checkout session failed', error)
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

  if (booking.status === 'pending_payment' && !booking.needsApproval) {
    return (
      <Card className="mx-auto w-full max-w-lg">
        {/* Check again shortly; payment confirmation usually takes a few seconds. */}
        <meta httpEquiv="refresh" content="3" />
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Loader className="size-5 animate-spin" /> Confirming your payment…</CardTitle>
          <CardDescription>This page updates by itself in a moment.</CardDescription>
        </CardHeader>
      </Card>
    )
  }
  // Nobody answered, or paid, by the time a request had to be (D-105).
  const ranOut = booking.needsApproval && (booking.status === 'expired' || (booking.status !== 'confirmed' && booking.status !== 'cancelled' && booking.holdExpiresAt! <= new Date()))
  if (booking.status === 'expired' || ranOut) {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle>This time wasn’t booked</CardTitle>
          <CardDescription>{booking.needsApproval && !booking.approvedAt ? 'The host didn’t answer in time, so the request ran out.' : 'Payment wasn’t completed in time, so the time was released.'}</CardDescription>
        </CardHeader>
        <CardContent><Link href={bookingPath(business)} className="text-primary text-sm hover:underline">Choose another time</Link></CardContent>
      </Card>
    )
  }

  // The address alone can end up in a shared link or browser history, so it doesn't show who booked or let
  // anyone change it (D-079). The browser that booked can see it all; the email works anywhere.
  const token = (await cookies()).get(BOOKED_COOKIE)?.value
  if (!token || bookingIdFromToken(token) !== booking.id) {
    // Someone who booked on another website and has just paid has no cookie from us either (D-096).
    const justPaid = Boolean(session_id) && booking.status === 'confirmed' && booking.paymentStatus === 'paid'
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{justPaid ? <><CircleCheck className="text-success size-5" /> Payment received. You’re booked</> : <><Mail className="size-5" /> Check your email</>}</CardTitle>
          <CardDescription>To keep bookings private, the details are only in the email we sent you. The link in it lets you {booking.sessionId ? 'cancel your place' : booking.needsApproval ? 'cancel' : 'reschedule or cancel'}.</CardDescription>
        </CardHeader>
        <CardContent><Link href={bookingPath(business)} className="text-primary text-sm hover:underline">Back to {view.business.name}</Link></CardContent>
      </Card>
    )
  }

  if (booking.status === 'requested' || booking.status === 'pending_payment') {
    const accepted = booking.status === 'pending_payment'
    const price = booking.priceCents ? formatCents(booking.priceCents) : undefined
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{accepted ? <><CircleCheck className="text-success size-5" /> Your request was accepted</> : <><Clock className="size-5" /> Request sent</>}</CardTitle>
          <CardDescription>{booking.title} with {view.hostName}{view.hostName === view.business.name ? '' : ` (${view.business.name})`}. {accepted ? `Pay ${price} to confirm it.` : `We’ve emailed the details to ${booking.guestEmail}.`}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          {accepted
            ? <a href={manageUrl(booking.id)} className="text-primary justify-self-start hover:underline">Go to payment</a>
            : <RequestDetails booking={booking} hostName={view.hostName} request={{ answerBy: booking.holdExpiresAt!, price }} manageUrl={manageUrl(booking.id)} />}
          <Link href={bookingPath(business)} className="text-primary text-xs hover:underline">Back to {view.business.name}</Link>
        </CardContent>
      </Card>
    )
  }

  const cancelled = booking.status === 'cancelled'
  const note = booking.paymentStatus === 'paid' && booking.priceCents
    ? <p className="text-muted-foreground">{formatCents(booking.priceCents)} paid by card.</p>
    : booking.paymentStatus === 'refunded' ? <p className="text-muted-foreground">Refunded in full.</p> : null
  return (
    <Card className="mx-auto w-full max-w-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {cancelled ? 'This booking was cancelled' : <><CircleCheck className="text-success size-5" /> You’re booked</>}
        </CardTitle>
        <CardDescription>
          {cancelled
            ? `${booking.title} with ${view.business.name} was cancelled.`
            : `${booking.title} with ${view.hostName}${view.hostName === view.business.name ? '' : ` (${view.business.name})`}. A confirmation is on its way to ${booking.guestEmail}.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {cancelled
          ? <><LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />{note}</>
          : <BookedDetails booking={booking} hostName={view.hostName} token={token} manageUrl={manageUrl(booking.id)} cancelOnly={cancelOnlyFor(booking)} note={note} />}
        <Link href={bookingPath(business)} className="text-primary text-xs hover:underline">Back to {view.business.name}</Link>
      </CardContent>
    </Card>
  )
}
