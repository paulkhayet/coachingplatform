import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, CalendarCheck, Circle, CircleCheck, ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BookingDays, RequestList, type BookingItem, type RequestItem } from '@/components/booking/booking-list'
import { HelpLink } from '@/components/help/help-link'
import { CopyButton } from '@/components/copy-button'
import { Optional } from '@/components/ui/field'
import { PageHeader } from '@/components/ui/page-header'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { canManagePayments, canManageTeam } from '@/lib/roles'
import { siteUrl } from '@/lib/env'
import { bookingPath } from '@/lib/booking/links'
import { openTo } from '@/lib/calendars'
import { hasActive, lookupAccounts } from '@/lib/calendars/accounts'
import { stripeLivemode } from '@/lib/stripe/server'
import { zoomForHost } from '@/lib/zoom/server'
import { workspacePlan } from '@/lib/billing/server'
import { placesTaken } from '@/lib/booking/group'
import { hostSendsLink } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import { guestCounts } from '@/lib/booking/server'
import { zonedParts, zonedTime } from '@/lib/slots'
import { timeZoneLabel } from '@/lib/time-zones'

export const metadata: Metadata = { title: 'Today' }

function greeting(tz: string) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date()))
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

interface Step {
  label: string
  detail: string
  done: boolean
  href: string
  action: string
  optional?: boolean
}

type Call = { id: string; title: string; guest_name: string; starts_at: string; ends_at: string; payment_status: string; price_cents: number | null; location_type: string; zoom_meeting_id: string | null; places: number | null }

