import type { Metadata } from 'next'
import Link from 'next/link'
import { calendarNameOf } from '@/lib/calendars/accounts'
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
import { Dots } from '@/components/booking/booking-list'
import { WhenRow } from '@/components/booking/when-row'
import { LinkLine } from '@/components/ui/link-pending'
import { PageHeader } from '@/components/ui/page-header'
import type { BookingAnswer, BookingStatus } from '@/db/schema'
import { workspacePlan } from '@/lib/billing/server'
import { fillIn, type AutoEmail } from '@/lib/booking/auto-emails'
import { clientLink } from '@/lib/booking/client-links'
import { placesTaken } from '@/lib/booking/group'
import { byText, hostSendsLink, isLink } from '@/lib/booking/meeting'
import { codeName } from '@/lib/booking/discount-codes'
import { formatCents, guestCanChange } from '@/lib/booking/policy'
import { reminderLabel } from '@/lib/booking/reminders'
import { formatAnswer } from '@/lib/booking/questions'
import { timeRange } from '@/lib/booking/when'
import { LOCATION_TYPES } from '@/lib/booking/schemas'
import { ANYONE_ELSE, manageUrl, otherHosts, timesToMoveTo } from '@/lib/booking/server'
import { leftText } from '@/lib/booking/sessions-left'
import { canAssignHosts, canChangeBooking } from '@/lib/roles'
import { createClient } from '@/lib/supabase/server'
import { isTimeZone } from '@/lib/time-zones'
import { requireWorkspace } from '@/lib/workspace'
import { acceptAsHost, cancelAsHost, declineAsHost, moveAsHost } from '../actions'
import { CancelForm } from './cancel-form'
import { ActionRow } from '@/components/ui/action-row'
import { choiceClass, Choices } from '../new/choices'
import { MoveForm } from './move-form'
import { NoShowButton } from './no-show'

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
  client_link_id: string | null
  hold_expires_at: string | null
  payment_status: string
  price_cents: number | null
  discount_cents: number | null
  discount_code_id: string | null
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
  calendar_account_id: string | null
  calendar_sync_error: string | null
  meeting_error: string | null
  cancelled_by: 'guest' | 'business' | null
  cancelled_at: string | null
  cancellation_note: string | null
  no_show_at: string | null
  created_at: string
  main_booking_id: string | null
  places: number | null
  session_id: string | null
  business: { name: string; timezone: string; kind: 'personal' | 'business' } | null
  page: { emails: AutoEmail[] } | null
}

const COLUMNS = 'id, added_by, client_link_id, needs_approval, approved_at, hold_expires_at, places, session_id, business_id, booking_page_id, host_membership_id, host_user_id, title, starts_at, ends_at, status, payment_status, price_cents, discount_cents, discount_code_id, guest_name, guest_email, guest_phone, other_guests, guest_notes, guest_timezone, answers, location_type, location_detail, google_event_id, calendar_account_id, calendar_sync_error, meeting_error, cancelled_by, cancelled_at, cancellation_note, no_show_at, created_at, main_booking_id, business:businesses(name, timezone, kind), page:booking_pages(emails)'

type Guest = Pick<Row, 'id' | 'guest_name' | 'guest_email' | 'guest_phone' | 'payment_status' | 'cancelled_by' | 'no_show_at'> & { status: 'confirmed' | 'cancelled' | 'pending_payment' }

function Detail({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 text-sm break-words whitespace-pre-line">{children}</dd>
    </div>
  )
}

