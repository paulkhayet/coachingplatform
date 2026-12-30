import 'server-only'
import type { BookingEvent, CalendarSummary, MadeEvent } from '@/lib/calendars/types'
import { rememberBusy } from '@/lib/calendars/remember'
import type { Interval } from '@/lib/slots'
import { GoogleCalendarError, calendarApi } from './server'

// What schedulefa.st does with someone's Google Calendar. Each call maps to one approved permission. An account is one of
// the ones they've connected (lib/calendars).

/** Google's own name for an account's main calendar. */
export const MAIN_CALENDAR = 'primary'

/** calendar.calendarlist.readonly: someone's calendars, so they can choose which count as busy. */
export async function listCalendars(accountId: string): Promise<CalendarSummary[]> {
  const out: CalendarSummary[] = []
  let pageToken: string | undefined
  do {
    const page = await calendarApi<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole: string; hidden?: boolean; deleted?: boolean }[]; nextPageToken?: string }>(
      accountId,
      `/users/me/calendarList?maxResults=250${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
    )
    for (const c of page.items ?? []) {
      if (c.deleted) continue
      out.push({ id: c.id, name: c.summaryOverride ?? c.summary ?? c.id, primary: Boolean(c.primary), owned: c.accessRole === 'owner' })
    }
    pageToken = page.nextPageToken
  } while (pageToken)
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
}

/** calendar.freebusy: busy blocks only (no titles or details) across the chosen calendars. */
export async function busyTimes(accountId: string, calendarIds: string[], from: Date, to: Date): Promise<Interval[]> {
  if (calendarIds.length === 0) return []
  const res = await calendarApi<{ calendars: Record<string, { busy?: { start: string; end: string }[]; errors?: unknown[] }> }>(accountId, '/freeBusy', {
    method: 'POST',
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: calendarIds.map((id) => ({ id })) }),
    // Guests are waiting on this; better to say times can't be shown than to hang.
    signal: AbortSignal.timeout(8000),
  })
  const busy: Interval[] = []
  for (const [id, cal] of Object.entries(res.calendars ?? {})) {
    // Don't treat a calendar we couldn't read as free (spec: never treat an unknown slot as free).
    if (cal.errors?.length) throw new Error(`Couldn't read busy times for calendar ${id}`)
    for (const b of cal.busy ?? []) busy.push({ start: new Date(b.start), end: new Date(b.end) })
  }
  return busy
}

/** The same, remembered for a minute: only for showing times. Always use busyTimes to accept a booking. */
export const { recentBusyTimes, forgetBusyTimes } = rememberBusy(busyTimes)

interface GoogleEvent {
  id: string
  status?: 'confirmed' | 'tentative' | 'cancelled'
  attendees?: { email: string }[]
  hangoutLink?: string
  conferenceData?: { createRequest?: { status?: { statusCode?: 'pending' | 'success' | 'failure' } }; entryPoints?: { entryPointType: string; uri: string }[] }
}

/**
 * A booking always makes the same event, so asking Google again after an answer that never came can't put it
 * on the calendar twice (D-092). Google takes the digits and letters of a UUID as they are.
 */
export const bookingEventId = (bookingId: string) => bookingId.replaceAll('-', '')

/** The event isn't there: the host deleted it, or it was on an account they no longer use. */
const isGone = (error: unknown) => error instanceof GoogleCalendarError && (error.status === 404 || error.status === 410)

const meetLink = (e: GoogleEvent) => e.hangoutLink ?? e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri ?? null

/** Google usually answers with the link straight away, but may still be making it. */
const MEET_WAITS_MS = [400, 800, 1600]

function eventBody(e: BookingEvent) {
  return {
    summary: e.summary,
    description: e.description,
    location: e.location,
    start: { dateTime: e.start.toISOString(), timeZone: e.timeZone },
    end: { dateTime: e.end.toISOString(), timeZone: e.timeZone },
    attendees: e.attendees,
    extendedProperties: { private: { schedulefastBookingId: e.bookingId } },
    reminders: { useDefault: true },
  }
}

const meetRequest = (e: BookingEvent) => ({ conferenceData: { createRequest: { requestId: e.bookingId, conferenceSolutionKey: { type: 'hangoutsMeet' } } } })

