import { timeZoneLabel } from '@/lib/time-zones'
import { groupByDay } from './schemas'
import { plainTime } from './when'

// Open times to paste into an email, where each one is a link that books it (D-168). The link only opens the booking
// page with that time chosen: the guest still presses the button, so an email scanner that follows links books nothing.

export const MAX_EMAIL_TIMES = 12

/** "2027-01-12T09:30Z", short enough to read in a link. */
export const timeInLink = (start: string) => new Date(start).toISOString().replace(/:00\.000Z$/, 'Z')

/** The time a link asks for, as ISO text, or null if it isn't one. */
export function timeFrom(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{3})?)?Z$/.test(value)) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

/** The booking page's link with one of its times chosen, and the length and person when there's a choice. */
export function timeLink(url: string, start: string, { minutes, person }: { minutes?: number; person?: string } = {}) {
  return `${url}?at=${timeInLink(start)}${minutes ? `&length=${minutes}` : ''}${person ? `&with=${encodeURIComponent(person)}` : ''}`
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export interface EmailTimes {
  title: string
  /** "30 minutes", or with a price. */
  about: string
  /** The booking page, without anything chosen. */
  url: string
  starts: string[]
  minutes?: number
  person?: string
  /** The zone the times are written in. The page itself shows them in the guest's own. */
  timeZone: string
}

/** What to paste: with links behind the times where that works, and as plain text where it doesn't. */
export function emailTimes({ title, about, url, starts, timeZone, ...choice }: EmailTimes): { html: string; text: string } {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric' })
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const days = [...groupByDay([...starts].sort(), timeZone)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, all]) => ({ name: day.format(new Date(all[0])), times: all.map((s) => ({ label: plainTime(time.format(new Date(s))), link: timeLink(url, s, choice) })) }))
  const zone = `Times are in ${timeZoneLabel(timeZone)}.`
  // One time is one thing to say yes to, so it doesn't ask them to pick.
  const ask = starts.length === 1 ? 'Click the time to book it, or' : 'Click a time to book it, or'
  const a = (href: string, label: string) => `<a href="${esc(href)}" target="_blank">${esc(label)}</a>`
  return {
    html: [
      `<p><strong>${esc(title)}</strong><br>${esc(about)}</p>`,
      ...days.map((d) => `<p>${esc(d.name)}<br>${d.times.map((t) => a(t.link, t.label)).join(' &nbsp;·&nbsp; ')}</p>`),
      `<p>${ask} ${a(url, 'see all the open times')}. ${esc(zone)}</p>`,
    ].join(''),
    text: [
      `${title}\n${about}`,
      ...days.map((d) => `${d.name}\n${d.times.map((t) => `${t.label}: ${t.link}`).join('\n')}`),
      `${zone} All the open times: ${url}`,
    ].join('\n\n'),
  }
}
