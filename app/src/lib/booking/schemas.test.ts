import { describe, expect, it } from 'vitest'
import { bookingPageSchema, groupByDay, guestBookingSchema, isPhoneNumber, pageSlugify } from './schemas'

const page = {
  title: 'Free intro call',
  slug: 'intro-call',
  description: '',
  durationMinutes: '30',
  locationType: 'video_link',
  locationDetail: 'https://zoom.us/j/123',
  minNoticeMinutes: '240',
  windowDays: '30',
  bufferBeforeMinutes: '0',
  bufferAfterMinutes: '15',
  maxPerDay: '',
  maxPerWeek: '',
  maxPerMonth: '',
  active: true,
}

describe('booking page validation', () => {
  it('accepts a sensible page and turns numbers from the form into numbers', () => {
    const parsed = bookingPageSchema.parse(page)
    expect(parsed.durationMinutes).toBe(30)
    expect(parsed.bufferAfterMinutes).toBe(15)
  })

  it('takes a daily limit, or none', () => {
    const limit = (maxPerDay: string) => bookingPageSchema.safeParse({ ...page, maxPerDay })
    expect([limit(''), limit(' '), limit('3')].map((r) => r.data?.maxPerDay)).toEqual([null, null, 3])
    expect(['0', '-1', '2.5', '101', 'lots'].map((v) => limit(v).success)).toEqual([false, false, false, false, false])
  })

  it('rejects bad links, lengths and buffers', () => {
    expect(bookingPageSchema.safeParse({ ...page, slug: 'Intro Call!' }).success).toBe(false)
    expect(bookingPageSchema.safeParse({ ...page, durationMinutes: '2' }).success).toBe(false)
    expect(bookingPageSchema.safeParse({ ...page, bufferBeforeMinutes: '-5' }).success).toBe(false)
    expect(bookingPageSchema.safeParse({ ...page, durationMinutes: '30.5' }).success).toBe(false)
  })

  it('makes a link from the name', () => {
    expect(pageSlugify('Free Intro Call — 30 min!')).toBe('free-intro-call-30-min')
  })
})

describe('guest booking validation', () => {
  const guest = { start: '2026-11-09T17:00:00.000Z', name: ' Jo ', email: ' Jo@Example.com ', phone: '', notes: '', timezone: 'America/Chicago', website: '' }

  it('cleans up name and email', () => {
    expect(guestBookingSchema.parse(guest)).toMatchObject({ name: 'Jo', email: 'jo@example.com' })
  })

  it('rejects a filled-in honeypot and a missing time', () => {
    expect(guestBookingSchema.safeParse({ ...guest, website: 'http://spam' }).success).toBe(false)
    expect(guestBookingSchema.safeParse({ ...guest, start: 'tomorrow' }).success).toBe(false)
  })
})

describe('groupByDay', () => {
  it('groups start times by the guest’s calendar day', () => {
    // 23:30 UTC on the 9th is still the 9th in New York but the 10th in Berlin.
    const starts = ['2026-11-09T15:00:00.000Z', '2026-11-09T23:30:00.000Z']
    expect([...groupByDay(starts, 'America/New_York').keys()]).toEqual(['2026-11-09'])
    expect([...groupByDay(starts, 'Europe/Berlin').keys()]).toEqual(['2026-11-09', '2026-11-10'])
  })
})

describe('phone numbers (D-091)', () => {
  it('takes numbers however people write them, and nothing that couldn’t be called', () => {
    for (const ok of ['5550100199', '(555) 010-0199', '+44 20 7946 0000', '555.010.0199 ext. 12', '+1 555 010 0199 x4', '010/234 56 78']) expect([ok, isPhoneNumber(ok)]).toEqual([ok, true])
    for (const bad of ['', '12345', 'call me', '555-CALL-NOW', '+1 555 010 0199 or 555 010 0200', '1234567890123456', 'ext 12', '555 0100 199<script>']) expect([bad, isPhoneNumber(bad)]).toEqual([bad, false])
  })
})
