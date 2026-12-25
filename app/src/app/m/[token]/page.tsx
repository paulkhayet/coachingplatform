import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CircleCheck, Clock } from 'lucide-react'
import { AddToCalendar } from '@/components/booking/add-to-calendar'
import { RequestDetails } from '@/components/booking/booked-details'
import { MeetingDetail } from '@/components/booking/meeting-detail'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { availableStarts, bookingHosts, bookingIdFromToken, bookingView, bookingWindow, pageForMoving, syncCheckout } from '@/lib/booking/server'
import { bookingPath } from '@/lib/booking/links'
import { cancelOnlyFor, guestMeetingDetail } from '@/lib/booking/meeting'
import { formatCents, guestCanChange, refundOnCancel } from '@/lib/booking/policy'
import { LocalMoment, LocalTime } from '@/components/booking/local-time'
import { cancelAsGuest, payAsGuest, rescheduleAsGuest } from './actions'
import { CancelForm, PayForm, RescheduleForm } from './forms'

export const metadata: Metadata = { title: 'Manage your booking', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function ManageBookingPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string; refund?: string; session_id?: string }> }) {
  const [{ token }, { done, refund, session_id }] = await Promise.all([params, searchParams])
  const id = bookingIdFromToken(token)
  if (!id) notFound()
  // Back from paying for a request the host accepted (D-105): confirm it now if the webhook hasn't arrived yet.
  if (session_id && /^cs_[A-Za-z0-9_]+$/.test(session_id)) {
    try {
      await syncCheckout(id, session_id)
    } catch (error) {
      console.error('Checking the Checkout session failed', error)
    }
  }
  const view = await bookingView(id)
  if (!view) notFound()
  const { booking, page } = view
  const now = new Date()
  const changeable = booking.status === 'confirmed' && guestCanChange(booking.startsAt, now)

  let starts: string[] = []
  const only = cancelOnlyFor(booking)
  if (changeable && page && !only) {
    const { from, to } = bookingWindow(page, now)
    const result = await availableStarts(pageForMoving(page, booking), from, to, now, { ignoreBookingId: booking.id, hosts: await bookingHosts(booking), recent: true })
    starts = result.calendarUnavailable ? [] : result.starts.filter((s) => s.getTime() !== booking.startsAt.getTime()).map((s) => s.toISOString())
  }

  const paid = booking.paymentStatus === 'paid'
  const refundPreview = refundOnCancel({ paid, cancelledBy: 'guest', startsAt: booking.startsAt, cutoffHours: booking.refundCutoffHours, now })
  const refundNote =
    refundPreview === 'full'
      ? `You’ll get a full refund of ${formatCents(booking.priceCents ?? 0)}.`
      : refundPreview === 'none'
        ? `It’s less than ${booking.refundCutoffHours} hours before the call, so the ${formatCents(booking.priceCents ?? 0)} payment won’t be refunded.`
        : ''

  const company = `With ${view.hostName}${view.hostName === view.business.name ? '' : ` · ${view.business.name}`}`
  const price = booking.priceCents ? formatCents(booking.priceCents) : undefined

  // Not a booking yet (D-105): the host hasn't answered, or they've accepted and it isn't paid for.
  if (booking.needsApproval && (booking.status === 'requested' || booking.status === 'pending_payment' || booking.status === 'expired')) {
    const open = booking.status !== 'expired' && booking.holdExpiresAt! > now
    const accepted = booking.approvedAt !== null
    return (
      <div className="mx-auto grid w-full max-w-lg gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">{!open ? 'This isn’t booked' : accepted ? <><CircleCheck className="text-success size-5" /> Your request was accepted</> : <><Clock className="size-5" /> Waiting for an answer</>}</CardTitle>
            <CardDescription>{booking.title} · {company}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            {open && !accepted ? <RequestDetails booking={booking} hostName={view.hostName} request={{ answerBy: booking.holdExpiresAt!, price }} /> : (
              <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
            )}
            {open && accepted && <>
              <p>Pay {price} to confirm it. We’re holding the time until <LocalMoment at={booking.holdExpiresAt!.toISOString()} zone={booking.guestTimezone} />.</p>
              <PayForm action={payAsGuest.bind(null, token)} price={price ?? ''} />
              <p className="text-muted-foreground text-xs">{booking.refundCutoffHours > 0 ? `Full refund if you cancel ${booking.refundCutoffHours} hours or more before it starts.` : 'Full refund if you cancel before it starts.'}</p>
            </>}
            {!open && <p>{accepted ? 'It wasn’t paid for in time, so we’ve stopped holding it for you.' : `${view.hostName} didn’t answer in time, so the request ran out.`}{price ? ' You haven’t been charged.' : ''}</p>}
            {!open && <Link href={bookingPath(view.business.slug)} className="text-primary hover:underline">Choose another time</Link>}
          </CardContent>
        </Card>
        {open && (
          <Card>
            <CardHeader><CardTitle className="text-base">Changed your mind?</CardTitle></CardHeader>
            <CardContent><CancelForm label="Take back this request" confirm="Yes, take it back" action={cancelAsGuest.bind(null, token)} refundNote="" /></CardContent>
          </Card>
        )}
        <Link href={bookingPath(view.business.slug)} className="text-primary justify-self-center text-xs hover:underline">{view.business.name}</Link>
      </div>
    )
  }

  // Said no to, or taken back, before it was ever booked.
  const neverBooked = booking.needsApproval && !booking.approvedAt
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      {session_id && booking.status === 'confirmed' && paid && <Alert variant="success"><AlertDescription>Payment received. You’re booked, and we’ve emailed you the details.</AlertDescription></Alert>}
      {done === 'cancelled' && (
        <Alert variant="success"><AlertDescription>{neverBooked ? 'You’ve taken back your request, and the host has been told.' : 'Your booking is cancelled.'}{booking.paymentStatus === 'refunded' ? ' A full refund is on its way to your card.' : ''}{refund === 'failed' ? ' We couldn’t refund your payment automatically; the business has been told and will sort it out.' : ''}</AlertDescription></Alert>
      )}
      {done === 'moved' && <Alert variant="success"><AlertDescription>Your booking has a new time. We’ve emailed you the details.</AlertDescription></Alert>}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {booking.status === 'cancelled' ? (!neverBooked ? 'Cancelled' : booking.cancelledBy === 'guest' ? 'Request taken back' : 'Your request wasn’t accepted') : <><CircleCheck className="text-success size-5" /> {booking.title}</>}
          </CardTitle>
          <CardDescription>{neverBooked ? `${booking.title} · ${company}` : company}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
          {booking.status === 'confirmed' && booking.otherGuests.length > 0 && <p className="break-words"><span className="text-muted-foreground">Also invited:</span> {booking.otherGuests.join(', ')}</p>}
          {booking.cancellationNote && <p className="break-words whitespace-pre-line">{view.hostName}: “{booking.cancellationNote}”</p>}
          {booking.status === 'confirmed' && <MeetingDetail booking={booking} hostName={view.hostName} />}
          {changeable && booking.guestInvite !== 'google' && <AddToCalendar booking={booking} hostName={view.hostName} location={guestMeetingDetail(booking, view.hostName)} fileUrl={`/m/${token}/calendar.ics`} />}
          {!changeable && booking.status === 'confirmed' && <p className="text-muted-foreground">This has started or finished, so it can’t be changed here.</p>}
        </CardContent>
      </Card>

      {changeable && (
        <>
          {!only && <Card>
            <CardHeader>
              <CardTitle className="text-base">Reschedule</CardTitle>
              <CardDescription>Pick a new time. {paid ? 'There’s no extra charge.' : ''}</CardDescription>
            </CardHeader>
            <CardContent>
              <RescheduleForm starts={starts} action={rescheduleAsGuest.bind(null, token)} />
            </CardContent>
          </Card>}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cancel</CardTitle>
              {only && <CardDescription>{only === 'place' ? 'This gives up your place. To come at another time, cancel this one and book again.' : 'The host agreed to this time. For another one, reply to your confirmation email, or cancel this and ask again.'}</CardDescription>}
            </CardHeader>
            <CardContent>
              <CancelForm label={only === 'place' ? 'Cancel your place' : undefined} action={cancelAsGuest.bind(null, token)} refundNote={refundNote} />
            </CardContent>
          </Card>
        </>
      )}
      <Link href={bookingPath(view.business.slug)} className="text-primary justify-self-center text-xs hover:underline">{view.business.name}</Link>
    </div>
  )
}
