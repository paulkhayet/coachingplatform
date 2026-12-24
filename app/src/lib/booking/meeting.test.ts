import { describe, expect, it } from 'vitest'
import { guestMeetingDetail, isLink, makesOwnLink } from './meeting'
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
