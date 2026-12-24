import { describe, expect, it } from 'vitest'
import { calendarAttachment, calendarFile, googleCalendarLink, outlookCalendarLink, type CalendarEntry } from './calendar-file'

const entry: CalendarEntry = {
  bookingId: '7d3f8a52-1111-4222-8333-444455556666',
  createdAt: new Date('2031-06-01T08:00:00Z'),
  start: new Date('2031-06-04T10:00:00Z'),
  end: new Date('2031-06-04T10:30:00Z'),
  summary: 'Intro call with Vera Lind',
  description: 'Booked with Vera Lind.',
  location: 'https://meet.google.com/abc-defg-hij',
  organizer: { name: 'Vera Lind', email: 'vera@example.com', sentBy: 'no-reply@schedulefa.st' },
  attendee: { name: 'Gus', email: 'gus@example.com' },
}
const lines = (file: string) => file.replace(/\r\n /g, '').split('\r\n')
const value = (file: string, name: string) => lines(file).find((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`))

describe('calendar files (D-087)', () => {
  it('describes the booking, from the host, without asking the guest to accept', () => {
    const file = calendarFile(entry, 'request', entry.createdAt)
    expect(lines(file).slice(0, 5)).toEqual(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//schedulefa.st//Booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:REQUEST'])
    expect(value(file, 'DTSTART')).toBe('DTSTART:20310604T100000Z')
    expect(value(file, 'DTEND')).toBe('DTEND:20310604T103000Z')
    expect(value(file, 'SEQUENCE')).toBe('SEQUENCE:0')
    expect(value(file, 'ORGANIZER')).toBe('ORGANIZER;CN="Vera Lind";SENT-BY="mailto:no-reply@schedulefa.st":mailto:vera@example.com')
    expect(value(file, 'ATTENDEE')).toBe('ATTENDEE;CN="Gus";ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:gus@example.com')
    expect(value(file, 'LOCATION')).toBe('LOCATION:https://meet.google.com/abc-defg-hij')
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('changes and cancels the same event, with a number that only goes up', () => {
    const first = calendarFile(entry, 'request', entry.createdAt)
    const moved = calendarFile({ ...entry, start: new Date('2031-06-05T10:00:00Z') }, 'request', new Date('2031-06-02T08:00:00Z'))
    const cancelled = calendarFile(entry, 'cancel', new Date('2031-06-02T08:00:01Z'))
    expect(new Set([first, moved, cancelled].map((f) => value(f, 'UID'))).size).toBe(1)
    expect([first, moved, cancelled].map((f) => Number(value(f, 'SEQUENCE')!.slice(9)))).toEqual([0, 86400, 86401])
    expect(value(cancelled, 'METHOD')).toBe('METHOD:CANCEL')
    expect(value(cancelled, 'STATUS')).toBe('STATUS:CANCELLED')
    expect(calendarAttachment(entry, 'cancel', entry.createdAt).contentType).toBe('text/calendar; charset=utf-8; method=CANCEL')
  })

  it('leaves the guest list out of a plain copy, and uses our address when the host has none', () => {
    const file = calendarFile({ ...entry, organizer: { ...entry.organizer, email: null } }, 'publish', entry.createdAt)
    expect(value(file, 'ATTENDEE')).toBeUndefined()
    expect(value(file, 'ORGANIZER')).toBe('ORGANIZER;CN="Vera Lind":mailto:no-reply@schedulefa.st')
  })

  it('can’t be given extra lines by what someone typed', () => {
    const nasty = 'Hi; there, \\ "you"\r\nATTENDEE:mailto:evil@example.com\nBEGIN:VALARM'
    const file = calendarFile({ ...entry, summary: nasty, description: nasty, location: nasty, attendee: { name: nasty, email: 'gus@example.com\r\nX:1' }, organizer: { ...entry.organizer, name: nasty } }, 'request', entry.createdAt)
    expect(lines(file).filter((l) => /^(BEGIN|X)[:;]/.test(l))).toEqual(['BEGIN:VCALENDAR', 'BEGIN:VEVENT'])
    expect(lines(file).filter((l) => l.startsWith('ATTENDEE'))).toHaveLength(1)
    expect(value(file, 'SUMMARY')).toBe('SUMMARY:Hi\\; there\\, \\\\ "you"\\nATTENDEE:mailto:evil@example.com\\nBEGIN:VALARM')
  })

  it('keeps lines within 75 bytes without splitting a letter', () => {
    const summary = 'Réunion de préparation 🎉 '.repeat(12).trim()
    const file = calendarFile({ ...entry, summary }, 'request', entry.createdAt)
    expect(Math.max(...file.split('\r\n').map((l) => Buffer.byteLength(l)))).toBeLessThanOrEqual(75)
    expect(value(file, 'SUMMARY')).toBe(`SUMMARY:${summary}`)
  })

  it('makes links for Google and Outlook', () => {
    const google = new URL(googleCalendarLink(entry))
    expect(google.searchParams.get('dates')).toBe('20310604T100000Z/20310604T103000Z')
    expect(google.searchParams.get('text')).toBe('Intro call with Vera Lind')
    const outlook = outlookCalendarLink({ ...entry, location: null })
    expect(outlook).toContain('subject=Intro%20call%20with%20Vera%20Lind')
    expect(new URL(outlook).searchParams.get('startdt')).toBe('2031-06-04T10:00:00.000Z')
    expect(outlook).not.toContain('location')
  })
})
