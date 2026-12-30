import { clockLabel } from '@/lib/time-input'
import { formatClock, localDay, merge, parseClock, weekdayOf, zonedParts, zonedTime, type Interval } from '@/lib/slots'
import { MAX_LOOKAHEAD_DAYS } from './when'

// The exact times a host picks for a one-off meeting (D-167): "Tuesday 9 to 12, Thursday 2 to 4". They're saved as moments,
// so they mean the same whoever hosts it and wherever they are.

/** As it's saved: two moments, like "2027-01-05T09:00:00.000Z". */
export interface OpenTime { start: string; end: string }

/** As it's typed: a day like "2027-01-05" and two times like "09:00". */
export interface TypedTime { date: string; start: string; end: string }

export const MAX_OPEN_TIMES = 20

/** What's saved, in order. Null when the usual hours count. Anything that can't be read isn't open. */
export function parseOpenTimes(value: unknown): Interval[] | null {
  if (value === null || value === undefined) return null
  if (!Array.isArray(value)) return []
  return merge(value.flatMap((v) => {
    const [start, end] = [new Date(v?.start), new Date(v?.end)]
    // Nothing the form makes is longer than a day.
    return end.getTime() > start.getTime() && end.getTime() - start.getTime() <= 25 * 3600_000 ? [{ start, end }] : []
  }))
}

/** Reads what was typed, in the time zone it was typed in. `shortest` is the shortest meeting that has to fit. */
export function readOpenTimes(value: unknown, { timeZone, shortest, now }: { timeZone: string; shortest: number; now: Date }): { times: OpenTime[]; error?: undefined } | { times?: undefined; error: string } {
  const rows = Array.isArray(value) ? value.slice(0, MAX_OPEN_TIMES + 1) as Partial<TypedTime>[] : []
  if (!rows.length) return { error: 'Add at least one time' }
  if (rows.length > MAX_OPEN_TIMES) return { error: `Add at most ${MAX_OPEN_TIMES} times` }
  const last = now.getTime() + MAX_LOOKAHEAD_DAYS * 86_400_000
  const found: Interval[] = []
  for (const row of rows) {
    if (typeof row?.date !== 'string' || weekdayOf(row.date) === null) return { error: 'Choose a day for each time' }
    const [from, to] = [parseClock(String(row.start ?? '')), parseClock(String(row.end ?? ''))]
    if (from === null || to === null) return { error: 'Choose when each one starts and ends' }
    if (to <= from) return { error: 'Each one has to end after it starts' }
    if (to - from < shortest) return { error: `Each one has to be long enough for the meeting, at least ${shortest} minutes` }
    const [y, m, d] = row.date.split('-').map(Number)
    const at = (minutes: number) => (minutes === 1440 ? zonedTime(y, m, d + 1, 0, timeZone) : zonedTime(y, m, d, minutes, timeZone))
    const time = { start: at(from), end: at(to) }
    if (time.end <= now) return { error: 'One of these times has passed' }
    if (time.start.getTime() > last) return { error: `Choose days in the next ${MAX_LOOKAHEAD_DAYS} days` }
    found.push(time)
  }
  return { times: merge(found).map((t) => ({ start: t.start.toISOString(), end: t.end.toISOString() })) }
}

/** What's saved, as someone in `timeZone` would type it. One that's over midnight there takes two rows. */
export function typedTimes(times: Interval[], timeZone: string): TypedTime[] {
  return times.flatMap(({ start, end }) => {
    const [from, to] = [zonedParts(start, timeZone), zonedParts(end, timeZone)]
    const [first, last] = [localDay(start, timeZone), localDay(end, timeZone)]
    const [a, b] = [formatClock(from.hour * 60 + from.minute), formatClock(to.hour * 60 + to.minute)]
    if (first === last) return [{ date: first, start: a, end: b }]
    const rest = b === '00:00' ? [] : [{ date: last, start: '00:00', end: b }]
    return [{ date: first, start: a, end: '24:00' }, ...rest]
  })
}

/** "Tue, Jan 5, 9:00 AM–12:00 PM", or "3 days from Tue, Jan 5". Only times still to come. */
export function openTimesText(times: Interval[], timeZone: string, now = new Date()): string {
  const left = times.filter((t) => t.end > now)
  if (!left.length) return 'Its times have passed'
  const day = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(d)
  const days = new Set(left.map((t) => localDay(t.start, timeZone)))
  if (days.size > 1) return `${days.size} days from ${day(left[0].start)}`
  const clock = (d: Date) => { const p = zonedParts(d, timeZone); return clockLabel(p.hour * 60 + p.minute) }
  return `${day(left[0].start)}, ${left.length > 1 ? `${left.length} times` : `${clock(left[0].start)}–${clock(left[0].end)}`}`
}
