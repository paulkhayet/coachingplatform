import type { Metadata } from 'next'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { timeZoneLabel } from '@/lib/time-zones'
import { describeRanges, parseDateHours, parseWeeklyHours, subtract, zonedParts, zonedTime, type Interval } from '@/lib/slots'
import { busyOn, calendarsOn, openTo } from '@/lib/calendars'
import { hasActive, lookupAccounts } from '@/lib/calendars/accounts'
import { calendarChoice, calendarsName } from '@/lib/calendars/names'
import { Badge } from '@/components/ui/badge'
import { PRO, TEAM } from '@/lib/billing/plans'
import { workspacePlan } from '@/lib/billing/server'
import { hasLimit } from '@/lib/booking/limits'
import { ownLimits } from '@/lib/booking/server'
import { PLAN_PATH } from '@/lib/settings-paths'
import { BusinessOfferForm, DateHoursForm, LimitsForm, TimeOffForm, WeeklyHoursForm } from './forms'
import { DEFAULT_WEEKLY_HOURS, describeHours, hoursForBusiness } from '@/lib/slots'
import { adminDb } from '@/db/server'
import { bookings } from '@/db/schema'
import { and, eq, gt, lt } from 'drizzle-orm'
import { holding } from '@/lib/booking/holds'
import { awayText, timeRange } from '@/lib/booking/when'
import { KEEPS_FAILING, report } from '@/lib/report'
import { removeDateHours, removeTimeOff } from './actions'

export const metadata: Metadata = { title: 'Availability' }

const PREVIEW_DAYS = 7

