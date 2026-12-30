import { describe, expect, it } from 'vitest'
import { bookableStarts, formatClock, hoursForBusiness, merge, openIntervals, parseClock, parseDateHours, roundTheClock, subtract, weekdayOf, weeklyHoursSchema, zonedTime } from './slots'

const iso = (d: Date) => d.toISOString()
const at = (s: string) => new Date(s)
const NY = 'America/New_York'
const LA = 'America/Los_Angeles'

describe('zonedTime', () => {
  it('converts local wall time to the right instant on either side of daylight saving', () => {
    expect(iso(zonedTime(2026, 7, 14, 9 * 60, NY))).toBe('2026-07-14T13:00:00.000Z') // EDT, UTC-4
    expect(iso(zonedTime(2026, 12, 14, 9 * 60, NY))).toBe('2026-12-14T14:00:00.000Z') // EST, UTC-5
    expect(iso(zonedTime(2026, 7, 14, 9 * 60, 'America/Phoenix'))).toBe('2026-07-14T16:00:00.000Z') // no DST
  })

  it('moves a time skipped by spring-forward later, and picks the first of a repeated fall-back time', () => {
    // 2027-03-14: 2:00 a.m. EST jumps to 3:00 a.m. EDT, so 2:30 doesn't exist.
    expect(iso(zonedTime(2027, 3, 14, 2 * 60 + 30, NY))).toBe('2027-03-14T07:30:00.000Z') // 3:30 EDT
    // 2026-11-01: 1:30 a.m. happens twice; use the first (EDT).
    expect(iso(zonedTime(2026, 11, 1, 90, NY))).toBe('2026-11-01T05:30:00.000Z')
  })
})

describe('openIntervals', () => {
  const weekdays9to5 = [1, 2, 3, 4, 5].map((day) => ({ day, start: 9 * 60, end: 17 * 60 }))

  it('keeps 9:00 local on the days around a daylight-saving change', () => {
    // Fri 2026-10-30 (EDT) and Mon 2026-11-02 (EST).
    const open = openIntervals(weekdays9to5, NY, at('2026-10-30T00:00:00Z'), at('2026-11-03T00:00:00Z'))
    expect(open.map((i) => [iso(i.start), iso(i.end)])).toEqual([
      ['2026-10-30T13:00:00.000Z', '2026-10-30T21:00:00.000Z'],
      ['2026-11-02T14:00:00.000Z', '2026-11-02T22:00:00.000Z'],
    ])
  })

  it('uses the coach’s own time zone and day of week', () => {
    // Sunday 8 p.m.–midnight Pacific is Monday 03:00–07:00 UTC.
    const open = openIntervals([{ day: 0, start: 20 * 60, end: 24 * 60 }], LA, at('2026-11-08T00:00:00Z'), at('2026-11-10T00:00:00Z'))
    expect(open.map((i) => [iso(i.start), iso(i.end)])).toEqual([['2026-11-09T04:00:00.000Z', '2026-11-09T08:00:00.000Z']])
  })

  it('removes time off and clips to the requested range', () => {
    const open = openIntervals(weekdays9to5, NY, at('2026-11-09T15:00:00Z'), at('2026-11-10T00:00:00Z'), [
      { start: at('2026-11-09T17:00:00Z'), end: at('2026-11-09T18:00:00Z') }, // 12–1 p.m. lunch
    ])
    expect(open.map((i) => [iso(i.start), iso(i.end)])).toEqual([
      ['2026-11-09T15:00:00.000Z', '2026-11-09T17:00:00.000Z'],
      ['2026-11-09T18:00:00.000Z', '2026-11-09T22:00:00.000Z'],
    ])
  })
})

