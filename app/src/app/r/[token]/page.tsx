import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarX2, Clock, CircleCheck, MessageSquareText, UserRound, Users } from 'lucide-react'
import { AnswerRequest } from '@/components/booking/answer-request'
import { DetailRow, Details, GuestCard, StatusHeader } from '@/components/booking/guest-frame'
import { WhenRow } from '@/components/booking/when-row'
import { PhoneLink } from '@/components/phone-link'
import { whenText } from '@/lib/booking/emails'
import { byText } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { formatAnswer } from '@/lib/booking/questions'
import { requestFromLink } from '@/lib/booking/server'
import { isTimeZone } from '@/lib/time-zones'
import { acceptByLink, declineByLink } from './actions'

export const metadata: Metadata = { title: 'Booking request', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** Where a host's email takes them to answer a request (D-105). Opening it changes nothing: mail software opens links by itself. */
export default async function RequestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const found = await requestFromLink(token)
  if (!found) notFound()
  const { booking: b, business } = found
  const now = new Date()
  const waiting = b.status === 'requested' && b.holdExpiresAt! > now
  const price = b.priceCents ? formatCents(b.priceCents) : undefined
  const guestTime = isTimeZone(b.guestTimezone) ? whenText(b.startsAt, b.endsAt, b.guestTimezone) : null
  const when = whenText(b.startsAt, b.endsAt, business.timezone)
  const state = waiting ? null
    : b.status === 'confirmed' ? { title: 'This is booked', text: `${b.guestName} has been emailed the confirmation.` }
    : b.status === 'pending_payment' && b.holdExpiresAt! > now ? { title: 'Accepted', text: `We’ve asked ${b.guestName} to pay ${price}. It’s booked once they do, and we’ll email you.` }
    : b.status === 'cancelled' ? (b.approvedAt ? { title: 'This was cancelled', text: 'It was accepted first, and then called off.' }
      : b.cancelledBy === 'guest' ? { title: 'Request taken back', text: `${b.guestName} doesn’t want this time any more.` }
      : { title: 'Request declined', text: `${b.guestName} has been told, and the time is free again.` })
    : { title: 'This request ran out', text: b.approvedAt ? `${b.guestName} didn’t pay in time, so it isn’t booked.` : 'Nobody answered in time, so it isn’t booked.' }

  const booked = b.status === 'confirmed' || (b.status === 'pending_payment' && b.holdExpiresAt! > now)
  const first = b.guestName.split(' ')[0]

  return (
    <div className="grid grid-cols-1 gap-6">
      <GuestCard>
        <StatusHeader icon={waiting ? Clock : booked ? CircleCheck : CalendarX2} tone={waiting ? 'waiting' : booked ? 'success' : 'plain'} title={state ? state.title : `${b.guestName} asked to book ${b.title}`}>
          {state ? state.text : `Accept or decline by ${byText(b.holdExpiresAt!, business.timezone)}. We’re holding the time until then.`}
        </StatusHeader>
        <Details>
          <WhenRow start={b.startsAt} end={b.endsAt} timeZone={business.timezone}>
            {waiting && guestTime && guestTime !== when && <p className="text-muted-foreground text-xs">{guestTime} for {first}</p>}
          </WhenRow>
          {state && <DetailRow icon={UserRound}><p className="break-words">{b.title} with {b.guestName}</p></DetailRow>}
          {waiting && <>
            <DetailRow icon={UserRound} label="Guest">
              <p className="break-words">{b.guestName}</p>
              {b.guestEmail && <p><a href={`mailto:${b.guestEmail}`} className="text-primary break-all hover:underline">{b.guestEmail}</a></p>}
              {b.guestPhone && <p><PhoneLink number={b.guestPhone} /></p>}
            </DetailRow>
            {b.otherGuests.length > 0 && <DetailRow icon={Users} label="Wants to bring"><p className="break-words whitespace-pre-line">{b.otherGuests.join('\n')}</p></DetailRow>}
            {b.answers.map((a) => <DetailRow key={a.questionId} icon={MessageSquareText} label={a.label}><p className="break-words whitespace-pre-line">{formatAnswer(a.value)}</p></DetailRow>)}
            {b.guestNotes && <DetailRow icon={MessageSquareText} label="Note"><p className="break-words whitespace-pre-line">{b.guestNotes}</p></DetailRow>}
          </>}
        </Details>
        {waiting && <AnswerRequest accept={acceptByLink.bind(null, token)} decline={declineByLink.bind(null, token)} guestName={first} price={price} wide />}
      </GuestCard>
      <Link href={`/app/bookings/${b.id}`} className="text-muted-foreground hover:text-foreground justify-self-center text-sm hover:underline">Open in schedulefa.st</Link>
    </div>
  )
}
