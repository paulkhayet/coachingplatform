/** "10:00 – 10:45 AM", or "11:30 AM – 12:15 PM" across noon. `zone` adds the short name of the time zone. */
export function timeRange(start: Date, end: Date, timeZone: string, { zone = false }: { zone?: boolean } = {}) {
  const clock = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  // Browsers and servers don't agree on the kind of space before "AM".
  const [from, fromHalf] = clock.format(start).split(/\s/)
  const [to, toHalf] = clock.format(end).split(/\s/)
  const range = `${from}${fromHalf === toHalf ? '' : ` ${fromHalf}`} – ${to} ${toHalf}`
  if (!zone) return range
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(start).find((p) => p.type === 'timeZoneName')?.value
  return name ? `${range} ${name}` : range
}