describe('bookableStarts', () => {
  const open = [{ start: at('2026-11-09T14:00:00Z'), end: at('2026-11-09T17:00:00Z') }] // 9–12 EST

  it('offers starts every step that fit the duration', () => {
    const starts = bookableStarts(open, { durationMinutes: 60, now: at('2026-11-01T00:00:00Z') })
    expect(starts.map(iso)).toEqual(['2026-11-09T14:00:00.000Z', '2026-11-09T14:30:00.000Z', '2026-11-09T15:00:00.000Z', '2026-11-09T15:30:00.000Z', '2026-11-09T16:00:00.000Z'])
  })

  it('skips anything that overlaps a busy time, including buffers', () => {
    const starts = bookableStarts(open, {
      durationMinutes: 60,
      bufferAfterMinutes: 15,
      busy: [{ start: at('2026-11-09T16:00:00Z'), end: at('2026-11-09T16:30:00Z') }],
      now: at('2026-11-01T00:00:00Z'),
    })
    // 14:30 + 60 + 15 = 15:45, clear of 16:00. 15:00 + 75 = 16:15 overlaps. 16:30 would end at 17:30, past the window.
    expect(starts.map(iso)).toEqual(['2026-11-09T14:00:00.000Z', '2026-11-09T14:30:00.000Z'])
  })

  it('respects minimum notice', () => {
    const starts = bookableStarts(open, { durationMinutes: 60, minNoticeMinutes: 120, now: at('2026-11-09T13:30:00Z') })
    expect(starts.map(iso)).toEqual(['2026-11-09T15:30:00.000Z', '2026-11-09T16:00:00.000Z'])
  })
})

describe('interval helpers', () => {
  it('merges overlapping and touching intervals and subtracts holes', () => {
    const m = merge([
      { start: at('2026-01-01T10:00:00Z'), end: at('2026-01-01T11:00:00Z') },
      { start: at('2026-01-01T09:00:00Z'), end: at('2026-01-01T10:00:00Z') },
    ])
    expect(m.map((i) => [iso(i.start), iso(i.end)])).toEqual([['2026-01-01T09:00:00.000Z', '2026-01-01T11:00:00.000Z']])
    expect(subtract(m, [{ start: at('2026-01-01T08:00:00Z'), end: at('2026-01-01T12:00:00Z') }])).toEqual([])
  })
})

describe('weekly hours', () => {
  it('parses and formats clock times', () => {
    expect(parseClock('09:30')).toBe(570)
    expect(parseClock('24:00')).toBe(1440)
    expect(parseClock('24:30')).toBeNull()
    expect(parseClock('9am')).toBeNull()
    expect(formatClock(570)).toBe('09:30')
  })

  it('rejects windows that end before they start or overlap on the same day', () => {
    expect(weeklyHoursSchema.safeParse([{ day: 1, start: 600, end: 540 }]).success).toBe(false)
    expect(weeklyHoursSchema.safeParse([{ day: 1, start: 540, end: 720 }, { day: 1, start: 700, end: 800 }]).success).toBe(false)
    expect(weeklyHoursSchema.safeParse([{ day: 1, start: 540, end: 720 }, { day: 1, start: 780, end: 1020 }, { day: 2, start: 540, end: 720 }]).success).toBe(true)
  })
})

describe('intersect', () => {
  it('keeps only the overlap, so a business gets just the hours it is offered', async () => {
    const { intersect } = await import('./slots')
    const day = [{ start: at('2026-11-10T14:00:00Z'), end: at('2026-11-10T22:00:00Z') }] // 9–5 EST
    const offered = [
      { start: at('2026-11-10T13:00:00Z'), end: at('2026-11-10T16:00:00Z') }, // 8–11
      { start: at('2026-11-10T19:00:00Z'), end: at('2026-11-10T23:00:00Z') }, // 2–6
    ]
    expect(intersect(day, offered).map((i) => [iso(i.start), iso(i.end)])).toEqual([
      ['2026-11-10T14:00:00.000Z', '2026-11-10T16:00:00.000Z'],
      ['2026-11-10T19:00:00.000Z', '2026-11-10T22:00:00.000Z'],
    ])
    expect(intersect(day, [])).toEqual([])
  })
})

