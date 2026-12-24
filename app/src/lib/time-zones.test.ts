import { describe, expect, it } from 'vitest'
import { guestBookingSchema } from './booking/schemas'
import { bookableStarts, openIntervals } from './slots'
import { isTimeZone, timeZoneGroups, timeZoneLabel, timeZoneOffset } from './time-zones'
import { businessSchema } from './validation'

describe('time zones', () => {
  it('accepts any real zone, including older names browsers still report', () => {
    for (const zone of ['America/New_York', 'Europe/Madrid', 'Asia/Kolkata', 'Asia/Calcutta', 'America/Argentina/Buenos_Aires', 'Etc/GMT+5', 'UTC']) expect(isTimeZone(zone), zone).toBe(true)
  })
  it('refuses made-up zones, offsets and anything that isn’t text', () => {
    for (const zone of ['Mars/Olympus', '', '+05:00', 'America/New_York; DROP', '../etc', 'x'.repeat(80), null, undefined, 5]) expect(isTimeZone(zone), String(zone)).toBe(false)
  })
  it('labels zones people recognise', () => {
    expect(timeZoneLabel('America/New_York')).toBe('Eastern Time')
    expect(timeZoneLabel('America/Argentina/Buenos_Aires')).toBe('Buenos Aires time')
    expect(timeZoneOffset('Asia/Kolkata')).toBe('GMT+5:30')
  })
  it('lists every supported zone once, and UTC', () => {
    const all = timeZoneGroups().flatMap((g) => g.zones)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toContain('UTC')
    expect(all.length).toBeGreaterThan(400)
  })
  it('lets a business use any zone but not a made-up one', () => {
    const b = { name: 'Rey Studio', slug: 'rey-studio' }
    expect(businessSchema.safeParse({ ...b, timezone: 'Europe/Madrid' }).success).toBe(true)
    expect(businessSchema.safeParse({ ...b, timezone: 'Mars/Olympus' }).success).toBe(false)
  })
  it('drops a guest time zone we can’t use instead of saving it, so their emails still go out', () => {
    const guest = { start: '2027-01-05T15:00:00Z', name: 'Gus', email: 'gus@example.com', phone: '', notes: '', website: '' }
    expect(guestBookingSchema.parse({ ...guest, timezone: 'Asia/Calcutta' }).timezone).toBe('Asia/Calcutta')
    expect(guestBookingSchema.parse({ ...guest, timezone: 'Mars/Olympus' }).timezone).toBe('')
    expect(guestBookingSchema.parse({ ...guest, timezone: '' }).timezone).toBe('')
  })
})

// Hosts can now be anywhere, so the slot maths has to hold in every zone, across every clock change.
describe('weekly hours in every time zone', () => {
  it('always opens 9 to 5 local time and never offers a start twice', () => {
    const from = new Date('2027-01-01T00:00:00Z')
    const to = new Date('2028-01-01T00:00:00Z')
    const hours = [1, 2, 3, 4, 5].map((day) => ({ day, start: 540, end: 1020 }))
    for (const timeZone of timeZoneGroups().flatMap((g) => g.zones)) {
      const open = openIntervals(hours, timeZone, from, to)
      const local = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      const inner = open.slice(1, -1) // the first and last may be cut off by the range
      expect(inner.length, timeZone).toBeGreaterThan(255)
      for (const iv of inner) {
        expect(local.format(iv.start), timeZone).toMatch(/^(Mon|Tue|Wed|Thu|Fri),? 09:00$/)
        expect(local.format(iv.end), timeZone).toMatch(/^(Mon|Tue|Wed|Thu|Fri),? 17:00$/)
      }
      const starts = bookableStarts(inner, { durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, minNoticeMinutes: 0, now: from, busy: [] }).map((d) => d.getTime())
      expect(new Set(starts).size, timeZone).toBe(starts.length)
    }
  }, 60_000)
})
