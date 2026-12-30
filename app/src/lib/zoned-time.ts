// Time zone arithmetic with Intl. It needs nothing else, so any page can load it.

const formatters = new Map<string, Intl.DateTimeFormat>()
function partsFormatter(timeZone: string) {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    formatters.set(timeZone, f)
  }
  return f
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(instant: Date, timeZone: string) {
  const p: Record<string, number> = {}
  for (const { type, value } of partsFormatter(timeZone).formatToParts(instant)) if (type !== 'literal') p[type] = Number(value)
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second }
}

/** The calendar day an instant falls on in a time zone, like "2026-12-24". */
export function localDay(instant: Date, timeZone: string) {
  const p = zonedParts(instant, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

/** Minutes the time zone is ahead of UTC at that instant (e.g. -420 for Pacific daylight time). */
function offsetMinutes(instant: Date, timeZone: string) {
  const p = zonedParts(instant, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000)
}

/**
 * The instant at a local date and wall-clock minute in a time zone. Times skipped by a spring-forward
 * change (2:30 a.m.) move forward by the gap, as calendars do; repeated fall-back times use the first.
 */
export function zonedTime(year: number, month: number, day: number, minuteOfDay: number, timeZone: string): Date {
  const wall = Date.UTC(year, month - 1, day) + minuteOfDay * 60_000
  const first = wall - offsetMinutes(new Date(wall), timeZone) * 60_000
  const second = wall - offsetMinutes(new Date(first), timeZone) * 60_000
  if (first === second) return new Date(first)
  // Ambiguous or skipped: prefer the earlier instant that still reads as the requested wall time.
  const candidates = [first, second].sort((a, b) => a - b)
  for (const c of candidates) {
    const p = zonedParts(new Date(c), timeZone)
    if (p.hour * 60 + p.minute === minuteOfDay % (24 * 60)) return new Date(c)
  }
  return new Date(candidates[1])
}

/** Midnight after a day like "2027-03-31": what's kept for something's last day. */
export function endOfDay(day: string, timeZone: string) {
  const [y, m, d] = day.split('-').map(Number)
  return zonedTime(y, m, d + 1, 0, timeZone)
}
