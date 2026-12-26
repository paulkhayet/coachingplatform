/** The furthest ahead anything can be booked. */
export const MAX_LOOKAHEAD_DAYS = 60

/** Browsers and servers write the same time a little differently: the kind of space before "AM", and "GMT+0" for "GMT".
 *  A page that comes out differently in the two gets drawn twice. */
export const plainTime = (text: string) => text.replace(/\s/g, ' ').replace(/\bGMT[+-]0(?![\d:])/, 'GMT')

/** "10:00 – 10:45 AM", or "11:30 AM – 12:15 PM" across noon. `zone` adds the short name of the time zone. */
export function timeRange(start: Date, end: Date, timeZone: string, { zone = false }: { zone?: boolean } = {}) {
  const clock = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const [from, fromHalf] = clock.format(start).split(/\s/)
  const [to, toHalf] = clock.format(end).split(/\s/)
  const range = `${from}${fromHalf === toHalf ? '' : ` ${fromHalf}`} – ${to} ${toHalf}`
  if (!zone) return range
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(start).find((p) => p.type === 'timeZoneName')?.value
  return name ? `${range} ${plainTime(name)}` : range
}

/** Time off as people say it: "Tue, Dec 29, 3:00 – 5:00 PM", or "Thu, Jan 7 – Mon, Jan 11" when it's whole days. */
export function awayText(start: Date, end: Date, timeZone: string) {
  const day = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(d)
  const clock = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(d).replace(/\s/, ' ')
  const midnight = (d: Date) => clock(d) === '12:00 AM'
  // Midnight at the end belongs to the day before it.
  const last = midnight(end) ? new Date(end.getTime() - 1) : end
  const sameDay = day(start) === day(last) && end.getTime() - start.getTime() < 48 * 3600_000
  if (midnight(start) && midnight(end)) return sameDay ? day(start) : `${day(start)} – ${day(last)}`
  if (sameDay) return `${day(start)}, ${timeRange(start, end, timeZone)}`
  return `${day(start)}, ${clock(start)} – ${day(end)}, ${clock(end)}`
}
