import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarX2, CircleCheck, Clock, MessageSquareText, Users } from 'lucide-react'
import { AddToCalendar } from '@/components/booking/add-to-calendar'
import { RequestDetails } from '@/components/booking/booked-details'
import { CancelPolicy } from '@/components/booking/cancel-policy'
import { DetailRow, Details, GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { MeetingDetail } from '@/components/booking/meeting-detail'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { availableStarts, bookingHosts, bookingIdFromToken, bookingView, bookingWindow, pageForMoving, syncCheckout } from '@/lib/booking/server'
import { clientLinkUrl } from '@/lib/booking/client-links'
import { bookingPath } from '@/lib/booking/links'
import { cancelOnlyFor, guestMeetingDetail } from '@/lib/booking/meeting'
import { formatCents, guestCanChange, refundOnCancel } from '@/lib/booking/policy'
import { KEEPS_FAILING, report } from '@/lib/report'
import { LocalMoment, LocalTime } from '@/components/booking/local-time'
import { cancelAsGuest, payAsGuest, rescheduleAsGuest } from './actions'
import { ManageActions, PayForm } from './forms'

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
      report('Checking the Checkout session failed', error, KEEPS_FAILING)
    }
  }
  const view = await bookingView(id)
  if (!view) notFound()
  const { booking, page } = view
  const now = new Date()
  const changeable = booking.status === 'confirmed' && guestCanChange(booking.startsAt, now)

  const only = cancelOnlyFor(booking)
  // Checking calendars can take a moment, so this is sent on its own once it's known, and the page doesn't wait for it.
  const otherTimes = async () => {
    if (!page) return []
    const { from, to } = bookingWindow(page, now)
    const result = await availableStarts(pageForMoving(page, booking), from, to, now, { ignoreBookingId: booking.id, hosts: await bookingHosts(booking), recent: true })
    return result.calendarUnavailable ? [] : result.starts.filter((s) => s.getTime() !== booking.startsAt.getTime()).map((s) => s.toISOString())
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

  const time = <LocalTime start={booking.startsAt.toISOString()} end={booking.endsAt.toISOString()} zone={booking.guestTimezone} />
  // With a client link (D-137), that's where they book, and where a cancelled session is waiting.
  const sessions = booking.clientLinkId ? clientLinkUrl(booking.clientLinkId) : undefined
  const back = <Link href={(!view.oneOff && sessions) || bookingPath(view.business.slug)} className="text-muted-foreground hover:text-foreground justify-self-center text-center text-sm break-words hover:underline">{sessions && !view.oneOff ? 'All your sessions' : view.business.name}</Link>

  // Not a booking yet (D-105): the host hasn't answered, or they've accepted and it isn't paid for.
  if (booking.needsApproval && (booking.status === 'requested' || booking.status === 'pending_payment' || booking.status === 'expired')) {
    const open = booking.status !== 'expired' && booking.holdExpiresAt! > now
    const accepted = booking.approvedAt !== null
    return (
      <div className="grid grid-cols-1 gap-6">
        <GuestCard>
          {!open ? <StatusHeader icon={CalendarX2} title="This isn’t booked">{booking.title} · {company}</StatusHeader>
            : accepted ? <StatusHeader icon={CircleCheck} tone="success" title="Your request was accepted">{booking.title} · {company}</StatusHeader>
            : <StatusHeader icon={Clock} tone="waiting" title="Waiting for an answer">{booking.title} · {company}</StatusHeader>}
          {open && !accepted ? <RequestDetails booking={booking} hostName={view.hostName} request={{ answerBy: booking.holdExpiresAt!, price }} /> : <Details>{time}</Details>}
          {open && accepted && (
            <div className="grid gap-4 text-center">
              <p>Pay {price} to confirm it. We’re holding the time until <span className="font-medium"><LocalMoment at={booking.holdExpiresAt!.toISOString()} zone={booking.guestTimezone} /></span>.</p>
              <PayForm action={payAsGuest.bind(null, token)} price={price ?? ''} />
              <p className="text-muted-foreground text-xs">{booking.refundCutoffHours > 0 ? `Full refund if you cancel ${booking.refundCutoffHours} hours or more before it starts.` : 'Full refund if you cancel before it starts.'}</p>
            </div>
          )}
          {!open && (
            <div className="grid justify-items-center gap-4 text-center">
              <p>{accepted ? 'It wasn’t paid for in time, so we’ve stopped holding it for you.' : `${view.hostName} didn’t answer in time, so the request ran out.`}{price ? ' You haven’t been charged.' : ''}</p>
              <Button asChild><Link href={sessions ?? bookingPath(view.business.slug)}>Choose another time</Link></Button>
            </div>
          )}
          {open && <ManageActions cancel={{ label: 'Take back this request', confirm: 'Yes, take it back', action: cancelAsGuest.bind(null, token) }} />}
        </GuestCard>
        {back}
      </div>
    )
  }

  // Said no to, or taken back, before it was ever booked.
  const neverBooked = booking.needsApproval && !booking.approvedAt
  const cancelled = booking.status === 'cancelled'
  const refunded = booking.paymentStatus === 'refunded' || refund === 'failed'
  return (
    <div className="grid grid-cols-1 gap-6">
      <GuestCard>
        {session_id && booking.status === 'confirmed' && paid && <Alert variant="success"><AlertDescription>Payment received. You’re booked, and we’ve emailed you the details.</AlertDescription></Alert>}
        {done === 'cancelled' && (neverBooked || refunded) && (
          <Alert variant="success"><AlertDescription>{neverBooked ? 'You’ve taken back your request, and the host has been told.' : ''}{booking.paymentStatus === 'refunded' ? ' A full refund is on its way to your card.' : ''}{refund === 'failed' ? ' We couldn’t refund your payment automatically; the business has been told and will sort it out.' : ''}</AlertDescription></Alert>
        )}
        {done === 'moved' && <Alert variant="success"><AlertDescription>Your booking has a new time. We’ve emailed you the details.</AlertDescription></Alert>}
        {cancelled
          ? <StatusHeader icon={CalendarX2} title={!neverBooked ? (done === 'cancelled' ? 'Your booking is cancelled' : 'Cancelled') : booking.cancelledBy === 'guest' ? 'Request taken back' : 'Your request wasn’t accepted'}>{booking.title} · {company}</StatusHeader>
          : <StatusHeader icon={CircleCheck} tone="success" title={booking.title}>{company}</StatusHeader>}
        <Details>
          {time}
          {booking.status === 'confirmed' && booking.otherGuests.length > 0 && <DetailRow icon={Users} label="Also invited"><p className="break-words">{booking.otherGuests.join(', ')}</p></DetailRow>}
          {booking.cancellationNote && <DetailRow icon={MessageSquareText} label={`From ${view.hostName}`}><p className="break-words whitespace-pre-line">“{booking.cancellationNote}”</p></DetailRow>}
          {booking.status === 'confirmed' && <MeetingDetail booking={booking} hostName={view.hostName} />}
          {changeable && booking.guestInvite !== 'google' && <AddToCalendar booking={booking} hostName={view.hostName} location={guestMeetingDetail(booking, view.hostName)} fileUrl={`/m/${token}/calendar.ics`} />}
        </Details>
        {changeable && booking.cancelPolicy && <CancelPolicy className="border-t pt-5">{booking.cancelPolicy}</CancelPolicy>}
        {!changeable && booking.status === 'confirmed' && <p className="text-muted-foreground text-center">This has started or finished, so it can’t be changed here.</p>}
        {cancelled && <Button asChild variant="outline" className="justify-self-center"><Link href={sessions ?? bookingPath(view.business.slug)}>Choose another time</Link></Button>}
        {changeable && (
          <ManageActions
            move={only ? undefined : { starts: otherTimes(), note: paid ? 'There’s no extra charge.' : undefined, action: rescheduleAsGuest.bind(null, token) }}
            cancel={{
              label: only === 'place' ? 'Cancel your place' : undefined,
              why: only === 'place' ? 'To come at another time, cancel this one and book again.' : only ? 'The host agreed to this time. For another one, reply to your confirmation email, or cancel this and ask again.' : undefined,
              refundNote,
              action: cancelAsGuest.bind(null, token),
            }}
          />
        )}
      </GuestCard>
      {back}
    </div>
  )
}