export default async function AvailabilityPage() {
  const { membership, business, user, workspaces } = await requireWorkspace()
  const supabase = await createClient()
  const now = new Date()
  // Hours, time off and calendar belong to the person, across all their businesses (D-057).
  const [{ data: schedule }, { data: timeOff }, { data: savedDates }, { data: offer }, { data: biz }] = await Promise.all([
    supabase.from('availability_schedules').select('timezone, weekly_hours').eq('user_id', user.id).maybeSingle<{ timezone: string; weekly_hours: unknown }>(),
    supabase.from('availability_time_off')
      .select('id, starts_at, ends_at, note')
      .eq('user_id', user.id)
      .gt('ends_at', now.toISOString())
      .order('starts_at')
      .returns<{ id: string; starts_at: string; ends_at: string; note: string | null }[]>(),
    supabase.from('availability_date_hours')
      .select('date, hours')
      .eq('user_id', user.id)
      .gte('date', new Date(now.getTime() - 24 * 3600_000).toISOString().slice(0, 10))
      .order('date')
      .returns<{ date: string; hours: unknown }[]>(),
    supabase.from('membership_availability').select('offered_hours, destination_account_id, destination_calendar_id').eq('membership_id', membership.id).maybeSingle<{ offered_hours: unknown; destination_account_id: string | null; destination_calendar_id: string | null }>(),
    supabase.from('businesses').select('opening_hours').eq('id', business.id).maybeSingle<{ opening_hours: unknown }>(),
  ])
  const openingHours = biz?.opening_hours ? parseWeeklyHours(biz.opening_hours) : null
  const offered = offer?.offered_hours ? parseWeeklyHours(offer.offered_hours) : null
  const multiBusiness = workspaces.length > 1

  const personal = business.kind === 'personal'
  const who = personal ? 'people' : business.name

  const timezone = schedule?.timezone ?? business.timezone
  // Not saved yet: the default (weekdays 9 to 5 in the business's time zone) already applies.
  const weekly = schedule ? parseWeeklyHours(schedule.weekly_hours) : DEFAULT_WEEKLY_HOURS
  const away = timeOff ?? []

  // Preview: what's open from now to the end of the 7th day, after time off.
  const today = zonedParts(now, timezone)
  const todayDate = [today.year, String(today.month).padStart(2, '0'), String(today.day).padStart(2, '0')].join('-')
  const dateHours = parseDateHours((savedDates ?? []).filter((d) => d.date >= todayDate))
  const until = zonedTime(today.year, today.month, today.day + PREVIEW_DAYS, 0, timezone)
  // (The preview shows open ranges, not start times, so clipping at "now" is right here.)
  // D-059: your hours for this business (or your default hours), inside its opening hours, minus time off.
  let open = hoursForBusiness({
    personTimezone: timezone,
    defaultHours: weekly,
    businessHours: offered,
    openingHours,
    businessTimezone: business.timezone,
    from: now,
    to: until,
    timeOff: away.map((t) => ({ start: new Date(t.starts_at), end: new Date(t.ends_at) })),
    dateHours,
  })
  // Busy times from their calendars, when connected. If one can't be read, say so rather than guess.
  let calendarBusy: 'none' | 'applied' | 'failed' = 'none'
  const { accounts } = openTo(user.email).length ? await lookupAccounts(user.id) : { accounts: [] }
  // Your bookings from every business (only times, no details).
  const booked = await adminDb()
    .select({ start: bookings.startsAt, end: bookings.endsAt })
    .from(bookings)
    .where(and(eq(bookings.hostUserId, user.id), holding(now), lt(bookings.startsAt, until), gt(bookings.endsAt, now)))
  open = subtract(open, booked)
  const [{ limits }, { most, full }] = await Promise.all([workspacePlan(business.id), ownLimits(user.id, timezone, now, until, now)])
  const plan = personal ? PRO.name : TEAM.name
  if (hasActive(accounts)) {
    try {
      const busy: Interval[] = await busyOn(accounts, now, until)
      open = subtract(open, busy)
      calendarBusy = 'applied'
    } catch (e) {
      report('Reading busy times failed', e, KEEPS_FAILING)
      calendarBusy = 'failed'
    }
  }
  const offerCalendars = multiBusiness && hasActive(accounts) ? await calendarsOn(accounts) : null
  // Chosen before there could be several accounts (D-177), so it's on Google.
  const offerAccount = offer?.destination_account_id ?? accounts.find((a) => a.provider === 'google')?.id
  // A date has no time zone, so read it as UTC and show it as UTC.
  const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
  const dateText = (date: string) => dateFmt.format(new Date(`${date}T00:00:00Z`))
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric' })
  const week = Array.from({ length: PREVIEW_DAYS }, (_, i) => {
    const noon = zonedTime(today.year, today.month, today.day + i, 12 * 60, timezone)
    const day = dayFmt.format(noon)
    // They have as many bookings as they take that day, week or month (D-160).
    if (full(noon)) return { day, ranges: [], none: 'Limit reached' }
    return { day, none: 'Nothing open', ranges: open.filter((iv) => dayFmt.format(iv.start) === day).map((iv) => timeRange(iv.start, iv.end, timezone)) }
  })

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Availability"
        help="weekly-hours"
        actions={<Button asChild variant="outline" size="sm"><Link href="/app/settings/integrations">{accounts.length ? 'Calendar settings' : 'Connect your calendar'}</Link></Button>}
      >
        When people can book you{membership.coaches ? '' : ', once you take bookings here'}.{multiBusiness && ' It covers every business you work with.'}
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle>{multiBusiness ? 'Default hours' : 'Weekly hours'}</CardTitle>
          {(!schedule || multiBusiness) && (
            <CardDescription>
              {schedule ? 'Used wherever you haven’t set different hours.' : 'People can already book you on weekdays, 9 to 5. Change it if that doesn’t suit you.'}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <WeeklyHoursForm initial={weekly} timezone={timezone} />
        </CardContent>
      </Card>

      {multiBusiness && (
        <Card>
          <CardHeader>
            <CardTitle>Hours for {business.name}</CardTitle>
            <CardDescription>Your time off and bookings count everywhere, so you’re never double-booked. Other businesses only see that you’re busy.</CardDescription>
          </CardHeader>
          <CardContent>
            <BusinessOfferForm
              businessName={business.name}
              offered={offered}
              personal={weekly}
              calendars={offerCalendars}
              destination={offer?.destination_calendar_id && offerAccount ? calendarChoice(offerAccount, offer.destination_calendar_id) : ''}
              openingNote={openingHours ? `${business.name} is open ${describeHours(openingHours)} (${timeZoneLabel(business.timezone)}). You can only be booked inside those hours.` : undefined}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Hours for one date</CardTitle>
            <CardDescription>Open up an evening, or work a shorter day. These replace your usual hours{openingHours ? `, within the hours ${business.name} is open` : ''}.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4">
            {dateHours.size > 0 && (
              <ul className="divide-y border-y text-sm">
                {[...dateHours].map(([date, hours]) => (
                  <DateRow key={date} title={dateText(date)} detail={describeRanges(hours) || 'No hours'} action={removeDateHours} name="date" value={date} removeLabel={`Go back to usual hours on ${dateText(date)}`} />
                ))}
              </ul>
            )}
            <DateHoursForm timezone={timezone} weekly={offered ?? weekly} saved={Object.fromEntries(dateHours)} min={todayDate} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Time off</CardTitle>
            <CardDescription>Nobody can book you then, whatever your hours say.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4">
            {away.length > 0 && (
              <ul className="divide-y border-y text-sm">
                {away.map((t) => {
                  const when = awayText(new Date(t.starts_at), new Date(t.ends_at), timezone)
                  return <DateRow key={t.id} title={when} detail={t.note} action={removeTimeOff} name="id" value={t.id} removeLabel={`Remove time off, ${when}`} />
                })}
              </ul>
            )}
            {/* Starts again when the list changes, so it closes once the time off is in the list. */}
            <TimeOffForm key={away.map((t) => t.id).join()} timezone={timezone} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">Booking limits {!limits.bookingLimits && <Badge variant="accent">{plan}</Badge>}</CardTitle>
          <CardDescription>
            The most you’ll take in all{multiBusiness ? ', in every business you work with' : ''}. Once you reach one, guests can’t book the rest of that day, week (Sunday to Saturday) or month. You still can.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {limits.bookingLimits || hasLimit(most)
            ? <LimitsForm most={most} />
            : <p className="text-sm">Available with {plan}. <Link href={PLAN_PATH} className="text-primary hover:underline">See what’s included</Link></p>}
        </CardContent>
      </Card>

      <Card className="@container">
        <CardHeader>
          <CardTitle>Next {PREVIEW_DAYS} days</CardTitle>
          <CardDescription>
            {calendarBusy === 'failed'
              ? `We couldn’t read ${calendarsName(accounts)} just now, so some of these times may already be taken.`
              : `When ${who} can book you, after time off${calendarBusy === 'applied' ? `, bookings and ${calendarsName(accounts)}` : ' and bookings'}.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid text-sm max-@3xl:divide-y @3xl:grid-cols-7 @3xl:gap-3">
            {week.map(({ day, ranges, none }, i) => (
              <div key={day} className="flex gap-3 py-2.5 max-@3xl:first:pt-0 max-@3xl:last:pb-0 @3xl:grid @3xl:content-start @3xl:gap-2 @3xl:py-0">
                <dt className="w-24 shrink-0 font-medium @3xl:w-auto @3xl:border-b @3xl:pb-2">{i === 0 ? 'Today' : day}</dt>
                {ranges.length > 0
                  ? <dd className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 tabular-nums @3xl:grid @3xl:text-xs">{ranges.map((r) => <span key={r} className="whitespace-nowrap">{r}</span>)}</dd>
                  : <dd className="text-muted-foreground @3xl:text-xs">{none}</dd>}
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}

/** A date or time off that's been set, and a button that takes it away again. */
function DateRow({ title, detail, action, name, value, removeLabel }: { title: string; detail: string | null; action: (fd: FormData) => Promise<void>; name: string; value: string; removeLabel: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        <span className="font-medium">{title}</span>
        {detail && <span className="text-muted-foreground break-words">{detail}</span>}
      </div>
      <form action={action}>
        <input type="hidden" name={name} value={value} />
        <Button type="submit" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={removeLabel}><Trash2 /></Button>
      </form>
    </li>
  )
}
