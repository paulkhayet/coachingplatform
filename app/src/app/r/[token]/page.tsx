import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AnswerRequest } from '@/components/booking/answer-request'
import { PhoneLink } from '@/components/phone-link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { whenText } from '@/lib/booking/emails'
import { byText } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { formatAnswer } from '@/lib/booking/questions'
import { requestFromLink } from '@/lib/booking/server'
import { isTimeZone } from '@/lib/time-zones'
import { acceptByLink, declineByLink } from './actions'

export const metadata: Metadata = { title: 'Booking request', robots: { index: false } }
export const dynamic = 'force-dynamic'

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 break-words whitespace-pre-line">{children}</dd>
    </div>
  )
}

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

  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="break-words">{state ? state.title : `${b.guestName} asked to book ${b.title}`}</CardTitle>
          <CardDescription>{state ? state.text : `Accept or decline by ${byText(b.holdExpiresAt!, business.timezone)}. We’re holding the time until then.`}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 text-sm">
          <dl className="grid gap-4">
            {state && <Detail label="What">{b.title} with {b.guestName}</Detail>}
            <Detail label="When">{when}</Detail>
            {waiting && <>
              {guestTime && guestTime !== when && <Detail label={`${b.guestName.split(' ')[0]}’s time`}>{guestTime}</Detail>}
              <Detail label="Guest">{b.guestName}{b.guestEmail && <><br /><a href={`mailto:${b.guestEmail}`} className="text-primary break-all hover:underline">{b.guestEmail}</a></>}{b.guestPhone && <><br /><PhoneLink number={b.guestPhone} /></>}</Detail>
              {b.otherGuests.length > 0 && <Detail label="Wants to bring">{b.otherGuests.join('\n')}</Detail>}
              {b.answers.map((a) => <Detail key={a.questionId} label={a.label}>{formatAnswer(a.value)}</Detail>)}
              {b.guestNotes && <Detail label="Note">{b.guestNotes}</Detail>}
            </>}
          </dl>
          {waiting && <AnswerRequest accept={acceptByLink.bind(null, token)} decline={declineByLink.bind(null, token)} guestName={b.guestName.split(' ')[0]} price={price} />}
          <Link href={`/app/bookings/${b.id}`} className="text-primary justify-self-start text-xs hover:underline">Open in schedulefa.st</Link>
        </CardContent>
      </Card>
    </div>
  )
}