/**
 * calendar.events.owned: add a booking to the host's chosen calendar. Returns Google's event ID, and the
 * Google Meet link if one was asked for. A calendar that can't make Meet links still gets the event.
 * `alreadyInvited`: an earlier attempt worked without our knowing, so Google has invited the guest.
 */
export async function createBookingEvent(accountId: string, calendarId: string, e: BookingEvent): Promise<MadeEvent> {
  forgetBusyTimes(accountId)
  const events = `/calendars/${encodeURIComponent(calendarId)}/events`
  const updates = `sendUpdates=${e.notify ? 'all' : 'none'}`
  const insert = (meet: boolean) => calendarApi<GoogleEvent>(accountId, `${events}?${updates}${meet ? '&conferenceDataVersion=1' : ''}`, {
    method: 'POST',
    body: JSON.stringify({ id: bookingEventId(e.bookingId), ...eventBody(e), ...(meet ? meetRequest(e) : {}) }),
  })

  let event: GoogleEvent
  let alreadyInvited = false
  try {
    event = await insert(Boolean(e.meet))
  } catch (error) {
    const status = error instanceof GoogleCalendarError ? error.status : 0
    if (status === 409) {
      ({ event, alreadyInvited } = await bringBack(accountId, events, updates, e))
    } else if (status === 400 && e.meet) {
      // Meet is turned off for this calendar, e.g. by a Workspace administrator. Nothing was created.
      console.error('This calendar can’t create Google Meet links', error)
      return { id: (await insert(false)).id, meetUrl: null }
    } else throw error
  }
  for (const wait of e.meet ? MEET_WAITS_MS : []) {
    if (meetLink(event) || event.conferenceData?.createRequest?.status?.statusCode !== 'pending') break
    await new Promise((resolve) => setTimeout(resolve, wait))
    // The event exists whatever happens here, so a failed look must not make it seem otherwise.
    event = await calendarApi<GoogleEvent>(accountId, `${events}/${encodeURIComponent(event.id)}`).catch(() => event)
  }
  return { id: event.id, meetUrl: e.meet ? meetLink(event) : null, ...(alreadyInvited ? { alreadyInvited } : {}) }
}

/** This booking's event is there already, from an attempt we never heard back from, or it was deleted since. */
async function bringBack(accountId: string, events: string, updates: string, e: BookingEvent) {
  const path = `${events}/${bookingEventId(e.bookingId)}`
  const there = await calendarApi<GoogleEvent>(accountId, path)
  // Leaving out people Google has invited would tell them it's cancelled.
  const invited = there.status !== 'cancelled' && there.attendees?.length ? { attendees: there.attendees } : null
  const link = e.meet && !meetLink(there)
  const event = await calendarApi<GoogleEvent>(accountId, `${path}?${updates}${link ? '&conferenceDataVersion=1' : ''}`, {
    method: 'PUT',
    body: JSON.stringify({ ...eventBody(e), status: 'confirmed', ...invited, ...(link ? meetRequest(e) : {}) }),
  })
  return { event, alreadyInvited: Boolean(invited) }
}

/**
 * calendar.events.owned: change an event schedulefa.st created (reschedules). Its Google Meet link stays the
 * same. False if the event isn't there any more.
 */
export async function updateBookingEvent(accountId: string, calendarId: string, eventId: string, e: BookingEvent): Promise<boolean> {
  forgetBusyTimes(accountId)
  try {
    await calendarApi(accountId, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=${e.notify ? 'all' : 'none'}`, { method: 'PUT', body: JSON.stringify({ ...eventBody(e), status: 'confirmed' }) })
    return true
  } catch (error) {
    if (isGone(error)) return false
    throw error
  }
}

/** calendar.events.owned: remove an event schedulefa.st created (cancellations). One that's gone already is fine. */
export async function deleteBookingEvent(accountId: string, calendarId: string, eventId: string, notify = false) {
  forgetBusyTimes(accountId)
  try {
    await calendarApi(accountId, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=${notify ? 'all' : 'none'}`, { method: 'DELETE' })
  } catch (error) {
    if (!isGone(error)) throw error
  }
}
