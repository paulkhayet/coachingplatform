import { describe, expect, it } from 'vitest'
import { dollars, progressText, salesComparedText, siteCountedSince, sourceInText, whenText } from './view'

describe('our own page of numbers (D-147)', () => {
  it('says the furthest someone has got, or what they’re stuck on', () => {
    const none = { confirmed: false, setUp: false, calendar: false, opened: false, booked: false }
    expect([none, { ...none, confirmed: true }, { ...none, confirmed: true, setUp: true }, { ...none, setUp: true, calendar: true }, { ...none, setUp: true, opened: true }, { ...none, setUp: true, opened: true, booked: true }].map(progressText)).toEqual([
      { text: 'Hasn’t confirmed their email', stuck: true }, { text: 'Hasn’t made their page', stuck: true }, { text: 'Has a page', stuck: false },
      { text: 'Connected a calendar', stuck: false }, { text: 'Shared their link', stuck: false }, { text: 'Booked by a guest', stuck: false },
    ])
  })

  it('says when, by the calendar where the reader is', () => {
    const now = new Date('2027-01-10T06:00:00Z') // Still the 9th in Los Angeles.
    const at = (iso: string) => whenText(iso, now, 'America/Los_Angeles')
    expect(['2027-01-09T09:00:00Z', '2027-01-09T07:00:00Z', '2027-01-04T20:00:00Z', '2026-12-20T20:00:00Z', '2026-01-20T20:00:00Z', '2027-01-10T07:00:00Z'].map(at)).toEqual(['today', 'yesterday', '5 days ago', 'Dec 20', 'Jan 20, 2026', 'today'])
  })

  it('writes money', () => {
    expect([0, 4900, 4950, 1234500].map(dollars)).toEqual(['$0', '$49', '$49.50', '$12,345'])
    expect([salesComparedText(4900, 0, 'x'), salesComparedText(4900, 4900, 'the 30 days before'), salesComparedText(9800, 4900, 'the 30 days before'), salesComparedText(0, 4900, 'the 30 days before')])
      .toEqual([null, 'Same as the 30 days before', '$49 more than the 30 days before', '$49 less than the 30 days before'])
  })

  it('says where someone came from', () => {
    expect(['a booking page', 'beta', 'reddit.com'].map(sourceInText)).toEqual(['a booking page', 'Beta', 'reddit.com'])
  })

  it('says since when visitors are counted, while that matters', () => {
    expect(siteCountedSince({ from: new Date('2026-12-01T08:00:00Z') })).toBe('Visitors are counted from December 29, 2026.')
    expect(siteCountedSince({ from: new Date('2027-02-01T08:00:00Z') })).toBeNull()
  })
})
