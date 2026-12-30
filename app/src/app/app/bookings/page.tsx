import type { Metadata } from 'next'
import Form from 'next/form'
import Link from 'next/link'
import { CalendarCheck, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, List, Plus, Search, TriangleAlert, Video } from 'lucide-react'
import { BookingDays, RequestList, type BookingItem } from '@/components/booking/booking-list'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/copy-button'
import { PhoneLink } from '@/components/phone-link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { LinkIcon, LinkLine, SearchIcon } from '@/components/ui/link-pending'
import { PageHeader } from '@/components/ui/page-header'
import { Segments } from '@/components/ui/segments'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { placesTaken } from '@/lib/booking/group'
import { bookingPath } from '@/lib/booking/links'
import { isLink } from '@/lib/booking/meeting'
import { formatCents } from '@/lib/booking/policy'
import type { BookingAnswer, BookingStatus } from '@/db/schema'
import { siteUrl } from '@/lib/env'
import { timeZoneLabel } from '@/lib/time-zones'
import { cn } from '@/lib/utils'
import { calendarRange, parseKey, sameDay, shiftAnchor, toKey, todayIn, type CalendarDisplay } from '@/lib/calendar-view'
import { busyOn } from '@/lib/calendars'
import { hasActive, lookupAccounts } from '@/lib/calendars/accounts'
import { PROVIDER_NAMES, calendarIn } from '@/lib/calendars/names'
import { merge, subtract, type Interval } from '@/lib/slots'
import { guestFilter, searchWords } from '@/lib/booking/search'
import { guestCounts } from '@/lib/booking/server'
import { MonthView, WeekView, type CalendarEvent } from './calendar'

export const metadata: Metadata = { title: 'Bookings' }

type Row = {
  id: string
  title: string
  status: BookingStatus
  needs_approval: boolean
  approved_at: string | null
  hold_expires_at: string | null
  starts_at: string
  ends_at: string
  guest_name: string
  guest_email: string | null
  guest_phone: string | null
  other_guests: string[]
  guest_notes: string | null
  host_membership_id: string
  calendar_sync_error: string | null
  google_event_id: string | null
  price_cents: number | null
  payment_status: string
  answers: BookingAnswer[]
  business_id: string
  zoom_meeting_id: string | null
  meeting_error: string | null
  location_type: string
  location_detail: string | null
  cancelled_by: 'guest' | 'business' | null
  host_user_id: string
  main_booking_id: string | null
  places: number | null
  session_id: string | null
  no_show_at: string | null
  business?: { name: string } | null
}

const COLUMNS = 'id, needs_approval, approved_at, hold_expires_at, main_booking_id, places, session_id, title, status, starts_at, ends_at, guest_name, guest_email, guest_phone, other_guests, guest_notes, host_membership_id, host_user_id, calendar_sync_error, google_event_id, price_cents, payment_status, answers, business_id, zoom_meeting_id, meeting_error, location_type, location_detail, cancelled_by, no_show_at'

type Params = { view?: string; display?: string; date?: string; google?: string; tab?: string; page?: string; q?: string }

// Past and cancelled bookings only ever grow, so they come a page at a time, newest first (D-082).
const PAGE_SIZE = 25
const TABS = {
  upcoming: { label: 'Upcoming', empty: 'No upcoming bookings', next: 'Share your link. When someone books, it shows up here.' },
  past: { label: 'Past', empty: 'No past bookings yet', next: 'Bookings move here once they’re over.' },
  cancelled: { label: 'Cancelled', empty: 'No cancelled bookings', next: 'If you or a guest cancels one, it’s kept here.' },
} as const
type Tab = keyof typeof TABS