describe('hoursForBusiness (D-059)', () => {
  it('handles Ariel: Mon–Thu for her practice, Fridays only for an agency open Mon–Fri 9–5 Eastern', async () => {
    const { hoursForBusiness } = await import('./slots')
    const weekdays = (days: number[]) => days.map((day) => ({ day, start: 9 * 60, end: 17 * 60 }))
    const week = { from: at('2026-11-09T00:00:00Z'), to: at('2026-11-16T00:00:00Z') } // Mon Nov 9 – Sun Nov 15
    const practice = hoursForBusiness({ personTimezone: LA, defaultHours: weekdays([1, 2, 3, 4]), businessHours: null, openingHours: null, businessTimezone: LA, ...week })
    expect(practice.map((i) => iso(i.start).slice(0, 10))).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12'])
    const agency = hoursForBusiness({ personTimezone: LA, defaultHours: weekdays([1, 2, 3, 4]), businessHours: weekdays([5]), openingHours: weekdays([1, 2, 3, 4, 5]), businessTimezone: NY, ...week })
    // Friday 9–5 Pacific, cut off at 5 p.m. Eastern (2 p.m. Pacific).
    expect(agency.map((i) => [iso(i.start), iso(i.end)])).toEqual([['2026-11-13T17:00:00.000Z', '2026-11-13T22:00:00.000Z']])
  })

  it('applies time off to every business', async () => {
    const { hoursForBusiness } = await import('./slots')
    const fri = [{ day: 5, start: 9 * 60, end: 17 * 60 }]
    const open = hoursForBusiness({ personTimezone: LA, defaultHours: [], businessHours: fri, openingHours: null, businessTimezone: LA, from: at('2026-11-13T00:00:00Z'), to: at('2026-11-14T08:00:00Z'), timeOff: [{ start: at('2026-11-13T00:00:00Z'), end: at('2026-11-14T08:00:00Z') }] })
    expect(open).toEqual([])
  })
})

describe('an event type’s own hours (D-103)', () => {
  const nineToFive = [1, 2, 3, 4, 5].map((day) => ({ day, start: 9 * 60, end: 17 * 60 }))
  // Mon Nov 9 to Sun Nov 15 in Los Angeles (UTC-8).
  const person = { personTimezone: LA, defaultHours: nineToFive, businessHours: null, openingHours: null, businessTimezone: LA, from: at('2026-11-09T08:00:00Z'), to: at('2026-11-16T08:00:00Z') }
  const open = async (over: object) => (await import('./slots')).hoursForBusiness({ ...person, ...over }).map((i) => [iso(i.start), iso(i.end)])
  const mornings = [1, 3].map((day) => ({ day, start: 9 * 60, end: 12 * 60 }))

  it('replaces the person’s usual hours, and their hours for the business', async () => {
    const both = [['2026-11-09T17:00:00.000Z', '2026-11-09T20:00:00.000Z'], ['2026-11-11T17:00:00.000Z', '2026-11-11T20:00:00.000Z']]
    expect(await open({ eventHours: mornings })).toEqual(both)
    expect(await open({ eventHours: mornings, businessHours: [] })).toEqual(both)
    // Evenings they don't usually work count too.
    expect(await open({ eventHours: [{ day: 6, start: 18 * 60, end: 1440 }, { day: 0, start: 0, end: 60 }] })).toEqual([['2026-11-15T02:00:00.000Z', '2026-11-15T09:00:00.000Z']])
    expect(await open({ eventHours: [] })).toEqual([])
    expect(await open({ eventHours: null })).toHaveLength(5)
  })

  it('still keeps to time off, opening hours and the hours set for a date', async () => {
    expect(await open({ eventHours: mornings, timeOff: [{ start: at('2026-11-09T18:00:00Z'), end: at('2026-11-12T00:00:00Z') }] })).toEqual([['2026-11-09T17:00:00.000Z', '2026-11-09T18:00:00.000Z']])
    expect(await open({ eventHours: mornings, openingHours: [{ day: 1, start: 10 * 60, end: 17 * 60 }] })).toEqual([['2026-11-09T18:00:00.000Z', '2026-11-09T20:00:00.000Z']])
    // Monday they start at 11 and stay late; Wednesday they're off. Mornings stay mornings.
    const dateHours = new Map([['2026-11-09', [{ start: 11 * 60, end: 20 * 60 }]], ['2026-11-11', []], ['2026-11-14', [{ start: 600, end: 840 }]]])
    expect(await open({ eventHours: mornings, dateHours })).toEqual([['2026-11-09T19:00:00.000Z', '2026-11-09T20:00:00.000Z']])
  })
})

