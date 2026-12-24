import type { Metadata } from 'next'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspace } from '@/lib/workspace'
import { timeZoneLabel } from '@/lib/time-zones'
import { describeRanges, parseDateHours, parseWeeklyHours, subtract, zonedParts, zonedTime, type Interval } from '@/lib/slots'
import { busyTimes } from '@/lib/google/calendar'
import { calendarAllowed, isGoogleCalendarConfigured, lookupConnection } from '@/lib/google/server'
import { BusinessOfferForm, DateHoursForm, TimeOffForm, WeeklyHoursForm } from './forms'
import { listCalendars, type CalendarSummary } from '@/lib/google/calendar'
import { DEFAULT_WEEKLY_HOURS, describeHours, hoursForBusiness } from '@/lib/slots'
import { adminDb } from '@/db/server'
import { bookings } from '@/db/schema'
import { and, eq, gt, inArray, lt } from 'drizzle-orm'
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
    supabase.from('membership_availability').select('offered_hours, destination_calendar_id').eq('membership_id', membership.id).maybeSingle<{ offered_hours: unknown; destination_calendar_id: string | null }>(),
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
  const zoneLabel = timeZoneLabel(timezone)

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
    timeOff: (timeOff ?? []).map((t) => ({ start: new Date(t.starts_at), end: new Date(t.ends_at) })),
    dateHours,
  })
  // Busy times from Google Calendar, when connected. If Google can't be read, say so rather than guess.
  let calendarBusy: 'none' | 'applied' | 'failed' = 'none'
  const { connection } = isGoogleCalendarConfigured && calendarAllowed(user.email) ? await lookupConnection(user.id) : { connection: undefined }
  // Your bookings from every business (only times, no details).
  const booked = await adminDb()
    .select({ start: bookings.startsAt, end: bookings.endsAt })
    .from(bookings)
    .where(and(eq(bookings.hostUserId, user.id), inArray(bookings.status, ['confirmed', 'pending_payment']), lt(bookings.startsAt, until), gt(bookings.endsAt, now)))
  open = subtract(open, booked)
  if (connection?.status === 'active') {
    try {
      const busy: Interval[] = await busyTimes(user.id, connection.busyCalendarIds, now, until)
      open = subtract(open, busy)
      calendarBusy = 'applied'
    } catch (e) {
      console.error('Reading Google busy times failed', e)
      calendarBusy = 'failed'
    }
  }
  let offerCalendars: CalendarSummary[] | null = null
  if (multiBusiness && connection?.status === 'active') {
    try {
      offerCalendars = await listCalendars(user.id)
    } catch {
      offerCalendars = null
    }
  }
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric' })
  const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' })
  const dateTimeFmt = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  // A date has no time zone, so read it as UTC and show it as UTC.
  const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
  const byDay = new Map<string, string[]>()
  for (const iv of open) {
    const key = dayFmt.format(iv.start)
    byDay.set(key, [...(byDay.get(key) ?? []), `${timeFmt.format(iv.start)} – ${timeFmt.format(iv.end)}`])
  }

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Availability</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          When people can book you. Your hours, time off and calendar apply to {multiBusiness ? 'every business you work with' : 'all your bookings'}
          {membership.coaches ? '' : ' (you don’t take bookings here yet, so this only matters once you do)'}.
        </p>
        <Link href="/app/settings/integrations" className="text-primary mt-2 inline-block text-sm font-medium hover:underline">{personal ? 'Connect your calendar' : 'Manage calendar and Zoom connections'}</Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{multiBusiness ? 'Your default hours' : 'Weekly hours'}</CardTitle>
          <CardDescription>
            {multiBusiness ? 'Used for any business where you haven’t set your own hours. ' : ''}Times are in your own time zone and stay the same when the clocks change.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WeeklyHoursForm initial={weekly} timezone={timezone} saved={Boolean(schedule)} />
        </CardContent>
      </Card>

      {multiBusiness && (
        <Card>
          <CardHeader>
            <CardTitle>Your hours for {business.name}</CardTitle>
            <CardDescription>People can book you in {workspaces.length} places. Set when you work for {business.name}, and where its bookings go. Your time off and bookings apply everywhere, so you’re never double-booked; other businesses only see that you’re busy.</CardDescription>
          </CardHeader>
          <CardContent>
            <BusinessOfferForm
              businessName={business.name}
              offered={offered}
              personal={weekly}
              calendars={offerCalendars}
              destination={offer?.destination_calendar_id ?? ''}
              openingNote={openingHours ? `${business.name} is open ${describeHours(openingHours)} (${timeZoneLabel(business.timezone)}). You can only be booked inside those hours.` : `${business.name} hasn’t limited its opening hours.`}
            />
          </CardContent>
        </Card>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Hours for one date</CardTitle>
            <CardDescription>Open up an evening, or work a shorter day. These replace your usual hours on that date{multiBusiness ? ', for every business' : ''}{openingHours ? `, within the hours ${business.name} is open` : ''}. Times are {zoneLabel}.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            {dateHours.size > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {[...dateHours].map(([date, hours]) => (
                  <li key={date} className="flex items-center gap-3 px-3 py-2">
                    <div className="grid flex-1">
                      <span>{dateFmt.format(new Date(`${date}T00:00:00Z`))}</span>
                      <span className="text-muted-foreground text-xs">{describeRanges(hours) || 'No hours'}</span>
                    </div>
                    <form action={removeDateHours}>
                      <input type="hidden" name="date" value={date} />
                      <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Go back to usual hours on ${dateFmt.format(new Date(`${date}T00:00:00Z`))}`}><Trash2 /></Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <DateHoursForm timezone={timezone} weekly={offered ?? weekly} saved={Object.fromEntries(dateHours)} min={todayDate} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Time off</CardTitle>
            <CardDescription>{personal && !multiBusiness ? 'Blocks you out, whatever your weekly hours say.' : 'Blocks you out for every business, whatever your weekly hours say. Businesses only see that you’re busy.'} Times are {zoneLabel}.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            {(timeOff ?? []).length > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {(timeOff ?? []).map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-3 py-2">
                    <div className="grid flex-1">
                      <span>{dateTimeFmt.format(new Date(t.starts_at))} – {dateTimeFmt.format(new Date(t.ends_at))}</span>
                      {t.note && <span className="text-muted-foreground text-xs">{t.note}</span>}
                    </div>
                    <form action={removeTimeOff}>
                      <input type="hidden" name="id" value={t.id} />
                      <Button type="submit" variant="ghost" size="icon-sm" aria-label="Remove this time off"><Trash2 /></Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            {/* Remount when the list changes so an old "added" message doesn't linger after a removal. */}
            <TimeOffForm key={(timeOff ?? []).map((t) => t.id).join()} timezone={timezone} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Next {PREVIEW_DAYS} days</CardTitle>
            <CardDescription>
              {calendarBusy === 'applied'
                ? `When ${who} can book you, after time off, bookings and busy times in Google Calendar.`
                : calendarBusy === 'failed'
                  ? 'We couldn’t read Google Calendar just now, so these times may include conflicts.'
                  : `When ${who} can book you, after time off and bookings. Connect Google Calendar to leave out busy times too.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {byDay.size === 0 ? (
              <p className="text-muted-foreground text-sm">Nothing open in the next week.</p>
            ) : (
              <dl className="grid gap-2 text-sm">
                {[...byDay].map(([day, ranges]) => (
                  <div key={day} className="flex gap-3">
                    <dt className="w-28 shrink-0 font-medium">{day}</dt>
                    <dd className="text-muted-foreground">{ranges.join(', ')}</dd>
                  </div>
                ))}
              </dl>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