/** Where a booking happens, in a word or two. */
const WHERE: Record<string, string> = { zoom: 'Zoom', google_meet: 'Google Meet', video_link: 'Video call', phone: 'Phone call', in_person: 'In person' }

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { business, user, workspaces } = await requireWorkspace()
  const params = await searchParams
  const multiBusiness = workspaces.length > 1
  const personal = business.kind === 'personal'
  // "All my bookings": every upcoming booking you host, in every business you work for (row-level security
  // still limits it to businesses you're an active member of).
  const mine = multiBusiness && params.view === 'mine'
  const display: CalendarDisplay = params.display === 'week' || params.display === 'month' ? params.display : 'list'
  const tab: Tab = params.tab === 'past' || params.tab === 'cancelled' ? params.tab : 'upcoming'
  // A search looks through all three, so it takes the place of the tabs (D-093).
  const words = display === 'list' ? searchWords(params.q) : []
  const searching = words.length > 0
  const typed = words.join(' ')
  const pageNumber = tab === 'upcoming' && !searching ? 1 : Math.min(1000, Math.max(1, Math.trunc(Number(params.page)) || 1))
  const supabase = await createClient()
  const now = new Date().toISOString()
  // A group session is listed once, with how many are coming (D-102). Searching finds each guest's own place in it.
  const once = searching ? 'places' : 'session_id'
  // Sessions from the old coaching tools have no page, so they aren't listed (D-136).
  const query = () => mine
    ? supabase.from('bookings').select(`${COLUMNS}, business:businesses(name)`).eq('host_user_id', user.id).is(once, null).is('coaching_client_id', null)
    // A meeting several people host has a row for each of them; the main one stands for it here (D-095).
    : supabase.from('bookings').select(COLUMNS).eq('business_id', business.id).is('main_booking_id', null).is(once, null).is('coaching_client_id', null)

  // Your own calls are shown in your own time zone; one business's calls in its time zone.
  const { data: schedule } = mine ? await supabase.from('availability_schedules').select('timezone').eq('user_id', user.id).maybeSingle<{ timezone: string }>() : { data: null }
  const timeZone = mine ? (schedule?.timezone ?? business.timezone) : business.timezone
  const today = todayIn(timeZone)
  const anchor = parseKey(params.date) ?? today
  const range = display === 'list' ? null : calendarRange(display, anchor, timeZone)

  // Busy times on the signed-in person's own calendars: only blocks, never event details.
  const { accounts } = await lookupAccounts(user.id)
  const broken = accounts.find((a) => a.status !== 'active' && a.busyCalendarIds.length)
  const calendarReady = !broken && hasActive(accounts) && accounts.some((a) => a.busyCalendarIds.length)
  const showBusy = calendarReady && params.google === '1' && Boolean(range)
  const myCalendar = accounts.length === 1 ? PROVIDER_NAMES[accounts[0].provider] : 'calendars'

  const list = () => {
    if (tab === 'upcoming' && !searching) return query().eq('status', 'confirmed').gt('ends_at', now).order('starts_at').limit(200).returns<Row[]>()
    const from = (pageNumber - 1) * PAGE_SIZE
    const older = searching ? words.reduce((found, word) => found.or(guestFilter(word)), query().or('status.in.(confirmed,cancelled),needs_approval.is.true')) : tab === 'past' ? query().eq('status', 'confirmed').lte('ends_at', now) : query().or('status.eq.cancelled,and(status.eq.expired,needs_approval.is.true)')
    // One more than a page, to know whether there's another.
    return older.order('starts_at', { ascending: false }).order('id').range(from, from + PAGE_SIZE).returns<Row[]>()
  }
  const [{ data: listed, error: listError }, { data: calendarRows, error: calendarError }, { data: requests }] = await Promise.all([
    range ? Promise.resolve({ data: null, error: null }) : list(),
    range
      ? query().or(`status.eq.confirmed,and(needs_approval.is.true,status.in.(requested,pending_payment),hold_expires_at.gt."${now}")`).lt('starts_at', range.to.toISOString()).gt('ends_at', range.from.toISOString()).order('starts_at').limit(500).returns<Row[]>()
      : Promise.resolve({ data: null, error: null }),
    // Guests waiting for an answer, or who still have to pay after one (D-105).
    !range && tab === 'upcoming' && !searching
      ? query().eq('needs_approval', true).in('status', ['requested', 'pending_payment']).gt('hold_expires_at', now).order('starts_at').limit(50).returns<Row[]>()
      : Promise.resolve({ data: null }),
  ])

  const paged = tab !== 'upcoming' || searching
  const rows = paged ? listed?.slice(0, PAGE_SIZE) : listed
  const hasOlder = paged && (listed?.length ?? 0) > PAGE_SIZE

  // Another host's row for a group session (D-095) has its count under the main one.
  const counts = await guestCounts([...(rows ?? []), ...(calendarRows ?? [])].filter((b) => !b.guest_email).map((b) => b.main_booking_id ?? b.id))
  const coming = (b: Row) => {
    const n = counts.get(b.main_booking_id ?? b.id) ?? 0
    return b.places ? placesTaken(n, b.places) : `${n} ${n === 1 ? 'guest' : 'guests'}`
  }
  const isGroup = (b: Row) => b.places !== null || counts.has(b.main_booking_id ?? '')
  const nameOf = (b: Row) => (isGroup(b) ? b.title : `${b.title} with ${b.guest_name}`)

  let busy: Interval[] = []
  let busyError = false
  if (showBusy && range) {
    try {
      // Your own bookings are already on your calendar; don't show them twice.
      const own = (calendarRows ?? []).filter((b) => b.host_user_id === user.id).map((b) => ({ start: new Date(b.starts_at), end: new Date(b.ends_at) }))
      busy = subtract(merge(await busyOn(accounts, range.from, range.to)), own)
    } catch {
      busyError = true
    }
  }

  const href = (o: Partial<Params> = {}) => {
    const next: Params = { view: mine ? 'mine' : undefined, display: display === 'list' ? undefined : display, date: params.date, google: showBusy ? '1' : undefined, tab: tab === 'upcoming' ? undefined : tab, q: typed || undefined, ...o }
    const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][])
    return `/app/bookings${q.size ? `?${q}` : ''}`
  }
  const nowDate = new Date()
  const held = (b: Row) => b.status !== 'confirmed' && b.hold_expires_at !== null && new Date(b.hold_expires_at) > nowDate
  /** Where a request that isn't a booking has got to (D-105). */
  const requestLabel = (b: Row) => (!b.needs_approval || b.status === 'confirmed' ? null
    : b.status === 'cancelled' ? (b.approved_at ? null : b.cancelled_by === 'guest' ? 'Request taken back' : 'Request declined')
    : held(b) ? (b.status === 'requested' ? 'Waiting for an answer' : 'Waiting for payment')
    : b.approved_at ? 'Not paid in time' : 'Request ran out')
  const stateOf = (b: Row): Tab => (b.status === 'cancelled' || (b.status !== 'confirmed' && !held(b)) ? 'cancelled' : new Date(b.ends_at) <= nowDate ? 'past' : 'upcoming')
  const events: CalendarEvent[] = (calendarRows ?? []).map((b) => ({
    id: b.id,
    start: new Date(b.starts_at),
    end: new Date(b.ends_at),
    title: isGroup(b) ? b.title : b.guest_name,
    detail: `${requestLabel(b) ? `${requestLabel(b)} · ` : ''}${isGroup(b) ? coming(b) : b.title}${mine && b.business ? ` · ${b.business.name}` : ''}`,
    tone: b.status === 'confirmed' ? 'call' : 'request',
    href: `/app/bookings/${b.id}`,
  }))
  const rangeLabel = range && (display === 'week'
    ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).formatRange(
      new Date(Date.UTC(range.days[0].year, range.days[0].month - 1, range.days[0].day)),
      new Date(Date.UTC(range.days[6].year, range.days[6].month - 1, range.days[6].day)))
    : new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(anchor.year, anchor.month - 1, 1))))
  const todayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(d)
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' })
  const dayAndYear = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
  // The year only helps when it's a long way off.
  const dayOf = (iso: string) => (Math.abs(Date.parse(iso) - nowDate.getTime()) < 180 * 86_400_000 ? day : dayAndYear).format(new Date(iso))
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const zone = timeZoneLabel(timeZone)
  const moment = (iso: string) => `${dayOf(iso)}, ${time.format(new Date(iso)).replace(/\s/, '\u00a0')}`
  const joinable = (b: Row) => stateOf(b) === 'upcoming' && isLink(b.location_detail) && todayKey(new Date(b.starts_at)) === todayKey(nowDate)
  const items: BookingItem[] = (rows ?? []).map((b) => {
    const state = stateOf(b)
    return {
      id: b.id,
      href: `/app/bookings/${b.id}`,
      start: new Date(b.starts_at),
      end: new Date(b.ends_at),
      name: isGroup(b) ? b.title : b.guest_name,
      label: nameOf(b),
      off: state === 'cancelled',
      details: [
        isGroup(b) ? (b.status === 'cancelled' ? 'Group event' : coming(b)) : b.title,
        b.guest_phone ? <span key="phone" className="[&_a]:decoration-muted-foreground/40 relative z-1 [&_a]:text-inherit [&_a]:underline [&_a]:underline-offset-4"><PhoneLink number={b.guest_phone} /></span> : WHERE[b.location_type],
        b.other_guests.length > 0 && `${b.other_guests.length} more invited`,
        searching && b.guest_email,
        mine && b.business?.name,
      ],
      badges: <>
        {b.payment_status === 'paid' && b.price_cents && <Badge variant="accent">Paid {formatCents(b.price_cents)}</Badge>}
        {requestLabel(b) && <Badge variant="outline">{requestLabel(b)}</Badge>}
        {!requestLabel(b) && searching && (state !== 'cancelled' || !b.cancelled_by) && <Badge variant="outline">{TABS[state].label}</Badge>}
        {!requestLabel(b) && state === 'cancelled' && b.cancelled_by && <Badge variant="outline">{b.cancelled_by === 'guest' ? (isGroup(b) ? 'Everyone cancelled' : 'Cancelled by the guest') : personal ? 'Cancelled by you' : 'Cancelled by the host'}</Badge>}
        {b.no_show_at && <Badge variant="outline">No-show</Badge>}
        {b.payment_status === 'refunded' && <Badge variant="outline">Refunded</Badge>}
        {b.payment_status === 'refund_failed' && <Badge variant="outline" className="text-warning"><TriangleAlert /> Refund failed</Badge>}
        {state === 'upcoming' && b.calendar_sync_error && <Badge variant="outline" className="text-warning"><TriangleAlert /> {b.google_event_id ? `${calendarIn(b.calendar_sync_error)} is out of date` : `Not on ${calendarIn(b.calendar_sync_error)} yet`}</Badge>}
        {state === 'upcoming' && b.meeting_error && <p className="text-warning flex basis-full items-start gap-1.5 text-xs"><TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" /> {b.meeting_error}</p>}
      </>,
      action: joinable(b) ? <Button asChild variant="outline" size="sm"><a href={b.location_detail!} target="_blank" rel="noreferrer" aria-label={`Join ${nameOf(b)}`}><Video aria-hidden="true" /> Join</a></Button> : undefined,
    }
  })

  // The week view fills the window (minus the 4rem page padding) so the whole day
  // shows without scrolling; other views size to their content.
  const fillWindow = display === 'week'
  return (
    <div className={cn('grid grid-cols-1 gap-6', fillWindow && 'md:flex md:h-[calc(100svh-4rem)] md:min-h-[34rem] md:flex-col')}>
      {/* It books into the account that’s open. */}
      <PageHeader title="Bookings" help="find-bookings" actions={!mine && <Button asChild><Link href="/app/bookings/new"><Plus aria-hidden="true" /> Book for a guest</Link></Button>}>
        {mine ? 'Everything booked with you, across your accounts.' : personal ? 'What people have booked with you.' : `Bookings for ${business.name}.`} Times are {zone}.
        {multiBusiness && <>{' '}<Link href={mine ? '/app/bookings' : '/app/bookings?view=mine'} className="text-primary font-medium whitespace-nowrap hover:underline">{mine ? `Only ${business.name}` : 'All my accounts'}</Link> ·</>}
      </PageHeader>

      <div className="@container">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 @2xl:gap-x-4">
          {!range && !searching && (
            <nav className="flex gap-1 text-sm @max-2xl:w-full" aria-label="Which bookings to list">
              {(Object.keys(TABS) as Tab[]).map((t) => (
                <Link key={t} href={href({ tab: t === 'upcoming' ? undefined : t })} aria-current={tab === t ? 'page' : undefined}
                  className={cn('relative flex min-h-9 items-center rounded-md px-3 transition-colors', tab === t ? 'bg-accent text-accent-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}>{TABS[t].label}<LinkLine /></Link>
              ))}
            </nav>
          )}
          {range && (
            <div className="flex items-center gap-1">
              <Button asChild variant="outline" size="icon-sm"><Link href={href({ date: toKey(shiftAnchor(display as 'week' | 'month', anchor, -1)) })} aria-label={`Previous ${display}`}><LinkIcon><ChevronLeft /></LinkIcon></Link></Button>
              <Button asChild variant="outline" size="icon-sm"><Link href={href({ date: toKey(shiftAnchor(display as 'week' | 'month', anchor, 1)) })} aria-label={`Next ${display}`}><LinkIcon><ChevronRight /></LinkIcon></Link></Button>
              {/* On a phone there’s only room for it when it does something. */}
              <Button asChild variant="ghost" size="sm" className={cn(range.days.some((d) => sameDay(d, today)) && '@max-2xl:hidden')}><Link href={href({ date: undefined })}>Today</Link></Button>
              <h2 className="ml-1 font-semibold @max-2xl:text-sm">{rangeLabel}</h2>
            </div>
          )}
          {range && calendarReady && (
            <Link href={href({ google: showBusy ? undefined : '1' })} role="switch" aria-checked={showBusy}
              className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm @max-2xl:order-last @max-2xl:w-full @2xl:ml-auto">
              <span className={cn('relative h-5 w-9 rounded-full transition-colors', showBusy ? 'bg-primary' : 'bg-(--control)')}>
                <span className={cn('absolute top-0.5 size-4 rounded-full bg-white shadow-xs transition-all', showBusy ? 'left-[18px]' : 'left-0.5')} />
              </span>
              Show my {myCalendar}
            </Link>
          )}
          <Segments small label="How to show bookings" className={cn('ml-auto', !range && 'order-last', (!range || calendarReady) && '@2xl:ml-0')} items={(['list', 'week', 'month'] as const).map((d) => ({
            label: d === 'list' ? 'List' : d === 'week' ? 'Week' : 'Month',
            icon: d === 'list' ? List : d === 'week' ? CalendarRange : CalendarDays,
            current: display === d,
            href: href({ display: d === 'list' ? undefined : d, date: d === 'list' ? undefined : params.date, tab: undefined, q: undefined }),
          }))} />
          {!range && (
            <Form action="/app/bookings" role="search" className={cn('flex min-w-0 flex-1 items-center gap-2 @2xl:max-w-64', searching ? '@2xl:mr-auto' : '@2xl:ml-auto')}>
              {mine && <input type="hidden" name="view" value="mine" />}
              <Input key={typed} type="search" name="q" before={<SearchIcon className="size-4"><Search className="size-4" aria-hidden="true" /></SearchIcon>} defaultValue={typed} maxLength={100} enterKeyHint="search" placeholder="Name or email" aria-label="Search bookings by guest name or email" />
              {searching && <Button asChild variant="ghost"><Link href={href({ q: undefined })}>Clear</Link></Button>}
            </Form>
          )}
        </div>
      </div>

      {range ? (
        <div className={cn('grid grid-cols-1 gap-3', fillWindow && 'md:flex md:min-h-0 md:flex-1 md:flex-col')}>
          {calendarError && <Alert variant="destructive"><AlertDescription>Couldn’t load bookings for this {display}. Refresh to try again.</AlertDescription></Alert>}
          {busyError && <Alert variant="warning"><AlertDescription>Couldn’t read your {myCalendar} right now, so busy times aren’t shown.</AlertDescription></Alert>}
          {display === 'week'
            ? <WeekView days={range.days} events={events} busy={busy} timeZone={timeZone} today={today} anchor={anchor} now={nowDate} canBook={!mine} />
            : <MonthView days={range.days} month={anchor.month} events={events} busy={busy} timeZone={timeZone} today={today} dayHref={(d) => href({ display: 'week', date: toKey(d) })} canBook={!mine} />}
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="flex items-center gap-1.5"><span className="bg-primary size-2.5 rounded-sm" /> Booking</span>
            {events.some((e) => e.tone === 'request') && <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-dashed border-amber-500" /> Request, not booked yet</span>}
            {showBusy && <span className="flex items-center gap-1.5"><span className="border-muted-foreground/40 size-2.5 rounded-sm border border-dashed" /> Busy on your {myCalendar} (times only, no details)</span>}
            {!calendarReady && (
              <Link href="/app/settings/integrations" className="hover:text-foreground ml-auto hover:underline">
                {broken ? `Reconnect ${PROVIDER_NAMES[broken.provider]} to see your events here` : `${accounts.length ? 'Choose' : 'Connect'} a calendar to see your events here`}
              </Link>
            )}
          </div>
        </div>
      ) : <>
      {requests && requests.length > 0 && <Card>
        <CardHeader>
          <CardTitle><h2>Requests</h2></CardTitle>
          <CardDescription>These aren’t booked yet. We hold the time for each one while it waits.</CardDescription>
        </CardHeader>
        <CardContent>
          <RequestList requests={requests.map((b) => ({
            id: b.id,
            href: `/app/bookings/${b.id}`,
            name: b.guest_name,
            label: nameOf(b),
            details: [b.title, moment(b.starts_at), mine && b.business?.name],
            deadline: `${b.status === 'requested' ? 'Answer' : 'They have to pay'} by ${moment(b.hold_expires_at!)}`,
            answer: b.status === 'requested',
          }))} />
        </CardContent>
      </Card>}
      {listError ? (
        <Alert variant="destructive"><AlertDescription>Couldn’t load your bookings. Refresh the page to try again.</AlertDescription></Alert>
      ) : !rows?.length ? (
        <Empty icon={searching ? Search : CalendarCheck} title={pageNumber > 1 ? 'Nothing older than this' : searching ? 'No bookings found' : TABS[tab].empty}
          action={pageNumber > 1 ? <Button asChild variant="outline" size="sm"><Link href={href({ page: undefined })}>Back to the latest</Link></Button>
            : tab === 'upcoming' && !searching && <CopyButton text={`${siteUrl}${bookingPath(business.slug)}`} label="Copy your link" />}>
          {searching ? pageNumber === 1 && <>Nobody whose name or email matches “{typed}” has booked. Try just part of it.</> : pageNumber === 1 && (mine && tab === 'upcoming' ? 'When someone books you through any of your accounts, it shows up here.' : TABS[tab].next)}
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {searching && <p className="text-muted-foreground text-sm">Upcoming, past and cancelled bookings matching “{typed}”, latest first.</p>}
          <BookingDays boxed bookings={items} timeZone={timeZone} now={nowDate} />
        </div>
      )}
      {(pageNumber > 1 || hasOlder) && (
        <nav className="flex justify-between gap-2" aria-label="Pages of bookings">
          {pageNumber > 1 ? <Button asChild variant="outline" size="sm"><Link href={href({ page: pageNumber > 2 ? String(pageNumber - 1) : undefined })}><LinkIcon><ChevronLeft aria-hidden="true" /></LinkIcon> Newer</Link></Button> : <span />}
          {hasOlder && <Button asChild variant="outline" size="sm"><Link href={href({ page: String(pageNumber + 1) })}>Older <LinkIcon><ChevronRight aria-hidden="true" /></LinkIcon></Link></Button>}
        </nav>
      )}
      </>}
    </div>
  )
}
