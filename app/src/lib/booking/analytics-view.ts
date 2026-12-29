// The Analytics page's dates, scales and words (D-145). Pure functions, so they can be unit tested.

import { WEEKDAYS, zonedParts, zonedTime } from '@/lib/slots'

/** What the page can look back over. The first is what it opens with. */
export const RANGES = {
  '30d': { label: '30 days', last: 'last 30 days', before: 'the 30 days before' },
  '12w': { label: '12 weeks', last: 'last 12 weeks', before: 'the 12 weeks before' },
  '12m': { label: '12 months', last: 'last 12 months', before: 'the 12 months before' },
} as const
export type Range = keyof typeof RANGES

export const rangeFrom = (param: unknown): Range => (typeof param === 'string' && Object.hasOwn(RANGES, param) ? (param as Range) : '30d')

/**
 * Whose bookings someone may count: null for everyone's. Owners and administrators choose, and a personal account has
 * only one person. Everyone else gets their own, whatever they ask for.
 */
export function whoseBookings({ personal, managesHosts, membershipId, asked, people }: { personal: boolean; managesHosts: boolean; membershipId: string; asked?: string; people: { id: string }[] }): string | null {
  if (personal) return null
  if (!managesHosts) return membershipId
  return people.length > 1 && people.some((p) => p.id === asked) ? asked! : null
}

/** When we began counting visits and moved bookings (D-146). Before this there's nothing to show or compare with. */
export const VISITS_SINCE = new Date('2026-12-29T08:00:00Z')

/** Said while the page looks back further than we've been counting. */
export const countedSince = (period: Pick<Period, 'from'>): string | null =>
  period.from < VISITS_SINCE ? `Visitors and moved bookings are counted from ${words({ month: 'long', day: 'numeric', year: 'numeric' }).format(VISITS_SINCE)}.` : null

/** Whether the time before was counted from start to end, so comparing with it means something. */
export const visitsCompare = (period: Pick<Period, 'before'>) => period.before.from >= VISITS_SINCE

/** One column of a chart. `tick` goes under it: always, or only where there's room. */
export interface Column {
  label: string
  value: number
  /** Said after the value, like "2 later cancelled". */
  note?: string
  tick?: { text: string; wide: boolean }
}

/** A day, a week or a month, starting on `start` ("2026-12-29"). */
export interface Bucket { start: string; label: string; short: string }

export interface Period {
  from: Date
  to: Date
  /** The same length of time just before, up to the same point in it, so a week that's half over is compared with half a week. */
  before: { from: Date; to: Date }
  buckets: Bucket[]
}

const DAY_MS = 86_400_000
const key = (d: Date) => d.toISOString().slice(0, 10)
const words = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options })
const shortDay = words({ month: 'short', day: 'numeric' })
const fullDay = words({ weekday: 'short', month: 'short', day: 'numeric' })
const shortMonth = words({ month: 'short' })
const fullMonth = words({ month: 'long', year: 'numeric' })

/** The whole days, weeks (from Sunday) or months to show, in the business's time zone, ending with the current one. */
export function periodFor(range: Range, now: Date, timeZone: string): Period {
  const { year, month, day } = zonedParts(now, timeZone)
  const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d))
  const today = at(year, month, day)
  const count = range === '30d' ? 30 : 12
  const start = (back: number) => (range === '12m' ? at(year, month - back, 1) : range === '12w' ? at(year, month, day - today.getUTCDay() - 7 * back) : at(year, month, day - back))
  const buckets = Array.from({ length: count }, (_, i): Bucket => {
    const d = start(count - 1 - i)
    if (range === '12m') return { start: key(d), label: fullMonth.format(d), short: shortMonth.format(d) }
    if (range === '12w') return { start: key(d), label: `${shortDay.format(d)} – ${shortDay.format(new Date(d.getTime() + 6 * DAY_MS))}`, short: shortDay.format(d) }
    return { start: key(d), label: fullDay.format(d), short: shortDay.format(d) }
  })
  const instant = (d: Date) => zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, timeZone)
  const from = instant(start(count - 1))
  const beforeFrom = instant(start(2 * count - 1))
  const beforeTo = Math.min(from.getTime(), beforeFrom.getTime() + (now.getTime() - from.getTime()))
  return { from, to: now, before: { from: beforeFrom, to: new Date(beforeTo) }, buckets }
}

/** Which columns get a label underneath: every `narrow`th on a phone and every `wide`th elsewhere, counted from one end. */
function ticked(columns: (Column & { short: string })[], narrow: number, wide: number, fromEnd = false): Column[] {
  return columns.map(({ short, ...c }, i) => {
    const n = fromEnd ? columns.length - 1 - i : i
    return n % narrow === 0 ? { ...c, tick: { text: short, wide: false } } : n % wide === 0 ? { ...c, tick: { text: short, wide: true } } : c
  })
}

