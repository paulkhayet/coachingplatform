import { localDay } from '@/lib/zoned-time'

// The most bookings someone takes in a day (D-090), a week or a month (D-160). Null is no limit.

export interface Most {
  maxPerDay: number | null
  maxPerWeek: number | null
  maxPerMonth: number | null
}

/** Weeks go from Sunday to Saturday, as they do on the Bookings calendar. Named after their first day. */
const weekOf = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`)
  return new Date(date.getTime() - date.getUTCDay() * 86_400_000).toISOString().slice(0, 10)
}

/** `near` is how many days either side of a time are sure to cover the whole of its day, week or month, wherever the host is. */
const PERIODS = [
  { most: 'maxPerDay', near: 2, of: (day: string) => day },
  { most: 'maxPerWeek', near: 8, of: weekOf },
  { most: 'maxPerMonth', near: 33, of: (day: string) => day.slice(0, 7) },
] as const

const applying = (most: Most) => PERIODS.filter((p) => most[p.most] !== null)

export const hasLimit = (most: Most | null): most is Most => most !== null && applying(most).length > 0

/** How many days either side of a time to count bookings in. */
export const daysNear = (most: Most) => Math.max(0, ...applying(most).map((p) => p.near))

/** Given when their bookings start, says whether a time is in a day, week or month that has no room for more. */
export function fullTimes(most: Most, taken: Date[], timezone: string): (start: Date) => boolean {
  const days = taken.map((t) => localDay(t, timezone))
  const full = applying(most).map(({ most: key, of }) => {
    const counts = new Map<string, number>()
    for (const day of days) counts.set(of(day), (counts.get(of(day)) ?? 0) + 1)
    return { of, periods: new Set([...counts].filter(([, n]) => n >= most[key]!).map(([period]) => period)) }
  }).filter((f) => f.periods.size > 0)
  if (!full.length) return () => false
  return (start) => {
    const day = localDay(start, timezone)
    return full.some((f) => f.periods.has(f.of(day)))
  }
}

/** The most each can be set to, and what it's called. */
export const MOST_FIELDS = [
  { name: 'maxPerDay', max: 100, after: 'a day' },
  { name: 'maxPerWeek', max: 500, after: 'a week' },
  { name: 'maxPerMonth', max: 2000, after: 'a month' },
] as const satisfies readonly { name: keyof Most; max: number; after: string }[]
