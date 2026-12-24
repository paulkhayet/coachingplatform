import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { CircleCheck, Loader, Mail } from 'lucide-react'
import { AddToCalendar } from '@/components/booking/add-to-calendar'
import { MeetingDetail } from '@/components/booking/meeting-detail'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BOOKED_COOKIE, bookingIdFromToken, bookingView, manageUrl, syncCheckout } from '@/lib/booking/server'
import { bookingPath } from '@/lib/booking/links'
import { guestMeetingDetail } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { LocalTime } from './local-time'

export const metadata: Metadata = { title: 'Your booking' }
export const dynamic = 'force-dynamic'

export default async function BookedPage({ params, searchParams }: { params: Promise<{ business: string; page: string; id: string }>; searchParams: Promise<{ session_id?: string }> }) {
  const [{ business, id }, { session_id }] = await Promise.all([params, searchParams])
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
  if (!view || view.business.slug !== business) notFound()
  const { booking } = view

  if (booking.status === 'pending_payment') {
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
  if (booking.status === 'expired') {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle>This time wasn’t booked</CardTitle>
          <CardDescription>Payment wasn’t completed in time, so the time was released.</CardDescription>
        </CardHeader>
        <CardContent><Link href={bookingPath(business)} className="text-primary text-sm hover:underline">Choose another time</Link></CardContent>
      </Card>
    )
  }

  // The address alone can end up in a shared link or browser history, so it doesn't show who booked or let
  // anyone change it (D-079). The browser that booked can see it all; the email works anywhere.
  const token = (await cookies()).get(BOOKED_COOKIE)?.value
  if (!token || bookingIdFromToken(token) !== booking.id) {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Mail className="size-5" /> Check your email</CardTitle>
          <CardDescription>To keep bookings private, the details are only in the confirmation email. The link in it lets you reschedule or cancel.</CardDescription>
        </CardHeader>
        <CardContent><Link href={bookingPath(business)} className="text-primary text-sm hover:underline">Back to {view.business.name}</Link></CardContent>
      </Card>
    )
  }

  const cancelled = booking.status === 'cancelled'
  const manage = cancelled ? undefined : manageUrl(booking.id)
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
        <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
        {booking.paymentStatus === 'paid' && booking.priceCents && <p className="text-muted-foreground">{formatCents(booking.priceCents)} paid by card.</p>}
        {booking.paymentStatus === 'refunded' && <p className="text-muted-foreground">Refunded in full.</p>}
        {!cancelled && <MeetingDetail booking={booking} hostName={view.hostName} />}
        {!cancelled && <AddToCalendar booking={booking} hostName={view.hostName} location={guestMeetingDetail(booking, view.hostName)} fileUrl={`/m/${token}/calendar.ics`} />}
        {manage && <Button asChild variant="outline" className="justify-self-start"><a href={manage}>Reschedule or cancel</a></Button>}
        <Link href={bookingPath(business)} className="text-primary text-xs hover:underline">Back to {view.business.name}</Link>
      </CardContent>
    </Card>
  )
}
