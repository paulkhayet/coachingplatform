import { describe, expect, it } from 'vitest'
import { hostNewBooking } from './emails'
import { READY_MADE_NOTE, guestMeetingDetail, hostSendsLink, isLink, makesOwnLink } from './meeting'
import { LOCATION_TYPES, bookingPageSchema } from './schemas'

describe('meeting details for guests', () => {
  it('shows the link once there is one', () => {
    expect(guestMeetingDetail({ locationType: 'google_meet', locationDetail: 'https://meet.google.com/abc' }, 'Paula')).toBe('https://meet.google.com/abc')
  })

  it('says who will send it when it couldn’t be made', () => {
    expect(guestMeetingDetail({ locationType: 'google_meet', locationDetail: null }, 'Paula')).toBe('Paula will send you the meeting link.')
    expect(guestMeetingDetail({ locationType: 'zoom', locationDetail: null }, 'Paula')).toBe('Paula will send you the meeting link.')
  })

  it('stays quiet about details a host left blank', () => {
    expect(guestMeetingDetail({ locationType: 'phone', locationDetail: null }, 'Paula')).toBeNull()
  })

  it('only treats web addresses as links', () => {
    expect(isLink('https://meet.google.com/abc')).toBe(true)
    expect(isLink('I’ll email you the link: https://example.com')).toBe(false)
    expect(isLink('javascript:alert(1)')).toBe(false)
    expect(isLink(null)).toBe(false)
  })

  it('offers every place to meet that can be saved', () => {
    expect(LOCATION_TYPES.map((l) => l.value).sort()).toEqual([...bookingPageSchema.shape.locationType.options].sort())
    expect(LOCATION_TYPES.filter((l) => makesOwnLink(l.value)).map((l) => l.value)).toEqual(['google_meet', 'zoom'])
  })
})

describe('a link the host sends themselves', () => {
  const readyMade = { locationType: 'video_link' as const, locationDetail: READY_MADE_NOTE }

  it('is promised to guests by name', () => {
    expect(guestMeetingDetail(readyMade, 'Dana')).toBe('Dana will email you the meeting link before you meet.')
    expect(guestMeetingDetail({ ...readyMade, locationDetail: null }, 'Dana')).toBe('Dana will email you the meeting link before you meet.')
  })

  it('leaves a host’s own words and links alone', () => {
    expect(guestMeetingDetail({ ...readyMade, locationDetail: 'I’ll text you a Teams link.' }, 'Dana')).toBe('I’ll text you a Teams link.')
    expect(hostSendsLink({ ...readyMade, locationDetail: 'https://example.com/room' })).toBe(false)
    expect(hostSendsLink({ ...readyMade, locationType: 'phone' })).toBe(false)
  })

  const start = new Date('2027-01-06T18:00:00Z')
  const booking = { businessName: 'Dana', hostName: 'Dana', guestName: 'Grace', title: '30-minute meeting', start, end: new Date(start.getTime() + 30 * 60_000), timeZone: 'America/Los_Angeles', extras: [], url: 'https://www.schedulefa.st/app/bookings/1' }

  it('is asked for in the email about the booking', () => {
    const m = hostNewBooking({ ...booking, guestEmail: 'grace@example.com', hostSendsLink: true })
    expect(m.text).toContain('Grace needs a meeting link from you. Reply to this email with one')
    expect(m.text).toContain('See this booking: https://www.schedulefa.st/app/bookings/1')
  })

  it('isn’t mentioned when there’s nothing to send, or nobody to send it to', () => {
    expect(hostNewBooking({ ...booking, guestEmail: 'grace@example.com' }).text).not.toContain('needs a meeting link')
    expect(hostNewBooking({ ...booking, guestEmail: null, hostSendsLink: true }).text).not.toContain('needs a meeting link')
  })
})
