import { describe, expect, it } from 'vitest'
import { VISITS_SINCE, aheadText, byHour, byWeekday, comparedText, countedSince, dailyRows, hoursText, lengthName, overTime, periodFor, rangeFrom, rateText, shareText, ticksFor, topFew, visitsCompare, whoseBookings } from './analytics-view'

const LA = 'America/Los_Angeles'
const now = new Date('2026-12-29T18:30:00Z') // Tuesday, 10:30 AM in Los Angeles

describe('analytics (D-145)', () => {
  it('opens with 30 days, and ignores ranges it doesn’t have', () => {
    expect([rangeFrom('12w'), rangeFrom('12m'), rangeFrom(undefined), rangeFrom('9y'), rangeFrom('toString'), rangeFrom(['12w'])]).toEqual(['12w', '12m', '30d', '30d', '30d', '30d'])
  })

  it('covers 30 whole days in the business’s time zone, today included', () => {
    const p = periodFor('30d', now, LA)
    expect(p.from.toISOString()).toBe('2026-11-30T08:00:00.000Z')
    expect(p.buckets).toHaveLength(30)
    expect(p.buckets[0]).toEqual({ start: '2026-11-30', label: 'Mon, Nov 30', short: 'Nov 30' })
    expect(p.buckets.at(-1)!.start).toBe('2026-12-29')
    // Already tomorrow in Auckland.
    expect(periodFor('30d', now, 'Pacific/Auckland').buckets.at(-1)!.start).toBe('2026-12-30')
  })

  it('compares with the same length of time before, up to the same point', () => {
    const p = periodFor('30d', now, LA)
    // The clocks go back on November 1.
    expect(p.before.from.toISOString()).toBe('2026-10-31T07:00:00.000Z')
    expect(p.before.to.getTime() - p.before.from.getTime()).toBe(now.getTime() - p.from.getTime())
    const w = periodFor('12w', now, LA)
    expect(w.before.to.getTime()).toBeLessThan(w.from.getTime())
  })

  it('starts weeks on Sunday and months on the 1st, across a new year', () => {
    const w = periodFor('12w', now, LA)
    expect(w.buckets).toHaveLength(12)
    expect(w.buckets.at(-1)!.start).toBe('2026-12-27')
    expect(w.buckets.at(-1)!.label).toBe('Dec 27 – Jan 2')
    const m = periodFor('12m', new Date('2027-03-31T12:00:00Z'), LA)
    expect([m.buckets[0], m.buckets.at(-1)]).toEqual([{ start: '2026-04-01', label: 'April 2026', short: 'Apr' }, { start: '2027-03-01', label: 'March 2027', short: 'Mar' }])
    expect(m.before.from.toISOString()).toBe('2025-04-01T07:00:00.000Z')
  })

  it('adds days up into weeks and says what was cancelled', () => {
    const { buckets } = periodFor('12w', now, LA)
    const c = overTime('12w', buckets, [{ day: '2026-12-26', n: 2, cancelled: 0 }, { day: '2026-12-27', n: 1, cancelled: 0 }, { day: '2026-12-29', n: 3, cancelled: 1 }, { day: '2020-01-01', n: 9, cancelled: 0 }])
    expect(c.slice(-2).map((x) => [x.value, x.note])).toEqual([[2, undefined], [4, '1 later cancelled']])
    expect(c.reduce((sum, x) => sum + x.value, 0)).toBe(6)
    // Always today's or this week's label, and few enough of them for a phone.
    expect(c.at(-1)!.tick).toEqual({ text: 'Dec 27', wide: false })
    expect(c.filter((x) => x.tick && !x.tick.wide)).toHaveLength(4)
  })

  it('shows every weekday, and enough hours to look like a day', () => {
    expect(byWeekday([{ day: 2, n: 5 }]).map((c) => c.value)).toEqual([0, 0, 5, 0, 0, 0, 0])
    const one = byHour([{ hour: 13, n: 4 }])
    expect(one).toHaveLength(8)
    expect(one.find((c) => c.value)!.label).toBe('1 PM to 2 PM')
    expect(byHour([{ hour: 0, n: 1 }]).map((c) => c.label)[0]).toBe('12 AM to 1 AM')
    expect(byHour([{ hour: 23, n: 1 }]).at(-1)!.label).toBe('11 PM to 12 AM')
    expect(byHour([{ hour: 0, n: 1 }, { hour: 23, n: 1 }])).toHaveLength(24)
    expect(byHour([])).toEqual([])
  })

  it('folds a long list of event types into one last line, losing none', () => {
    const rows = [9, 8, 7, 3, 2, 1, 1].map((n, i) => ({ title: `T${i}`, n, visitors: n * 10, booked: n }))
    expect(topFew(rows.slice(0, 6))).toHaveLength(6)
    const top = topFew(rows)
    expect(top.at(-1)).toEqual({ title: '2 others', n: 2, visitors: 20, booked: 2, rest: true })
    expect(top.reduce((sum, t) => sum + t.n, 0)).toBe(31)
  })

  it('puts round numbers up the side, always reaching the tallest column', () => {
    expect([0, 1, 3, 7, 12, 30, 100, 950].map(ticksFor)).toEqual([[0, 1], [0, 1], [0, 1, 2, 3], [0, 2, 4, 6, 8], [0, 5, 10, 15], [0, 10, 20, 30], [0, 50, 100], [0, 500, 1000]])
    for (let n = 1; n < 3000; n += 7) { const t = ticksFor(n); expect(t.at(-1)!).toBeGreaterThanOrEqual(n); expect(t.length).toBeLessThanOrEqual(5) }
  })

  it('says since when visits are counted, and only compares with a time that was counted', () => {
    const after = (days: number) => periodFor('30d', new Date(VISITS_SINCE.getTime() + days * 86_400_000), LA)
    expect(countedSince(after(3))).toBe('Visitors and moved bookings are counted from December 29, 2026.')
    expect([countedSince(after(31)), visitsCompare(after(31)), visitsCompare(after(61))]).toEqual([null, false, true])
  })

  it('makes a file with a row for every day, blank before visits were counted', () => {
    const rows = dailyRows(periodFor('30d', new Date('2027-01-05T18:00:00Z'), LA), LA, [{ day: '2026-12-08', n: 2, cancelled: 1 }], [{ day: '2027-01-04', n: 9, chose: 4, booked: 2 }])
    expect(rows).toHaveLength(31)
    expect(rows.slice(0, 3)).toEqual([['Date', 'Visitors', 'Visitors who chose a time', 'Visitors who booked', 'Bookings made', 'Of those, later cancelled'], ['2026-12-07', '', '', '', 0, 0], ['2026-12-08', '', '', '', 2, 1]])
    expect(rows.slice(-2)).toEqual([['2027-01-04', 9, 4, 2, 0, 0], ['2027-01-05', 0, 0, 0, 0, 0]])
    expect(rows.filter((r) => r[1] === '')).toHaveLength(22)
  })

  it('says it in words', () => {
    expect([rateText(0, 0), rateText(0, 4), rateText(1, 4)]).toEqual(['–', '0%', '25%'])
    expect([15, 45, 60, 75, 90, 120].map(lengthName)).toEqual(['15 minutes', '45 minutes', '1 hour', '75 minutes', '1.5 hours', '2 hours'])
    expect(comparedText(12, 4, '30d')).toBe('8 more than the 30 days before')
    expect(comparedText(3, 4, '12w')).toBe('1 fewer than the 12 weeks before')
    expect(comparedText(4, 4, '12m')).toBe('Same as the 12 months before')
    expect(comparedText(4, 0, '30d')).toBeNull()
    expect([shareText(0, 5), shareText(1, 3), shareText(1, 900)]).toEqual(['0%', '33%', 'Under 1%'])
    expect([0, 45, 60, 90, 870].map(hoursText)).toEqual(['0 min', '45 min', '1 hour', '1.5 hours', '14.5 hours'])
    expect([null, 600, 3600, 5 * 3600, 86_400, 3.4 * 86_400].map(aheadText)).toEqual(['None yet', 'Under an hour', '1 hour', '5 hours', '1 day', '3 days'])
  })

  it('lets owners and administrators choose whose, and gives everyone else their own', () => {
    const people = [{ id: 'a' }, { id: 'b' }]
    const team = { personal: false, membershipId: 'b', people }
    expect(whoseBookings({ ...team, managesHosts: true })).toBeNull()
    expect(whoseBookings({ ...team, managesHosts: true, asked: 'a' })).toBe('a')
    expect(whoseBookings({ ...team, managesHosts: true, asked: 'someone-elsewhere' })).toBeNull()
    expect(whoseBookings({ ...team, managesHosts: false, asked: 'a' })).toBe('b')
    expect(whoseBookings({ ...team, managesHosts: false, people: [] })).toBe('b')
    expect(whoseBookings({ personal: true, managesHosts: true, membershipId: 'a', people: [] })).toBeNull()
  })
})