export function overTime(range: Range, buckets: Bucket[], days: { day: string; n: number; cancelled: number }[]): Column[] {
  const totals = buckets.map(() => ({ n: 0, cancelled: 0 }))
  for (const d of days) {
    const i = buckets.findLastIndex((b) => b.start <= d.day)
    if (i < 0) continue
    totals[i].n += d.n
    totals[i].cancelled += d.cancelled
  }
  const columns = buckets.map((b, i) => ({ label: b.label, short: b.short, value: totals[i].n, note: totals[i].cancelled ? `${totals[i].cancelled} later cancelled` : undefined }))
  return range === '30d' ? ticked(columns, 7, 7, true) : range === '12w' ? ticked(columns, 3, 1, true) : ticked(columns, 2, 1, true)
}

export function byWeekday(rows: { day: number; n: number }[]): Column[] {
  return ticked(WEEKDAYS.map((label, day) => ({ label, short: label.slice(0, 3), value: rows.find((r) => r.day === day)?.n ?? 0 })), 1, 1)
}

const hourText = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`
const FEWEST_HOURS = 8

/** The hours meetings start in, from the earliest to the latest, and enough around them to look like a day. */
export function byHour(rows: { hour: number; n: number }[]): Column[] {
  if (!rows.length) return []
  let first = Math.min(...rows.map((r) => r.hour))
  let last = Math.max(...rows.map((r) => r.hour))
  while (last - first + 1 < FEWEST_HOURS) {
    if (first > 0) first--
    if (last < 23 && last - first + 1 < FEWEST_HOURS) last++
  }
  const columns = Array.from({ length: last - first + 1 }, (_, i) => {
    const hour = first + i
    return { label: `${hourText(hour)} to ${hourText((hour + 1) % 24)}`, short: hourText(hour), value: rows.find((r) => r.hour === hour)?.n ?? 0 }
  })
  const every = Math.ceil(columns.length / 6)
  return ticked(columns, every, every)
}

/** A row in a list of the most booked or most used. */
export interface Ranked { title: string; n: number; visitors: number; booked: number; rest?: boolean }

/** The first few, with what's left added up under one name. */
export function topFew(rows: Ranked[], most = 6): Ranked[] {
  if (rows.length <= most) return rows
  const rest = rows.slice(most - 1)
  const total = (of: 'n' | 'visitors' | 'booked') => rest.reduce((sum, r) => sum + r[of], 0)
  return [...rows.slice(0, most - 1), { title: `${rest.length} others`, n: total('n'), visitors: total('visitors'), booked: total('booked'), rest: true }]
}

/** A file of what happened each day, for a spreadsheet. */
export function dailyRows(period: Period, timeZone: string, days: { day: string; n: number; cancelled: number }[], visitDays: { day: string; n: number; chose: number; booked: number }[]): (string | number)[][] {
  const today = (d: Date) => { const { year, month, day } = zonedParts(d, timeZone); return new Date(Date.UTC(year, month - 1, day)) }
  const rows: (string | number)[][] = [['Date', 'Visitors', 'Visitors who chose a time', 'Visitors who booked', 'Bookings made', 'Of those, later cancelled']]
  for (let d = today(period.from); d <= today(period.to); d = new Date(d.getTime() + DAY_MS)) {
    const v = visitDays.find((x) => x.day === key(d))
    const b = days.find((x) => x.day === key(d))
    // Blank rather than 0 before we were counting.
    const seen = d.getTime() + DAY_MS > VISITS_SINCE.getTime()
    rows.push([key(d), ...(seen ? [v?.n ?? 0, v?.chose ?? 0, v?.booked ?? 0] : ['', '', '']), b?.n ?? 0, b?.cancelled ?? 0])
  }
  return rows
}

/** Round numbers up the side of a chart, from 0 to at least `max`, in no more than four steps. */
export function ticksFor(max: number): number[] {
  let step = 1
  for (let power = 1; Math.ceil(max / step) > 4; power *= 10) step = [2 * power, 5 * power, 10 * power].find((s) => Math.ceil(max / s) <= 4) ?? 10 * power
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step)
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export const countText = count

/** "8 more than the 30 days before". Nothing when there was nothing before, which says little about now. */
export function comparedText(n: number, before: number, range: Range): string | null {
  if (!before) return null
  if (n === before) return `Same as ${RANGES[range].before}`
  return `${Math.abs(n - before).toLocaleString('en-US')} ${n > before ? 'more' : 'fewer'} than ${RANGES[range].before}`
}

export function shareText(part: number, whole: number): string {
  if (!part || !whole) return '0%'
  const percent = Math.round((part / whole) * 100)
  return percent ? `${percent}%` : 'Under 1%'
}

/** How many of the people who looked went on to book. */
export const rateText = (booked: number, visitors: number) => (visitors ? shareText(booked, visitors) : '–')

export const lengthName = (minutes: number) => (minutes < 60 || minutes % 30 ? `${minutes} minutes` : count(minutes / 60, 'hour'))

export function hoursText(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = Math.round((minutes / 60) * 10) / 10
  return count(hours, 'hour')
}

/** How long before a meeting people usually book it. */
export function aheadText(seconds: number | null): string {
  if (seconds === null) return 'None yet'
  const hours = seconds / 3600
  if (hours < 1) return 'Under an hour'
  if (hours < 24) return count(Math.floor(hours), 'hour')
  return count(Math.round(hours / 24), 'day')
}
