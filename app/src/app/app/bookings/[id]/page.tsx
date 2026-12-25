import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { TriangleAlert, Video } from 'lucide-react'
import { z } from 'zod'
import { coachOptions } from '@/app/app/booking-pages/hosts'
import { CopyButton } from '@/components/copy-button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PhoneLink } from '@/components/phone-link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AnswerRequest } from '@/components/booking/answer-request'
import type { BookingAnswer, BookingStatus } from '@/db/schema'
import { placesTaken } from '@/lib/booking/group'
import { byText, isLink } from '@/lib/booking/meeting'
import { formatCents, guestCanChange } from '@/lib/booking/policy'
import { formatAnswer } from '@/lib/booking/questions'
import { LOCATION_TYPES } from '@/lib/booking/schemas'
import { manageUrl, timesToMoveTo } from '@/lib/booking/server'
import { canChangeBooking } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import { isTimeZone } from '@/lib/time-zones'
import { requireWorkspace } from '@/lib/workspace'
import { acceptAsHost, cancelAsHost, declineAsHost, moveAsHost } from '../actions'
import { CancelForm } from './cancel-form'
import { MoveForm } from './move-form'

export const metadata: Metadata = { title: 'Booking' }

type Row = {
  id: string
  business_id: string
  booking_page_id: string | null
  host_membership_id: string
  host_user_id: string
  title: string
  starts_at: string
  ends_at: string
  status: BookingStatus
  needs_approval: boolean
  approved_at: string | null
  /** Who booked it for the guest (D-106). */
  added_by: string | null
  hold_expires_at: string | null
  payment_status: string
  price_cents: number | null
  guest_name: string
  guest_email: string | null
  guest_phone: string | null
  other_guests: string[]
  guest_notes: string | null
  guest_timezone: string | null
  answers: BookingAnswer[] | null
  location_type: string
  location_detail: string | null
  google_event_id: string | null
  calendar_sync_error: string | null
  meeting_error: string | null
  cancelled_by: 'guest' | 'business' | null
  cancelled_at: string | null
  cancellation_note: string | null
  created_at: string
  coaching_client_id: string | null
  main_booking_id: string | null
  places: number | null
  session_id: string | null
  business: { name: string; timezone: string; kind: 'personal' | 'business' } | null
}

const COLUMNS = 'id, added_by, needs_approval, approved_at, hold_expires_at, places, session_id, business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, status, payment_status, price_cents, guest_name, guest_email, guest_phone, other_guests, guest_notes, guest_timezone, answers, location_type, location_detail, google_event_id, calendar_sync_error, meeting_error, cancelled_by, cancelled_at, cancellation_note, created_at, coaching_client_id, main_booking_id, business:businesses(name, timezone, kind)'

type Guest = Pick<Row, 'id' | 'guest_name' | 'guest_email' | 'guest_phone' | 'payment_status' | 'cancelled_by'> & { status: 'confirmed' | 'cancelled' | 'pending_payment' }

function Detail({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 text-sm break-words whitespace-pre-line">{children}</dd>
    </div>
  )
}