describe('describeHours', () => {
  it('joins consecutive days with the same hours', async () => {
    const { describeHours } = await import('./slots')
    const nineToFive = (day: number) => ({ day, start: 540, end: 1020 })
    expect(describeHours([1, 2, 3, 4, 5].map(nineToFive))).toBe('Mon–Fri 9:00 AM–5:00 PM')
    expect(describeHours([nineToFive(1), nineToFive(2), nineToFive(4), { day: 6, start: 600, end: 720 }, { day: 6, start: 780, end: 840 }]))
      .toBe('Mon, Tue 9:00 AM–5:00 PM; Thu 9:00 AM–5:00 PM; Sat 10:00 AM–12:00 PM and 1:00 PM–2:00 PM')
    expect(describeHours([])).toBe('never')
  })
})

describe('default hours', () => {
  it('opens weekdays 9 to 5 in the business time zone for someone who never saved hours', async () => {
    const { DEFAULT_WEEKLY_HOURS, hoursForBusiness } = await import('./slots')
    // Week of Mon Nov 16 2026 in New York (UTC-5).
    const open = hoursForBusiness({ personTimezone: 'America/New_York', defaultHours: DEFAULT_WEEKLY_HOURS, businessHours: null, openingHours: null, businessTimezone: 'America/New_York', from: new Date('2026-11-16T05:00:00Z'), to: new Date('2026-11-23T05:00:00Z') })
    expect(open).toHaveLength(5)
    expect(open[0]).toEqual({ start: new Date('2026-11-16T14:00:00Z'), end: new Date('2026-11-16T22:00:00Z') })
  })
})