export default async function TodayPage() {
  const { user, business, membership } = await requireWorkspace()
  const supabase = await createClient()
  const tz = business.timezone
  const now = new Date()
  const today = zonedParts(now, tz)
  const endOfToday = zonedTime(today.year, today.month, today.day + 1, 0, tz)
  const inAWeek = zonedTime(today.year, today.month, today.day + 7, 0, tz)
  // A personal account (D-077) has no team. Zoom comes with the paid plans (D-086).
  const personal = business.kind === 'personal'
  const isOwner = canManageTeam(membership.role) && !personal
  const { limits } = await workspacePlan(business.id)
  const managesPayments = canManagePayments(membership)
  const googleOpen = openTo(user.email).includes('google')

  // Everything below is read through row-level security as the signed-in person. Sessions from the old coaching
  // tools aren't bookings, and have no page (D-136).
  const mine = () => supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('business_id', business.id).is('session_id', null).is('coaching_client_id', null).eq('host_user_id', user.id).eq('status', 'confirmed').gt('ends_at', now.toISOString())
  const [schedule, pages, requests, calls, todayCount, weekCount, stripe, members, invites, google, zoom] = await Promise.all([
    supabase.from('availability_schedules').select('timezone').eq('user_id', user.id).maybeSingle<{ timezone: string }>(),
    supabase.from('booking_pages').select('id, title, slug, location_type, location_detail').eq('business_id', business.id).eq('active', true).eq('for_client_link', false).order('created_at').returns<{ id: string; title: string; slug: string; location_type: string; location_detail: string | null }[]>(),
    // Guests waiting for this person's yes or no (D-105).
    supabase.from('bookings').select('id, title, guest_name, starts_at, hold_expires_at').eq('business_id', business.id).eq('host_user_id', user.id).eq('status', 'requested').gt('hold_expires_at', now.toISOString())
      .order('starts_at').limit(10).returns<{ id: string; title: string; guest_name: string; starts_at: string; hold_expires_at: string }[]>(),
    supabase
      .from('bookings')
      .select('id, title, guest_name, starts_at, ends_at, payment_status, price_cents, location_type, zoom_meeting_id, places')
      .eq('business_id', business.id)
      // A group session counts once, however many are coming (D-102).
      .is('session_id', null)
      .is('coaching_client_id', null)
      .eq('host_user_id', user.id)
      .eq('status', 'confirmed')
      .gt('ends_at', now.toISOString())
      .order('starts_at')
      .limit(8)
      .returns<Call[]>(),
    mine().lt('starts_at', endOfToday.toISOString()),
    mine().lt('starts_at', inAWeek.toISOString()),
    managesPayments ? supabase.from('stripe_accounts').select('charges_enabled, disconnected_at').eq('business_id', business.id).eq('livemode', stripeLivemode).maybeSingle<{ charges_enabled: boolean; disconnected_at: string | null }>() : Promise.resolve({ data: null }),
    isOwner ? supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('business_id', business.id).eq('status', 'active') : Promise.resolve({ count: 0 }),
    isOwner ? supabase.from('invitations').select('id', { count: 'exact', head: true }).eq('business_id', business.id).is('accepted_at', null) : Promise.resolve({ count: 0 }),
    googleOpen ? lookupAccounts(user.id) : Promise.resolve({ accounts: [], failed: false }),
    limits.zoom ? zoomForHost(user) : Promise.resolve({ available: false, connected: false }),
  ])

  const livePages = pages.data ?? []
  const counts = await guestCounts((calls.data ?? []).filter((c) => c.places).map((c) => c.id))
  const sendsLink = livePages.some((p) => hostSendsLink({ locationType: p.location_type, locationDetail: p.location_detail }))
  const steps: Step[] = [
    { label: 'Check your weekly hours', detail: schedule.data ? 'People can book you inside these hours.' : 'You’re bookable weekdays 9 to 5 until you change them.', done: Boolean(schedule.data), href: '/app/availability', action: 'Set hours' },
    { // A personal account starts with one, which its owner never made.
      label: personal && livePages.length ? `${livePages[0].title} is ready to book` : 'Create your first event type', detail: 'What people can book, like a 30-minute meeting.', done: livePages.length > 0, href: '/app/booking-pages/new', action: 'Create' },
  ]
  if (googleOpen) steps.push({ label: 'Connect Google Calendar', detail: sendsLink ? 'Your busy times block bookings, and each one gets a Google Meet link. Until then, you email the link yourself.' : 'Your busy times block bookings, and each booking can get its own Google Meet link.', done: hasActive(google.accounts), href: '/app/settings/integrations', action: 'Connect' })
  if (zoom.available) steps.push({ label: 'Connect Zoom', detail: 'Give each booking its own meeting link.', done: zoom.connected, href: '/app/settings/integrations', action: 'Connect', optional: true })
  if (managesPayments) steps.push({ label: 'Connect Stripe to take payments', detail: 'Charge for bookings, paid straight to your account, if you’re in the United States.', done: Boolean(stripe.data?.charges_enabled && !stripe.data.disconnected_at), href: '/app/settings/integrations#stripe-connect', action: 'Set up', optional: true })
  if (isOwner) steps.push({ label: 'Invite your team', detail: 'Add people by email.', done: (members.count ?? 0) > 1 || (invites.count ?? 0) > 0, href: '/app/team', action: 'Invite', optional: true })
  const doneCount = steps.filter((s) => s.done).length
  const setupDone = steps.every((s) => s.done || s.optional)

  // Once people can book, what's left to set up is only an offer, so it moves out of the way.
  const extras = steps.filter((s) => !s.done)

  const momentFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const moment = (iso: string) => momentFmt.format(new Date(iso)).replace(/\s([AP]M)$/, '\u00a0$1')
  const bookingLink = `${siteUrl}${bookingPath(business.slug)}`
  const upcoming: BookingItem[] = (calls.data ?? []).map((c) => ({
    id: c.id,
    href: `/app/bookings/${c.id}`,
    start: new Date(c.starts_at),
    end: new Date(c.ends_at),
    name: c.places ? c.title : c.guest_name,
    label: c.places ? c.title : `${c.title} with ${c.guest_name}`,
    details: [c.places ? placesTaken(counts.get(c.id) ?? 0, c.places) : c.title, c.zoom_meeting_id ? 'Zoom' : c.location_type === 'google_meet' && 'Google Meet'],
    badges: c.payment_status === 'paid' && c.price_cents ? <Badge variant="accent">Paid {formatCents(c.price_cents)}</Badge> : undefined,
  }))
  const waiting: RequestItem[] = (requests.data ?? []).map((r) => ({
    id: r.id,
    href: `/app/bookings/${r.id}`,
    name: r.guest_name,
    label: `${r.title} with ${r.guest_name}`,
    details: [r.title, moment(r.starts_at)],
    deadline: `Answer by ${moment(r.hold_expires_at)}`,
    answer: true,
  }))
  const openPage = <Button asChild variant="ghost" size="sm"><a href={bookingPath(business.slug)} target="_blank" rel="noreferrer">Open page <ExternalLink /></a></Button>

  return (
    <div className="grid grid-cols-1 gap-6">
      {/* The link's own card comes after the bookings on a phone, so it's up here too. */}
      <PageHeader title={`${greeting(tz)}, ${user.fullName.split(' ')[0]}`} actions={<div className="flex gap-1 lg:hidden"><CopyButton text={bookingLink} label="Copy your link" />{openPage}</div>}>
        {new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: tz }).format(now)}{personal ? '' : ` · ${business.name}`}
      </PageHeader>

      {!setupDone && (
        <Card>
          <CardHeader>
            <CardTitle>{personal ? 'Finish setting up' : `Get ${business.name} ready`}</CardTitle>
            <CardDescription>{doneCount} of {steps.length} done. <HelpLink guide="set-up" /></CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4">
            <div className="bg-muted h-1.5 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} aria-label="Setup progress">
              <div className="bg-primary h-full rounded-full" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
            </div>
            <ul className="grid grid-cols-1 gap-4">
              {steps.map((s) => (
                <li key={s.label} className="flex items-center gap-3">
                  {s.done ? <CircleCheck className="text-success size-5 shrink-0" aria-label="Done" /> : <Circle className="text-muted-foreground/60 size-5 shrink-0" aria-label="Not done" />}
                  <div className="grid min-w-0 flex-1 text-sm">
                    <span className={s.done ? 'text-muted-foreground' : 'font-medium'}>{s.label}{s.optional && !s.done && <> <Optional /></>}</span>
                    {!s.done && <span className="text-muted-foreground">{s.detail}</span>}
                  </div>
                  {!s.done && <Button asChild variant="outline" size="sm"><Link href={s.href} aria-label={`${s.action}: ${s.label}`}>{s.action}</Link></Button>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="grid min-w-0 grid-cols-1 gap-6">
          {waiting.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Waiting for your answer</CardTitle>
                <CardDescription>These aren’t booked until you accept.</CardDescription>
              </CardHeader>
              <CardContent><RequestList requests={waiting} /></CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Coming up</CardTitle>
              {upcoming.length > 0 && (
                <CardDescription>
                  {todayCount.count ?? 0} today, {weekCount.count ?? 0} in the next 7 days.
                  {/* Their own hours are in another time zone, so say which one this is. */}
                  {schedule.data && schedule.data.timezone !== tz && ` Times are in ${business.name}’s time zone, ${timeZoneLabel(tz)}.`}
                </CardDescription>
              )}
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4">
              {upcoming.length === 0
                ? <div className="grid justify-items-center gap-3 py-8 text-center text-sm">
                  <span aria-hidden="true" className="bg-muted text-muted-foreground grid size-11 place-items-center rounded-full"><CalendarCheck className="size-5" /></span>
                  <p className="text-muted-foreground max-w-xs text-balance"><span className="text-foreground block font-medium">Nothing booked yet</span> Share your link, and bookings show up here. <HelpLink guide="share-your-link" /></p>
                </div>
                : <>
                  <BookingDays bookings={upcoming} timeZone={tz} now={now} />
                  <Link href="/app/bookings" className="text-primary flex items-center gap-1 justify-self-start text-sm font-medium hover:underline">All bookings <ArrowRight className="size-4" /></Link>
                </>}
            </CardContent>
          </Card>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Your link</CardTitle>
              <CardDescription className="break-all">{bookingLink.replace(/^https?:\/\/(www\.)?/, '')}</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4">
              <div className="flex gap-1"><CopyButton text={bookingLink} />{openPage}</div>
              {livePages.length > 0 && (
                <div className="grid grid-cols-1 gap-1 border-t pt-4">
                  <h3 className="text-muted-foreground text-xs">Or share one event type</h3>
                  <ul>
                    {livePages.slice(0, 5).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm">{p.title}</span>
                        <CopyButton text={`${bookingLink}/${p.slug}`} describe={`Copy the link to ${p.title}`} icon />
                      </li>
                    ))}
                  </ul>
                  {livePages.length > 5 && <Link href="/app/booking-pages" className="text-primary justify-self-start text-sm font-medium hover:underline">All event types</Link>}
                </div>
              )}
            </CardContent>
          </Card>

          {setupDone && extras.length > 0 && (
            <Card>
              <CardHeader><CardTitle>When you’re ready</CardTitle></CardHeader>
              <CardContent>
                <ul className="grid grid-cols-1 gap-4">
                  {extras.map((s) => (
                    <li key={s.label} className="grid gap-1 text-sm">
                      <Link href={s.href} className="text-primary justify-self-start font-medium hover:underline">{s.label}</Link>
                      <span className="text-muted-foreground">{s.detail}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
