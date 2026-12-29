// The words on our own page of numbers (D-147). Pure, so they can be tested.

import type { Period } from '@/lib/booking/analytics-view'
import { sourceName } from '@/lib/booking/visit-source'

/** When we began counting visits to our own pages. */
export const SITE_VISITS_SINCE = new Date('2026-12-29T08:00:00Z')

export const siteCountedSince = (period: Pick<Period, 'from'>): string | null =>
  period.from < SITE_VISITS_SINCE ? `Visitors are counted from ${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }).format(SITE_VISITS_SINCE)}.` : null

export interface Progress { confirmed: boolean; setUp: boolean; calendar: boolean; opened: boolean; booked: boolean }

/** The furthest someone has got, or what's holding them up. `stuck` is for the ones who can't be booked yet. */
export function progressText(p: Progress): { text: string; stuck: boolean } {
  if (p.booked) return { text: 'Booked by a guest', stuck: false }
  if (p.opened) return { text: 'Shared their link', stuck: false }
  if (p.calendar) return { text: 'Connected a calendar', stuck: false }
  if (p.setUp) return { text: 'Has a page', stuck: false }
  return { text: p.confirmed ? 'Hasn’t made their page' : 'Hasn’t confirmed their email', stuck: true }
}

/** "today", "yesterday", "5 days ago", then the date. */
export function whenText(iso: string, now: Date, timeZone: string): string {
  const day = (d: Date) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(d))
  const then = new Date(iso)
  const days = Math.round((day(now) - day(then)) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric', ...(day(now) - day(then) > 300 * 86_400_000 && { year: 'numeric' }) }).format(then)
}

/** "8 more than the 30 days before" has its own words for money. */
export function salesComparedText(cents: number, before: number, than: string): string | null {
  if (!before) return null
  if (cents === before) return `Same as ${than}`
  return `${dollars(Math.abs(cents - before))} ${cents > before ? 'more' : 'less'} than ${than}`
}

/** Where someone came from, in the middle of a sentence. */
export const sourceInText = (source: string) => (source.startsWith('a ') ? source : sourceName(source))

/** "$1,234", with cents only when there are some. */
export const dollars = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0 })}`