/** One booking made through a booking page (D-082). Coaching sessions have their own page. */
export default async function BookingDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; move?: string }> }) {
  const { user, business, workspaces } = await requireWorkspace()
  const [{ id }, { done, move }] = await Promise.all([params, searchParams])
  if (!z.uuid().safeParse(id).success) notFound()
  const supabase = await createClient()
  // Row-level security decides who can see it: people in its business.
  const { data: b, error } = await supabase.from('bookings').select(COLUMNS).eq('id', id).or('status.in.(confirmed,cancelled),needs_approval.is.true').maybeSingle<Row>()
  if (error) return <Alert variant="destructive"><AlertDescription>Couldn’t load this booking. Refresh the page to try again.</AlertDescription></Alert>
  if (!b?.business) notFound()
  if (b.coaching_client_id) redirect(`/app/bookings/coaching/${b.id}`)
  // One of several hosts' own row (D-095). Everything about the booking is on the main one.
  if (b.main_booking_id) redirect(`/app/bookings/${b.main_booking_id}`)
  const { data: others } = await supabase.from('bookings').select('host_membership_id, host_user_id, calendar_sync_error').eq('main_booking_id', b.session_id ?? b.id).order('id').returns<Pick<Row, 'host_membership_id' | 'host_user_id' | 'calendar_sync_error'>[]>()
  const hosting = [b, ...(others ?? [])]
  // Who has a place in a group session (D-102), and who gave theirs up.
  const { data: guests } = b.places ? await supabase.from('bookings').select('id, guest_name, guest_email, guest_phone, payment_status, cancelled_by, status').eq('session_id', b.id).in('status', ['confirmed', 'cancelled', 'pending_payment']).order('created_at').returns<Guest[]>() : { data: null }
  const coming = (guests ?? []).filter((g) => g.status === 'confirmed')

  const { data: adder } = b.added_by && b.added_by !== user.id ? await supabase.from('profiles').select('full_name').eq('id', b.added_by).maybeSingle<{ full_name: string | null }>() : { data: null }

  const now = new Date()
  const start = new Date(b.starts_at)
  const end = new Date(b.ends_at)
  const cancelled = b.status === 'cancelled'
  // It began as a request (D-105). Until it's accepted, and paid for if it costs money, it isn't a booking.
  const held = b.hold_expires_at !== null && new Date(b.hold_expires_at) > now
  const asked = b.status === 'requested' && held
  const unpaid = b.status === 'pending_payment' && held
  const ranOut = b.status !== 'confirmed' && !cancelled && !held
  const neverBooked = b.needs_approval && !b.approved_at
  const past = b.status === 'confirmed' && end <= now
  const upcoming = b.status === 'confirmed' && !past
  const badge = asked ? 'Waiting for an answer' : unpaid ? 'Waiting for payment' : ranOut ? (neverBooked ? 'Ran out' : 'Not paid in time') : cancelled ? (!neverBooked ? 'Cancelled' : b.cancelled_by === 'guest' ? 'Request taken back' : 'Declined') : past ? 'Past' : start <= now ? 'Happening now' : 'Upcoming'
  const canChange = hosting.some((h) => canChangeBooking(user, workspaces, { businessId: b.business_id, hostUserId: h.host_user_id }))
  const elsewhere = b.business_id !== business.id
  const personal = b.business.kind === 'personal'
  const people = personal ? [] : await coachOptions(b.business_id)
  const hosts = hosting.map((h) => (h.host_user_id === user.id ? 'You' : people.find((p) => p.id === h.host_membership_id)?.name ?? 'Former member')).sort((x, y) => Number(y === 'You') - Number(x === 'You'))
  // Your own calendar is the one you can do something about.
  const syncError = hosting.find((h) => h.host_user_id === user.id)?.calendar_sync_error ?? b.calendar_sync_error

  const when = (timeZone: string) => {
    const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(start)
    const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
    const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(start).find((p) => p.type === 'timeZoneName')?.value ?? timeZone
    return `${day}\n${time.format(start)} – ${time.format(end)} ${zone}`
  }
  const moment = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: b.business!.timezone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
  const hostTime = when(b.business.timezone)
  const guestTime = isTimeZone(b.guest_timezone) ? when(b.guest_timezone) : null
  const price = b.price_cents ? formatCents(b.price_cents) : null
  const payment = !price ? null
    : b.payment_status === 'refunded' ? `${price}, refunded`
    : b.payment_status === 'refund_failed' ? `${price}. The refund didn’t go through, so refund it in Stripe.`
    : b.payment_status === 'paid' ? (cancelled ? `${price} paid, not refunded` : `${price} paid`) : null
  const joinUrl = isLink(b.location_detail) ? b.location_detail : null
  const locationLabel = LOCATION_TYPES.find((l) => l.value === b.location_type)?.label ?? 'Meeting'
  // They can't move a booking its host agreed to one time for (D-105).
  const guestLink = upcoming && canChange && b.booking_page_id && !b.needs_approval && guestCanChange(start, now) ? manageUrl(b.id) : undefined
  // Moving checks the host's calendar, so it only happens once someone asks.
  const canMove = upcoming && canChange && Boolean(b.guest_email) && !b.session_id && guestCanChange(start, now)
  const moving = canMove && move === '1'
  const times = moving ? await timesToMoveTo({ id: b.id, startsAt: start, endsAt: end, bookingPageId: b.booking_page_id, hostMembershipId: b.host_membership_id }, now) : null
  const back = `/app/bookings${cancelled || ranOut ? '?tab=cancelled' : past ? '?tab=past' : ''}`
  const firstName = b.guest_name.split(' ')[0]

  return (
    <div className="grid max-w-2xl gap-5">
      <div>
        <Link href={elsewhere ? `${back}${back.includes('?') ? '&' : '?'}view=mine` : back} className="text-muted-foreground text-sm hover:underline">← Bookings</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{b.places ? b.title : `${b.title} with ${b.guest_name}`}</h1>
          <StatusBadge tone={upcoming ? 'success' : asked || unpaid ? 'warning' : 'neutral'}>{badge}</StatusBadge>
        </div>
        {elsewhere && <p className="text-muted-foreground mt-1 text-sm">{b.business.name}</p>}
        {b.session_id && <p className="mt-1 text-sm">One place at a group event. <Link href={`/app/bookings/${b.session_id}`} className="text-primary hover:underline">See the whole session</Link></p>}
      </div>

      {done === 'cancelled' && cancelled && (
        <Alert variant={b.payment_status === 'refund_failed' ? 'warning' : 'success'}><AlertDescription>
          {b.places ? 'This session is cancelled, and we’ve emailed everyone who was coming.' : <>This booking is cancelled{b.guest_email ? `, and we’ve emailed ${b.guest_name}` : ''}.{b.payment_status === 'refunded' ? ' Their refund is on its way.' : b.payment_status === 'refund_failed' ? ' We couldn’t refund the payment, so refund it in Stripe.' : ''}</>}
          {b.places && (guests ?? []).some((g) => g.payment_status === 'refund_failed') && ' Some refunds didn’t go through, so make those in Stripe.'}
        </AlertDescription></Alert>
      )}
      {done === 'added' && upcoming && <Alert variant="success"><AlertDescription>{b.title} is booked, and we’ve emailed {b.guest_name} the confirmation.</AlertDescription></Alert>}
      {done === 'accepted' && (upcoming || unpaid) && <Alert variant="success"><AlertDescription>{upcoming ? `You accepted this, and we’ve emailed ${b.guest_name} the confirmation.` : `You accepted this, and we’ve emailed ${b.guest_name} a link to pay ${price}.`}</AlertDescription></Alert>}
      {done === 'declined' && cancelled && <Alert variant="success"><AlertDescription>You declined this, and we’ve emailed {b.guest_name}. The time is free again.</AlertDescription></Alert>}
      {done === 'moved' && upcoming && <Alert variant="success"><AlertDescription>This booking has a new time, and we’ve emailed {b.guest_name}.</AlertDescription></Alert>}
      {upcoming && b.meeting_error && <Alert variant="warning"><AlertDescription>{b.meeting_error}</AlertDescription></Alert>}
      {(upcoming || (cancelled && end > now)) && syncError && <Alert variant="warning"><AlertDescription>{syncError}</AlertDescription></Alert>}

      {asked && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{firstName} is waiting for an answer</CardTitle>
            <CardDescription>We’re holding this time until {byText(new Date(b.hold_expires_at!), b.business.timezone)}. If nobody answers by then, the request runs out and we tell {firstName}.</CardDescription>
          </CardHeader>
          <CardContent>
            {canChange
              ? <AnswerRequest accept={acceptAsHost.bind(null, b.id)} decline={declineAsHost.bind(null, b.id)} guestName={firstName} price={price ?? undefined} />
              : <p className="text-sm">Its host, an owner or an administrator can answer it.</p>}
          </CardContent>
        </Card>
      )}
      {unpaid && <Alert variant="info"><AlertDescription>{firstName} has until {byText(new Date(b.hold_expires_at!), b.business.timezone)} to pay {price}. It’s booked once they do.</AlertDescription></Alert>}
      {ranOut && <Alert variant="info"><AlertDescription>{neverBooked ? 'Nobody answered this request in time, so it isn’t booked.' : `${firstName} didn’t pay in time, so this isn’t booked.`} The time is free again.</AlertDescription></Alert>}

      <Card>
        <CardContent className="grid gap-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="When">{hostTime}</Detail>
            {guestTime && guestTime !== hostTime && <Detail label={`${firstName}’s time`}>{guestTime}</Detail>}
            {b.places ? <Detail label="Guests">{cancelled ? `Group event for up to ${b.places}` : placesTaken(coming.length, b.places)}</Detail> : <Detail label="Guest">
              {b.guest_name}
              {b.guest_email && <><br /><a href={`mailto:${b.guest_email}`} className="text-primary break-all hover:underline">{b.guest_email}</a></>}
              {b.guest_phone && <><br /><PhoneLink number={b.guest_phone} /></>}
            </Detail>}
            {b.other_guests.length > 0 && <Detail label={b.status === 'confirmed' || (cancelled && !neverBooked) ? 'Also invited' : 'Wants to bring'}>{b.other_guests.map((email) => <a key={email} href={`mailto:${email}`} className="text-primary block break-all hover:underline">{email}</a>)}</Detail>}
            {!personal && <Detail label={hosts.length > 1 ? 'Hosts' : 'Host'}>{new Intl.ListFormat('en').format(hosts)}</Detail>}
            {/* A cancelled booking's meeting is gone, so its link leads nowhere. */}
            {(cancelled || ranOut) && joinUrl ? <Detail label="Where">{locationLabel}</Detail> : (
              <Detail label={locationLabel}>
                {joinUrl ? <a href={joinUrl} target="_blank" rel="noreferrer" className="text-primary break-all hover:underline">{joinUrl}</a> : b.location_detail || 'No details added'}
              </Detail>
            )}
            {payment && <Detail label="Payment">{b.payment_status === 'refund_failed' && <TriangleAlert className="text-warning mr-1 inline size-4 align-text-bottom" aria-hidden="true" />}{payment}</Detail>}
            {(b.answers ?? []).map((a) => <Detail key={a.questionId} label={a.label} wide>{formatAnswer(a.value)}</Detail>)}
            {b.guest_notes && <Detail label={`Note from ${firstName}`} wide>{b.guest_notes}</Detail>}
            <Detail label={b.places ? 'First booked' : b.needs_approval && !b.added_by ? 'Requested' : 'Booked'}>{moment(b.created_at)}{b.added_by && ` by ${b.added_by === user.id ? 'you' : adder?.full_name ?? 'someone on your team'}`}</Detail>
            {upcoming && b.google_event_id && <Detail label="Google Calendar">Added</Detail>}
            {b.approved_at && !b.added_by && <Detail label="Accepted">{moment(b.approved_at)}</Detail>}
            {cancelled && b.cancelled_at && <Detail label={!neverBooked ? 'Cancelled' : b.cancelled_by === 'guest' ? 'Taken back' : 'Declined'}>{moment(b.cancelled_at)}{b.cancelled_by === 'guest' ? (b.places ? ', when the last guest cancelled' : ` by ${b.guest_name}`) : personal && b.cancelled_by ? ' by you' : b.cancelled_by ? ' by the host or an administrator' : ''}</Detail>}
            {b.cancellation_note && <Detail label={`Message sent to ${b.places ? 'everyone' : firstName}`} wide>{b.cancellation_note}</Detail>}
          </dl>
          {upcoming && joinUrl && <Button asChild className="justify-self-start"><a href={joinUrl} target="_blank" rel="noreferrer"><Video aria-hidden="true" /> Join</a></Button>}
        </CardContent>
      </Card>

      {guests && guests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{upcoming ? 'Who’s coming' : 'Guests'}</CardTitle>
            <CardDescription>Guests never see who else is coming.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {guests.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 text-sm">
                    <p className={g.status === 'cancelled' ? 'text-muted-foreground line-through' : 'font-medium'}>
                      {g.status === 'pending_payment' ? g.guest_name : <Link href={`/app/bookings/${g.id}`} className="break-words hover:underline">{g.guest_name}</Link>}
                    </p>
                    <p className="text-muted-foreground text-xs break-all">{g.guest_email}</p>
                    {g.guest_phone && <p className="text-xs"><PhoneLink number={g.guest_phone} /></p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {g.status === 'pending_payment' && <Badge variant="outline">Paying now</Badge>}
                    {g.status === 'cancelled' && <Badge variant="outline">{g.cancelled_by === 'guest' ? 'Cancelled' : 'Cancelled by the host'}</Badge>}
                    {g.payment_status === 'paid' && <Badge variant="accent">Paid</Badge>}
                    {g.payment_status === 'refunded' && <Badge variant="outline">Refunded</Badge>}
                    {g.payment_status === 'refund_failed' && <Badge variant="outline" className="text-warning"><TriangleAlert /> Refund failed</Badge>}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {canMove && (
        <Card id="move">
          <CardHeader>
            <CardTitle className="text-base">Need a different time?</CardTitle>
            {!moving && <CardDescription>{b.needs_approval ? `Only you can move it, because you agreed to this time. We’ll email ${firstName}.` : `Move it yourself${guestLink ? `, or let ${firstName} choose` : ''}.`}</CardDescription>}
          </CardHeader>
          <CardContent className="grid gap-4">
            {times ? (
              <>
                {times.starts.length > 0
                  ? <MoveForm starts={times.starts.map((s) => s.toISOString())} tz={b.business.timezone} guestName={firstName} guestZone={isTimeZone(b.guest_timezone) ? b.guest_timezone : null} action={moveAsHost.bind(null, b.id)} />
                  : <p className="text-sm">{times.calendarUnavailable ? 'Google Calendar can’t be checked right now, so we can’t show free times. Try again in a few minutes.' : 'No free times in the next 60 days.'}</p>}
                <Link href={`/app/bookings/${b.id}`} scroll={false} className="text-muted-foreground justify-self-start text-sm hover:underline">Keep the current time</Link>
              </>
            ) : (
              <>
                <Button asChild variant="outline" className="justify-self-start"><Link href={`/app/bookings/${b.id}?move=1`} scroll={false}>Pick a new time</Link></Button>
                {guestLink && (
                  <div className="grid min-w-0 gap-1.5">
                    <p className="text-muted-foreground text-sm">With their private link, {firstName} can pick any time you’re free, or cancel.</p>
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                      <span className="text-muted-foreground min-w-0 flex-1 basis-40 truncate font-mono text-xs">{guestLink.replace(/^https?:\/\/(www\.)?/, '')}</span>
                      <CopyButton text={guestLink} />
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
      {(upcoming || unpaid) && canChange && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cancel</CardTitle>
            {b.session_id && <CardDescription>This only cancels {firstName}’s place. Everyone else keeps theirs.</CardDescription>}
            {b.places && <CardDescription>To cancel one guest’s place instead, open their name above.</CardDescription>}
          </CardHeader>
          <CardContent className="grid">
            <CancelForm hosts={hosts.filter((h) => h !== 'You' && h !== 'Former member')} action={cancelAsHost.bind(null, b.id)} guestName={b.guest_name} group={b.places ? coming.length : undefined} refund={b.places ? (coming.some((g) => g.payment_status === 'paid') ? 'paid' : null) : b.payment_status === 'paid' ? price : null} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
