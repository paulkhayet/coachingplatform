import 'server-only'
import type { CalendarProvider } from '@/db/schema'
import * as google from '@/lib/google/calendar'
import { calendarAllowed, isGoogleCalendarConfigured, revokeToken as revokeGoogle } from '@/lib/google/server'
import { KEEPS_FAILING, report } from '@/lib/report'
import type { Interval } from '@/lib/slots'
import { accountsOf, removeAccount, type CalendarAccount } from './accounts'
import type { AccountCalendars } from './names'
import type { BookingEvent, CalendarSummary, MadeEvent } from './types'

// What bookings need from someone's calendars, whichever kind they are and however many there are (D-177).

interface Kind {
  /** What it calls an account's main calendar. */
  MAIN_CALENDAR: string
  listCalendars(accountId: string): Promise<CalendarSummary[]>
  busyTimes(accountId: string, calendarIds: string[], from: Date, to: Date): Promise<Interval[]>
  recentBusyTimes(accountId: string, calendarIds: string[], from: Date, to: Date): Promise<Interval[]>
  forgetBusyTimes(accountId: string): void
  createBookingEvent(accountId: string, calendarId: string, e: BookingEvent): Promise<MadeEvent>
  updateBookingEvent(accountId: string, calendarId: string, eventId: string, e: BookingEvent): Promise<boolean>
  /** `eventId` is null when we never heard whether it was made. */
  deleteBookingEvent(accountId: string, calendarId: string, eventId: string | null, bookingId: string, notify?: boolean): Promise<void>
}

const kinds: Partial<Record<CalendarProvider, () => Kind>> = {
  google: () => ({
    MAIN_CALENDAR: google.MAIN_CALENDAR,
    listCalendars: google.listCalendars, busyTimes: google.busyTimes, recentBusyTimes: google.recentBusyTimes, forgetBusyTimes: google.forgetBusyTimes,
    createBookingEvent: google.createBookingEvent, updateBookingEvent: google.updateBookingEvent,
    deleteBookingEvent: (id, calendarId, eventId, bookingId, notify) => google.deleteBookingEvent(id, calendarId, eventId ?? google.bookingEventId(bookingId), notify),
  }),
}

function kindOf(provider: CalendarProvider): Kind {
  const kind = kinds[provider]?.()
  if (!kind) throw new Error(`No ${provider} calendars here`)
  return kind
}

export const mainCalendarOf = (provider: CalendarProvider) => kindOf(provider).MAIN_CALENDAR

/** The kinds of calendar this person can connect now. */
export const openTo = (email: string): CalendarProvider[] => (isGoogleCalendarConfigured && calendarAllowed(email) ? ['google'] : [])

/** One account's calendars, its main one first. */
export const listCalendars = (account: CalendarAccount) => kindOf(account.provider).listCalendars(account.id)

/** The calendars on each account that works, for choosing between. */
export const calendarsOn = (accounts: CalendarAccount[]): Promise<AccountCalendars[]> => Promise.all(accounts.filter((a) => a.status === 'active').map(async (account) => ({
  id: account.id, email: account.email, provider: account.provider,
  calendars: await listCalendars(account).catch((error) => { report('Listing calendars failed', error, KEEPS_FAILING); return null }),
})))

/**
 * When someone is busy, going by every calendar they've chosen. Throws if any of them can't be read: an unknown time is
 * never treated as free. `recent` accepts what we heard up to a minute ago, for showing times to guests (D-079).
 */
export async function busyTimesOf(userId: string, from: Date, to: Date, { recent = false }: { recent?: boolean } = {}): Promise<Interval[]> {
  return busyOn(await accountsOf(userId), from, to, { recent })
}

export async function busyOn(accounts: CalendarAccount[], from: Date, to: Date, { recent = false }: { recent?: boolean } = {}): Promise<Interval[]> {
  const checked = accounts.filter((a) => a.busyCalendarIds.length)
  if (checked.some((a) => a.status !== 'active')) throw new CalendarDisconnected('A calendar needs reconnecting')
  return (await Promise.all(checked.map((a) => {
    const kind = kindOf(a.provider)
    // Reading afresh also drops what was remembered, so a time that just turned out to be taken disappears.
    if (!recent) kind.forgetBusyTimes(a.id)
    return (recent ? kind.recentBusyTimes : kind.busyTimes)(a.id, a.busyCalendarIds, from, to)
  }))).flat()
}

/** They've been told already, so it isn't a fault of ours to report. */
export class CalendarDisconnected extends Error {}

export interface Spot { account: CalendarAccount; calendarId: string }

/**
 * Where a booking goes: the calendar chosen for that business, or their usual one. Only a Google calendar can give it a
 * Google Meet link, so those bookings go on one if they have it.
 */
export function spotFor(accounts: CalendarAccount[], chosen: { calendarId: string | null; accountId: string | null } | null | undefined, meet: boolean): Spot | null {
  const find = (): Spot | null => {
    // Chosen before there could be several accounts (D-177), so it's on Google.
    const theirs = chosen?.calendarId ? accounts.find((a) => (chosen.accountId ? a.id === chosen.accountId : a.provider === 'google')) : undefined
    if (theirs) return { account: theirs, calendarId: chosen!.calendarId! }
    const usual = accounts.find((a) => a.destinationCalendarId)
    return usual ? { account: usual, calendarId: usual.destinationCalendarId! } : null
  }
  const spot = find()
  if (!meet || spot?.account.provider === 'google') return spot
  const other = accounts.find((a) => a.provider === 'google' && a.status === 'active') ?? accounts.find((a) => a.provider === 'google')
  return other ? { account: other, calendarId: mainCalendarOf('google') } : spot
}

/**
 * Where a booking's event is, or null when they've disconnected that account. One from before D-177 without an account is on
 * the Google account they had then.
 */
export function spotOf(accounts: CalendarAccount[], b: { calendarAccountId: string | null; hostCalendarId: string | null }): Spot | null {
  const account = accounts.find((a) => (b.calendarAccountId ? a.id === b.calendarAccountId : a.provider === 'google'))
  return account && b.hostCalendarId ? { account, calendarId: b.hostCalendarId } : null
}

export const createEvent = ({ account, calendarId }: Spot, e: BookingEvent) => kindOf(account.provider).createBookingEvent(account.id, calendarId, e)
/** False if the event isn't there any more. */
export const updateEvent = ({ account, calendarId }: Spot, eventId: string, e: BookingEvent) => kindOf(account.provider).updateBookingEvent(account.id, calendarId, eventId, e)
export const deleteEvent = ({ account, calendarId }: Spot, eventId: string | null, bookingId: string, notify = false) => kindOf(account.provider).deleteBookingEvent(account.id, calendarId, eventId, bookingId, notify)

/** Forgets a connected account, and gives back our access to it. */
export async function disconnectAccount(account: CalendarAccount) {
  const token = await removeAccount(account, mainCalendarOf)
  // Giving it back is a courtesy; deleting our copy is what matters.
  if (token && account.provider === 'google') await revokeGoogle(token)
}

/** All of someone's, for when their account is deleted. */
export async function disconnectAll(userId: string) {
  for (const account of await accountsOf(userId)) await disconnectAccount(account)
}
