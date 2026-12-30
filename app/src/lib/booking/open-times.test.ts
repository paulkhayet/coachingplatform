import { describe, expect, it } from 'vitest'
import { openTimesText, parseOpenTimes, readOpenTimes, typedTimes } from './open-times'

const now = new Date('2027-01-04T12:00:00Z')
const read = (rows: unknown, shortest = 30) => readOpenTimes(rows, { timeZone: 'America/New_York', shortest, now })

describe('exact times for a one-off meeting (D-167)', () => {
  it('saves what was typed as moments, and shows them again as typed', () => {
    const rows = [{ date: '2027-01-07', start: '14:00', end: '16:00' }, { date: '2027-01-05', start: '09:00', end: '12:00' }]
    const { times } = read(rows)
    expect(times).toEqual([{ start: '2027-01-05T14:00:00.000Z', end: '2027-01-05T17:00:00.000Z' }, { start: '2027-01-07T19:00:00.000Z', end: '2027-01-07T21:00:00.000Z' }])
    expect(typedTimes(parseOpenTimes(times)!, 'America/New_York')).toEqual([rows[1], rows[0]])
    // Someone in Tokyo sees the same moments, over midnight.
    expect(typedTimes(parseOpenTimes(times)!, 'Asia/Tokyo')).toEqual([{ date: '2027-01-05', start: '23:00', end: '24:00' }, { date: '2027-01-06', start: '00:00', end: '02:00' }, { date: '2027-01-08', start: '04:00', end: '06:00' }])
  })

  it('joins times that touch, and takes one until midnight', () => {
    expect(read([{ date: '2027-01-05', start: '09:00', end: '10:00' }, { date: '2027-01-05', start: '10:00', end: '11:00' }]).times).toHaveLength(1)
    expect(read([{ date: '2027-01-05', start: '22:00', end: '24:00' }]).times).toEqual([{ start: '2027-01-06T03:00:00.000Z', end: '2027-01-06T05:00:00.000Z' }])
  })

  it('says what’s wrong', () => {
    const row = { date: '2027-01-05', start: '09:00', end: '10:00' }
    expect(read([]).error).toBe('Add at least one time')
    expect(read(null).error).toBe('Add at least one time')
    expect(read(Array(21).fill(row)).error).toBe('Add at most 20 times')
    expect(read([{ ...row, date: '' }]).error).toBe('Choose a day for each time')
    expect(read([{ ...row, date: '2027-02-31' }]).error).toBe('Choose a day for each time')
    expect(read([{ ...row, end: '09:00' }]).error).toBe('Each one has to end after it starts')
    expect(read([{ ...row, end: 'soon' }]).error).toBe('Choose when each one starts and ends')
    expect(read([row], 90).error).toContain('at least 90 minutes')
    expect(read([{ ...row, date: '2027-01-03' }]).error).toBe('One of these times has passed')
    expect(read([{ ...row, date: '2027-04-05' }]).error).toBe('Choose days in the next 60 days')
  })

  it('treats what it can’t read as closed, and nothing as the usual hours', () => {
    expect(parseOpenTimes(null)).toBeNull()
    expect(parseOpenTimes('soon')).toEqual([])
    expect(parseOpenTimes([{ start: 'x', end: 'y' }, null, { start: '2027-01-05T10:00:00Z', end: '2027-01-05T09:00:00Z' }, { start: '2027-01-05T10:00:00Z', end: '2027-03-05T09:00:00Z' }])).toEqual([])
  })

  it('sums them up', () => {
    const { times } = read([{ date: '2027-01-05', start: '09:00', end: '12:00' }])
    expect(openTimesText(parseOpenTimes(times)!, 'America/New_York', now)).toBe('Tue, Jan 5, 9:00 AM–12:00 PM')
    const more = parseOpenTimes(read([{ date: '2027-01-05', start: '09:00', end: '12:00' }, { date: '2027-01-07', start: '09:00', end: '12:00' }]).times)!
    expect(openTimesText(more, 'America/New_York', now)).toBe('2 days from Tue, Jan 5')
    expect(openTimesText(more, 'America/New_York', new Date('2027-02-01'))).toBe('Its times have passed')
  })
})
