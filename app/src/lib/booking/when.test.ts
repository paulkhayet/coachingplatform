import { describe, expect, it } from 'vitest'
import { awayText, plainTime, timeRange } from './when'

const at = (iso: string) => new Date(iso)

describe('plainTime', () => {
  it('writes a time the same way in every browser', () => {
    expect(plainTime('3:00\u202fPM GMT+0')).toBe('3:00 PM GMT')
    expect(plainTime('GMT')).toBe('GMT')
    expect(plainTime('GMT-0')).toBe('GMT')
  })
  it('leaves other zones alone', () => {
    for (const zone of ['GMT+1', 'GMT-3', 'GMT+0:30', 'GMT+05', 'PST']) expect(plainTime(zone)).toBe(zone)
  })
})

describe('timeRange', () => {
  it('says AM or PM once when both ends share it', () => {
    expect(timeRange(at('2026-12-28T10:00:00Z'), at('2026-12-28T10:45:00Z'), 'UTC')).toBe('10:00 – 10:45 AM')
  })
  it('says both across noon and midnight', () => {
    expect(timeRange(at('2026-12-28T11:30:00Z'), at('2026-12-28T12:15:00Z'), 'UTC')).toBe('11:30 AM – 12:15 PM')
    expect(timeRange(at('2026-12-28T23:30:00Z'), at('2026-12-29T00:15:00Z'), 'UTC')).toBe('11:30 PM – 12:15 AM')
  })
  it('adds the time zone when asked', () => {
    expect(timeRange(at('2026-07-01T17:00:00Z'), at('2026-07-01T17:30:00Z'), 'America/New_York', { zone: true })).toBe('1:00 – 1:30 PM EDT')
  })
})

describe('awayText', () => {
  it('names one day once', () => {
    expect(awayText(at('2026-12-29T15:00:00Z'), at('2026-12-29T17:00:00Z'), 'UTC')).toBe('Tue, Dec 29, 3:00 – 5:00 PM')
  })
  it('leaves the times out of whole days', () => {
    expect(awayText(at('2027-01-07T00:00:00Z'), at('2027-01-12T00:00:00Z'), 'UTC')).toBe('Thu, Jan 7 – Mon, Jan 11')
    expect(awayText(at('2027-01-07T00:00:00Z'), at('2027-01-08T00:00:00Z'), 'UTC')).toBe('Thu, Jan 7')
    // The clocks go forward that day, so it's 23 hours long.
    expect(awayText(at('2027-03-14T05:00:00Z'), at('2027-03-15T04:00:00Z'), 'America/New_York')).toBe('Sun, Mar 14')
  })
  it('keeps the evening before midnight on its own day', () => {
    expect(awayText(at('2027-01-07T18:00:00Z'), at('2027-01-08T00:00:00Z'), 'UTC')).toBe('Thu, Jan 7, 6:00 PM – 12:00 AM')
  })
  it('gives both ends over several days', () => {
    expect(awayText(at('2027-01-07T12:00:00Z'), at('2027-01-09T09:30:00Z'), 'UTC')).toBe('Thu, Jan 7, 12:00 PM – Sat, Jan 9, 9:30 AM')
  })
})