describe('hours for one date (D-089)', () => {
  const weekdays9to5 = [1, 2, 3, 4, 5].map((day) => ({ day, start: 9 * 60, end: 17 * 60 }))
  const on = (date: string, ...hours: [number, number][]) => parseDateHours([{ date, hours: hours.map(([start, end]) => ({ start: start * 60, end: end * 60 })) }])
  const show = (open: { start: Date; end: Date }[]) => open.map((i) => [iso(i.start), iso(i.end)])

  it('replaces the usual hours that day only, and opens days that are usually closed', () => {
    const from = at('2026-11-06T05:00:00Z') // Fri 0:00 EST
    const to = at('2026-11-10T05:00:00Z')
    const dates = new Map([...on('2026-11-06', [10, 12], [18, 20]), ...on('2026-11-07', [10, 11])])
    expect(show(openIntervals(weekdays9to5, NY, from, to, [], dates))).toEqual([
      ['2026-11-06T15:00:00.000Z', '2026-11-06T17:00:00.000Z'],
      ['2026-11-06T23:00:00.000Z', '2026-11-07T01:00:00.000Z'],
      ['2026-11-07T15:00:00.000Z', '2026-11-07T16:00:00.000Z'], // Saturday
      ['2026-11-09T14:00:00.000Z', '2026-11-09T22:00:00.000Z'], // Monday as usual
    ])
  })

  it('keeps clock times when the clocks change that day', () => {
    // 2027-03-14 loses 2:00 to 3:00 a.m., so 1:00 to 4:00 is only two hours long.
    const spring = openIntervals([], NY, at('2027-03-13T00:00:00Z'), at('2027-03-16T00:00:00Z'), [], on('2027-03-14', [1, 4]))
    expect(show(spring)).toEqual([['2027-03-14T06:00:00.000Z', '2027-03-14T08:00:00.000Z']])
    expect(bookableStarts(spring, { durationMinutes: 60, now: at('2027-03-01T00:00:00Z') }).map(iso)).toEqual(['2027-03-14T06:00:00.000Z', '2027-03-14T06:30:00.000Z', '2027-03-14T07:00:00.000Z'])
    // 2026-11-01 repeats 1:00 to 2:00 a.m., so midnight to 3:00 is four hours long.
    expect(show(openIntervals([], NY, at('2026-10-31T00:00:00Z'), at('2026-11-03T00:00:00Z'), [], on('2026-11-01', [0, 3])))).toEqual([['2026-11-01T04:00:00.000Z', '2026-11-01T08:00:00.000Z']])
    // Afternoon hours on both of those days read as set.
    expect(show(openIntervals([], NY, at('2027-03-13T00:00:00Z'), at('2027-03-16T00:00:00Z'), [], on('2027-03-14', [13, 24])))).toEqual([['2027-03-14T17:00:00.000Z', '2027-03-15T04:00:00.000Z']])
  })

  it('reads the date in the person’s time zone, not in UTC', () => {
    const open = (zone: string) => show(openIntervals([], zone, at('2027-01-08T00:00:00Z'), at('2027-01-13T00:00:00Z'), [], on('2027-01-10', [8, 9])))
    expect(open('Pacific/Kiritimati')).toEqual([['2027-01-09T18:00:00.000Z', '2027-01-09T19:00:00.000Z']])
    expect(open('Pacific/Pago_Pago')).toEqual([['2027-01-10T19:00:00.000Z', '2027-01-10T20:00:00.000Z']])
  })

  it('still minds time off and the business’s opening hours', () => {
    const open = hoursForBusiness({
      personTimezone: LA, defaultHours: weekdays9to5, businessHours: null, openingHours: weekdays9to5, businessTimezone: NY,
      from: at('2026-11-09T05:00:00Z'), to: at('2026-11-10T05:00:00Z'), dateHours: on('2026-11-09', [6, 12]),
      timeOff: [{ start: at('2026-11-09T15:00:00Z'), end: at('2026-11-09T16:00:00Z') }],
    })
    // 6:00 to 12:00 Pacific is 9:00 to 15:00 Eastern, less an hour off.
    expect(show(open)).toEqual([['2026-11-09T14:00:00.000Z', '2026-11-09T15:00:00.000Z'], ['2026-11-09T16:00:00.000Z', '2026-11-09T20:00:00.000Z']])
  })

  it('closes a date whose hours can’t be read, and knows real dates', () => {
    expect(openIntervals(weekdays9to5, NY, at('2026-11-09T05:00:00Z'), at('2026-11-10T05:00:00Z'), [], parseDateHours([{ date: '2026-11-09', hours: 'broken' }]))).toEqual([])
    expect(['2026-12-24', '2028-02-29', '2027-02-29', '2026-13-01', '', 'soon'].map(weekdayOf)).toEqual([4, 2, null, null, null, null])
  })

  it('goes round the clock from midnight where they are, so times still fall on the hour (D-163)', () => {
    const [day] = roundTheClock('Asia/Kathmandu', at('2026-11-09T10:07:00Z'), at('2026-11-12T00:00:00Z'))
    expect(day).toEqual({ start: at('2026-11-08T18:15:00Z'), end: at('2026-11-12T00:00:00Z') })
  })
})
