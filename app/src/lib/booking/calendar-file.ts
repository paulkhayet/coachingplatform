// Calendar files (.ics) for people whose bookings don't reach them through Google Calendar (D-087), and links
// that add one to Google or Outlook. Pure, so it can be tested. Times are in UTC, so no time zone rules are needed.

export interface CalendarEntry {
  bookingId: string
  createdAt: Date
  start: Date
  end: Date
  summary: string
  description: string
  location?: string | null
  /** Whose meeting it is. `sentBy` is our own address: we email on their behalf. */
  organizer: { name: string; email: string | null; sentBy: string }
  attendee?: { name: string; email: string } | null
}

/**
 * request: an invitation, which many mail apps put on the calendar by themselves. publish: a plain copy to add.
 * cancel: takes either of them off again.
 */
export type CalendarMethod = 'request' | 'publish' | 'cancel'

export interface CalendarAttachment {
  filename: string
  content: string
  contentType: string
}

const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')

/** Text in a file is ours or a guest's, so nothing in it may start a new line of its own. */
const text = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n')
const quoted = (s: string) => `"${s.replace(/["\u0000-\u001f\u007f]/g, ' ').trim()}"`
const mailto = (email: string) => `mailto:${email.replace(/[\s\u0000-\u001f\u007f]/g, '')}`

/** Lines hold at most 75 bytes; longer ones continue on the next, which starts with a space. */
function fold(line: string) {
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const char of line) {
    const size = Buffer.byteLength(char)
    if (bytes + size > 75) {
      out.push(current)
      current = ' '
      bytes = 1
    }
    current += char
    bytes += size
  }
  return [...out, current].join('\r\n')
}

/**
 * One booking as a calendar file. Every file for a booking has the same UID, so a later one changes the same
 * event. Calendars ignore a file that isn't newer than what they have, hence SEQUENCE: the seconds between
 * booking and `at`, which only ever goes up.
 */
export function calendarFile(e: CalendarEntry, method: CalendarMethod, at: Date): string {
  const organizer = e.organizer.email && e.organizer.email !== e.organizer.sentBy
    ? `ORGANIZER;CN=${quoted(e.organizer.name)};SENT-BY="${mailto(e.organizer.sentBy)}":${mailto(e.organizer.email)}`
    : `ORGANIZER;CN=${quoted(e.organizer.name)}:${mailto(e.organizer.sentBy)}`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//schedulefa.st//Booking//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method.toUpperCase()}`,
    'BEGIN:VEVENT',
    `UID:${e.bookingId}@schedulefa.st`,
    `SEQUENCE:${Math.max(0, Math.floor((at.getTime() - e.createdAt.getTime()) / 1000))}`,
    `DTSTAMP:${utc(at)}`,
    `DTSTART:${utc(e.start)}`,
    `DTEND:${utc(e.end)}`,
    `SUMMARY:${text(e.summary)}`,
    `DESCRIPTION:${text(e.description)}`,
    ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
    organizer,
    // They chose the time themselves, so there's nothing to accept.
    ...(e.attendee && method !== 'publish' ? [`ATTENDEE;CN=${quoted(e.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:${mailto(e.attendee.email)}`] : []),
    `STATUS:${method === 'cancel' ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(fold).join('\r\n')}\r\n`
}

export function calendarAttachment(e: CalendarEntry, method: CalendarMethod, at: Date): CalendarAttachment {
  return { filename: method === 'cancel' ? 'cancelled.ics' : 'invite.ics', content: calendarFile(e, method, at), contentType: `text/calendar; charset=utf-8; method=${method.toUpperCase()}` }
}

type LinkEntry = Pick<CalendarEntry, 'start' | 'end' | 'summary' | 'location'>

/** Opens Google Calendar with the event filled in. The guest's private link stays out: these addresses go to Google and Microsoft. */
export function googleCalendarLink(e: LinkEntry) {
  const query = new URLSearchParams({ action: 'TEMPLATE', text: e.summary, dates: `${utc(e.start)}/${utc(e.end)}`, ...(e.location ? { location: e.location } : {}) })
  return `https://calendar.google.com/calendar/render?${query}`
}

export function outlookCalendarLink(e: LinkEntry) {
  const query = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: e.summary, startdt: e.start.toISOString(), enddt: e.end.toISOString(), ...(e.location ? { location: e.location } : {}) })
  // Outlook shows a plus sign where a form-encoded space should be.
  return `https://outlook.live.com/calendar/0/deeplink/compose?${query.toString().replace(/\+/g, '%20')}`
}