/** One booking (D-082). */
export default async function BookingDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; move?: string; to?: string }> }) {
  const { user, business, workspaces } = await requireWorkspace()
  const [{ id }, { done, move, to: wanted }] = await Promise.all([params, searchParams])
  if (!z.uuid().safeParse(id).success) notFound()
  const supabase = await createClient()
  // Row-level security decides who can see it: people in its business. Sessions from the old coaching tools have no page (D-136).
  const { data: b, error } = await supabase.from('bookings').select(COLUMNS).eq('id', id).is('coaching_client_id', null).or('status.in.(confirmed,cancelled),needs_approval.is.true').maybeSingle<Row>()
  if (error) return <Alert variant="destructive"><AlertDescription>Couldn’t load this booking. Refresh the page to try again.</AlertDescription></Alert>
  if (!b?.business) notFound()
  // One of several hosts' own row (D-095). Everything about the booking is on the main one.
  if (b.main_booking_id) redirect(`/app/bookings/${b.main_booking_id}`)
  const { data: others } = await supabase.from('bookings').select('host_membership_id, host_user_id, calendar_sync_error').eq('main_booking_id', b.session_id ?? b.id).order('id').returns<Pick<Row, 'host_membership_id' | 'host_user_id' | 'calendar_sync_error'>[]>()
  const hosting = [b, ...(others ?? [])]
  // Who has a place in a group session (D-102), and who gave theirs up.
  const { data: guests } = b.places ? await supabase.from('bookings').select('id, guest_name, guest_email, guest_phone, payment_status, cancelled_by, no_show_at, status').eq('session_id', b.id).in('status', ['confirmed', 'cancelled', 'pending_payment']).order('created_at').returns<Guest[]>() : { data: null }
  const coming = (guests ?? []).filter((g) => g.status === 'confirmed')

  const { data: adder } = b.added_by && b.added_by !== user.id ? await supabase.from('profiles').select('full_name').eq('id', b.added_by).maybeSingle<{ full_name: string | null }>() : { data: null }

  const { contacts } = (await workspacePlan(business.id)).limits
  // Booked with a client link (D-137).
  const link = b.client_link_id ? await clientLink(b.client_link_id) : null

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
  const badge = asked ? 'Waiting for an answer' : unpaid ? 'Waiting for payment' : ranOut ? (neverBooked ? 'Ran out' : 'Not paid in time') : cancelled ? (!neverBooked ? 'Cancelled' : b.cancelled_by === 'guest' ? 'Request taken back' : 'Declined') : b.no_show_at ? 'No-show' : past ? 'Past' : start <= now ? 'Happening now' : 'Upcoming'
  const canChange = hosting.some((h) => canChangeBooking(user, workspaces, { businessId: b.business_id, hostUserId: h.host_user_id }))
  const elsewhere = b.business_id !== business.id
  const personal = b.business.kind === 'personal'
  const people = personal ? [] : await coachOptions(b.business_id)
  const hosts = hosting.map((h) => (h.host_user_id === user.id ? 'You' : people.find((p) => p.id === h.host_membership_id)?.name ?? 'Former member')).sort((x, y) => Number(y === 'You') - Number(x === 'You'))
  // Your own calendar is the one you can do something about.
  const syncError = hosting.find((h) => h.host_user_id === user.id)?.calendar_sync_error ?? b.calendar_sync_error

  const inZone = (timeZone: string) => {
    const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(start)
    return { day, text: timeRange(start, end, timeZone, { zone: true }) }
  }
  const moment = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: b.business!.timezone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
  const here = inZone(b.business.timezone)
  const there = isTimeZone(b.guest_timezone) ? inZone(b.guest_timezone) : null
  // Their own time, and their own day when that's different too.
  const guestTime = there && there.text !== here.text ? `${there.day === here.day ? '' : `${there.day}, `}${there.text}` : null
  const price = b.price_cents ? formatCents(b.price_cents) : null
  const payment = !price ? null
    : b.payment_status === 'refunded' ? `${price}, refunded`
    : b.payment_status === 'refund_failed' ? `${price}. The refund didn’t go through, so refund it in Stripe.`
    : b.payment_status === 'paid' ? (cancelled ? `${price} paid, not refunded` : `${price} paid`) : null
  const discount = b.discount_cents ? [b.discount_code_id && await codeName(b.discount_code_id), `${formatCents(b.discount_cents)} off`].filter(Boolean).join(', ') : null
  const joinUrl = isLink(b.location_detail) ? b.location_detail : null
  const sendsLink = hostSendsLink({ locationType: b.location_type, locationDetail: b.location_detail })
  const locationLabel = LOCATION_TYPES.find((l) => l.value === b.location_type)?.label ?? 'Meeting'
  // They can't move a booking its host agreed to one time for (D-105).
  const guestLink = upcoming && canChange && b.booking_page_id && !b.needs_approval && guestCanChange(start, now) ? manageUrl(b.id) : undefined
  // Moving checks the host's calendar, so it only happens once someone asks.
  const canMove = upcoming && canChange && Boolean(b.guest_email) && !b.session_id && guestCanChange(start, now)
  const moving = canMove && move === '1'
  // Owners and administrators can give it to someone else too (D-151).
  const booking = { id: b.id, businessId: b.business_id, startsAt: start, endsAt: end, bookingPageId: b.booking_page_id, hostMembershipId: b.host_membership_id }
  const inCharge = workspaces.some((w) => w.businessId === b.business_id && canAssignHosts(w.role))
  const instead = canMove && inCharge && !personal ? await otherHosts(booking) : []
  const inTurn = instead.filter((p) => p.inTurn)
  const to = wanted === ANYONE_ELSE && inTurn.length > 1 ? wanted : instead.find((p) => p.id === wanted)?.id
  const times = moving ? await timesToMoveTo(booking, now, undefined, to) : null
  const back = `/app/bookings${cancelled || ranOut ? '?tab=cancelled' : past ? '?tab=past' : ''}`
  const firstName = b.guest_name.split(' ')[0]
  // Whether they came (D-158), once it has started, and what happens by itself if they didn't.
  const started = b.status === 'confirmed' && start <= now
  const missedEmail = b.page?.emails.find((e) => e.on === 'no_show')

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <PageHeader
        title={b.places ? b.title : `${b.title} with ${b.guest_name}`}
        back={{ href: elsewhere ? `${back}${back.includes('?') ? '&' : '?'}view=mine` : back, label: 'Bookings' }}
        actions={<StatusBadge tone={upcoming ? 'success' : asked || unpaid ? 'warning' : 'neutral'}>{badge}</StatusBadge>}
      >
        {elsewhere && <p>{b.business.name}</p>}
        {b.session_id && <p>One place at a group event. <Link href={`/app/bookings/${b.session_id}`} className="text-primary hover:underline">See the whole session</Link></p>}
      </PageHeader>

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
      {done === 'given' && upcoming && <Alert variant="success"><AlertDescription>{hosts[0] === 'You' ? 'You’re' : `${hosts[0]} is`} hosting this now, and we’ve emailed {b.guest_name}.</AlertDescription></Alert>}
      {upcoming && b.meeting_error && <Alert variant="warning"><AlertDescription>{b.meeting_error}</AlertDescription></Alert>}
      {(upcoming || (cancelled && end > now)) && syncError && <Alert variant="warning"><AlertDescription>{syncError}</AlertDescription></Alert>}

      {upcoming && canChange && sendsLink && b.guest_email && (
        <Alert><AlertDescription>
          <p>{firstName} is expecting an email from you with a meeting link. To have links made for you, <Link href="/app/settings/integrations" className="text-primary font-medium hover:underline">connect Google Calendar</Link>.</p>
          <Button asChild variant="outline" size="sm" className="mt-1.5"><a href={`mailto:${b.guest_email}?subject=${encodeURIComponent(`Meeting link: ${b.title}`)}`}>Email {firstName}</a></Button>
        </AlertDescription></Alert>
      )}

      {asked && (
        <Card>
          <CardHeader>
            <CardTitle>{firstName} is waiting for an answer</CardTitle>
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
        <CardContent className="grid grid-cols-1 gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <WhenRow start={start} end={end} timeZone={b.business.timezone}>
              {guestTime && <p className="text-muted-foreground text-sm">{guestTime} for {firstName}</p>}
            </WhenRow>
            {upcoming && joinUrl && <Button asChild className="max-sm:w-full"><a href={joinUrl} target="_blank" rel="noreferrer"><Video aria-hidden="true" /> Join</a></Button>}
          </div>
          <dl className="grid gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-2">
            {b.places ? <Detail label="Guests">{cancelled ? `Group event for up to ${b.places}` : placesTaken(coming.length, b.places)}</Detail> : <Detail label="Guest">
              <span className="font-medium">{b.guest_name}</span>
              {b.guest_email && <a href={`mailto:${b.guest_email}`} className="text-primary block break-all hover:underline">{b.guest_email}</a>}
              {b.guest_phone && <span className="block"><PhoneLink number={b.guest_phone} /></span>}
              {b.guest_email && !elsewhere && contacts && <Link href={`/app/contacts/${b.id}`} className="text-primary mt-1 block hover:underline">Everything they’ve booked, and your notes</Link>}
            </Detail>}
            {/* A cancelled booking's meeting is gone, so its link leads nowhere. */}
            {(cancelled || ranOut) && joinUrl ? <Detail label="Where">{locationLabel}</Detail> : (
              <Detail label={locationLabel}>
                {joinUrl ? <a href={joinUrl} target="_blank" rel="noreferrer" className="text-primary break-all hover:underline">{joinUrl}</a> : sendsLink ? 'You send the link' : b.location_detail || 'No details added'}
              </Detail>
            )}
            {b.other_guests.length > 0 && <Detail label={b.status === 'confirmed' || (cancelled && !neverBooked) ? 'Also invited' : 'Wants to bring'}>{b.other_guests.map((email) => <a key={email} href={`mailto:${email}`} className="text-primary block break-all hover:underline">{email}</a>)}</Detail>}
            {!personal && <Detail label={hosts.length > 1 ? 'Hosts' : 'Host'}>{new Intl.ListFormat('en').format(hosts)}</Detail>}
            {payment && <Detail label="Payment">{b.payment_status === 'refund_failed' && <TriangleAlert className="text-warning mr-1 inline size-4 align-text-bottom" aria-hidden="true" />}{payment}</Detail>}
            {discount && <Detail label="Discount code">{discount}</Detail>}
            {link?.oneOff && <Detail label="Booked with">Your one-off link</Detail>}
            {link && !link.oneOff && <Detail label="Booked with their client link">{link.endedAt ? 'Turned off since' : leftText(link)}</Detail>}
            {(b.answers ?? []).map((a) => <Detail key={a.questionId} label={a.label} wide>{formatAnswer(a.value)}</Detail>)}
            {b.guest_notes && <Detail label={`Note from ${firstName}`} wide>{b.guest_notes}</Detail>}
            {b.cancellation_note && <Detail label={`Message sent to ${b.places ? 'everyone' : firstName}`} wide>{b.cancellation_note}</Detail>}
          </dl>
          <Dots className="border-t pt-4 text-xs">{[
            `${b.places ? 'First booked' : b.needs_approval && !b.added_by ? 'Requested' : 'Booked'} ${moment(b.created_at)}${b.added_by ? ` by ${b.added_by === user.id ? 'you' : adder?.full_name ?? 'someone on your team'}` : ''}`,
            b.approved_at && !b.added_by && `Accepted ${moment(b.approved_at)}`,
            cancelled && b.cancelled_at && `${!neverBooked ? 'Cancelled' : b.cancelled_by === 'guest' ? 'Taken back' : 'Declined'} ${moment(b.cancelled_at)}${b.cancelled_by === 'guest' ? (b.places ? ', when the last guest cancelled' : ` by ${b.guest_name}`) : personal && b.cancelled_by ? ' by you' : b.cancelled_by ? ' by the host or an administrator' : ''}`,
            upcoming && b.google_event_id && `On ${await calendarNameOf(b.calendar_account_id)}`,
          ]}</Dots>
        </CardContent>
      </Card>

      {guests && guests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{upcoming ? 'Who’s coming' : 'Guests'}</CardTitle>
            <CardDescription>Guests never see who else is coming.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {guests.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 text-sm">
                    <p className={g.status === 'cancelled' ? 'text-muted-foreground line-through' : 'font-medium'}>
                      {g.status === 'pending_payment' ? g.guest_name : <Link href={`/app/bookings/${g.id}`} className="break-words hover:underline">{g.guest_name}</Link>}
                    </p>
                    <p className="text-muted-foreground break-all">{g.guest_email}</p>
                    {g.guest_phone && <p><PhoneLink number={g.guest_phone} /></p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {g.no_show_at && <Badge variant="outline">No-show</Badge>}
                    {started && canChange && g.status === 'confirmed' && <NoShowButton id={g.id} name={g.guest_name} marked={Boolean(g.no_show_at)} small />}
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

      {(canMove || ((upcoming || unpaid || started) && canChange && !(started && past && b.places))) && (
        <Card id="move" className="py-0">
          <div className="divide-y">
            {started && canChange && !b.places && (
              <ActionRow title={b.no_show_at ? `${firstName} didn’t show up` : `Didn’t ${firstName} show up?`} action={<NoShowButton id={b.id} name={b.guest_name} marked={Boolean(b.no_show_at)} />}>
                {b.no_show_at && `Marked ${moment(b.no_show_at)}. `}
                {missedEmail && b.guest_email
                  ? `They get your email “${fillIn(missedEmail.subject, { guestName: b.guest_name, title: b.title, hostName: '', businessName: b.business.name })}” ${missedEmail.minutes ? `${reminderLabel(missedEmail.minutes)} after you mark it` : 'once you mark it'}.`
                  : !b.no_show_at && `Mark it for your own records. ${firstName} isn’t told.`}
              </ActionRow>
            )}
            {canMove && (moving && times
              ? (
                <div className="grid grid-cols-1 gap-4 px-5 py-5">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <h2 className="font-semibold whitespace-nowrap">{instead.length ? 'Change the time or host' : 'Pick a new time'}</h2>
                    <Button asChild variant="ghost" size="sm" className="-mr-3"><Link href={`/app/bookings/${b.id}`} scroll={false}>{instead.length ? 'Keep it as it is' : 'Keep this one'}</Link></Button>
                  </div>
                  {instead.length > 0 && (
                    <Choices label="Host">
                      {[
                        { id: undefined, label: hosts[0] === 'You' ? 'You' : hosts[0] },
                        ...(inTurn.length > 1 ? [{ id: ANYONE_ELSE, label: 'Whoever else is free' }] : []),
                        ...instead.map((p) => ({ id: p.id, label: p.name })),
                      ].map((o) => <Link key={o.id ?? 'now'} href={`/app/bookings/${b.id}?move=1${o.id ? `&to=${o.id}` : ''}`} scroll={false} prefetch={false} aria-current={o.id === to ? 'true' : undefined} className={choiceClass(o.id === to)}>{o.label}<LinkLine /></Link>)}
                    </Choices>
                  )}
                  {times.starts.length > 0
                    ? <MoveForm key={to ?? ''} to={to} now={start.toISOString()} starts={times.starts.map((s) => s.toISOString())} tz={b.business.timezone} guestName={firstName} guestZone={isTimeZone(b.guest_timezone) ? b.guest_timezone : null} action={moveAsHost.bind(null, b.id)} />
                    : <p className="text-sm">{times.calendarUnavailable ? 'Google Calendar can’t be checked right now, so we can’t show free times. Try again in a few minutes.' : 'No free times in the next 60 days.'}</p>}
                </div>
              )
              : (
                <ActionRow title={instead.length ? 'Move it or change the host' : 'Move it'} action={<Button asChild variant="outline" size="sm"><Link href={`/app/bookings/${b.id}?move=1`} scroll={false}>{instead.length ? 'Change it' : 'Pick a new time'}</Link></Button>}>
                  {b.needs_approval ? `Only you can, because you agreed to this time. We’ll email ${firstName}.` : `We’ll email ${firstName} the new ${instead.length ? 'details' : 'time'}.`}
                </ActionRow>
              ))}
            {canMove && guestLink && !moving && (
              <ActionRow title={`Let ${firstName} change it`} action={<CopyButton text={guestLink} describe={`Copy ${firstName}’s private link`} />}>
                With their private link, they can pick any time you’re free, or cancel.
              </ActionRow>
            )}
            {(upcoming || unpaid) && canChange && (
              <CancelForm hosts={hosts.filter((h) => h !== 'You' && h !== 'Former member')} action={cancelAsHost.bind(null, b.id)} guestName={b.guest_name} group={b.places ? coming.length : undefined} refund={b.places ? (coming.some((g) => g.payment_status === 'paid') ? 'paid' : null) : b.payment_status === 'paid' ? price : null}
                hint={b.session_id ? `This only cancels ${firstName}’s place. Everyone else keeps theirs.` : b.places ? 'To cancel one guest’s place instead, open their name above.' : `We’ll email ${firstName}, and you can say why.`} />
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
