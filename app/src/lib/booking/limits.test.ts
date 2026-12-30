import { describe, expect, it } from 'vitest'
import { daysNear, fullTimes, hasLimit } from './limits'

const none = { maxPerDay: null, maxPerWeek: null, maxPerMonth: null }
const at = (...times: string[]) => times.map((t) => new Date(t))

describe('the most bookings someone takes (D-160)', () => {
  it('knows when there’s nothing to check', () => {
    expect([hasLimit(null), hasLimit(none), hasLimit({ ...none, maxPerMonth: 1 })]).toEqual([false, false, true])
    expect([daysNear(none), daysNear({ ...none, maxPerDay: 1 }), daysNear({ maxPerDay: 1, maxPerWeek: 1, maxPerMonth: 1 })]).toEqual([0, 2, 33])
    expect(fullTimes(none, at('2031-06-04T10:00Z'), 'UTC')(new Date('2031-06-04T10:00Z'))).toBe(false)
  })

  it('closes a week from Sunday to Saturday, by the host’s own clock', () => {
    // 11 p.m. on Saturday the 7th in Los Angeles is already Sunday in UTC.
    const full = fullTimes({ ...none, maxPerWeek: 2 }, at('2031-06-02T16:00Z', '2031-06-08T06:00Z'), 'America/Los_Angeles')
    expect(at('2031-06-01T06:59Z', '2031-06-01T07:00Z', '2031-06-05T16:00Z', '2031-06-08T06:59Z', '2031-06-08T07:00Z').map(full)).toEqual([false, true, true, true, false])
  })

  it('counts a week that runs over a month, and a month that ends in the middle of a week', () => {
    const taken = at('2031-06-29T10:00Z', '2031-07-05T10:00Z')
    expect(at('2031-06-28T10:00Z', '2031-06-30T10:00Z', '2031-07-04T10:00Z', '2031-07-06T10:00Z').map(fullTimes({ ...none, maxPerWeek: 2 }, taken, 'UTC'))).toEqual([false, true, true, false])
    expect(at('2031-06-30T10:00Z', '2031-07-04T10:00Z', '2032-07-04T10:00Z').map(fullTimes({ ...none, maxPerMonth: 1 }, taken, 'UTC'))).toEqual([true, true, false])
    expect(at('2031-06-30T10:00Z').map(fullTimes({ ...none, maxPerMonth: 2 }, taken, 'UTC'))).toEqual([false])
  })
})
